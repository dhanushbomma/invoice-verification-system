import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Jimp } from 'jimp';
import { createWorker } from 'tesseract.js';
import type { DocumentExtractionOutput } from './types.ts';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  normalizedMime?: 'application/pdf' | 'image/jpeg' | 'image/png';
}

export function validateUploadedFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer,
  maxSizeMb: number = 10
): FileValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded file is empty (0 bytes).' };
  }

  const maxBytes = maxSizeMb * 1024 * 1024;
  if (buffer.length > maxBytes) {
    return {
      valid: false,
      error: `File size (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds the ${maxSizeMb} MB limit.`,
    };
  }

  const ext = path.extname(fileName || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported file extension "${ext || 'none'}". Accepted formats: PDF, JPG, JPEG, PNG.`,
    };
  }

  if (mimeType && !ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())) {
    return {
      valid: false,
      error: `Unsupported MIME type "${mimeType}". Accepted formats: PDF, JPG, JPEG, PNG.`,
    };
  }

  // Magic-byte signature checks to reject spoofed or corrupted headers
  const isPdfMagic = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const isPngMagic =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpgMagic =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  if (ext === '.pdf') {
    if (!isPdfMagic) {
      return {
        valid: false,
        error: 'Corrupted or invalid PDF file: missing %PDF- header signature.',
      };
    }
    return { valid: true, normalizedMime: 'application/pdf' };
  }

  if (ext === '.png') {
    if (!isPngMagic) {
      return {
        valid: false,
        error: 'Corrupted or invalid PNG file: invalid PNG magic bytes.',
      };
    }
    return { valid: true, normalizedMime: 'image/png' };
  }

  if (ext === '.jpg' || ext === '.jpeg') {
    if (!isJpgMagic) {
      return {
        valid: false,
        error: 'Corrupted or invalid JPEG file: invalid JPEG magic bytes.',
      };
    }
    return { valid: true, normalizedMime: 'image/jpeg' };
  }

  return { valid: false, error: 'Unsupported document format.' };
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function saveUploadedFileSafely(
  storageDir: string,
  originalName: string,
  fileHash: string,
  buffer: Buffer
): string {
  const baseDir = path.resolve(storageDir);
  fs.mkdirSync(baseDir, { recursive: true });

  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
  const safeBase = path
    .basename(originalName, path.extname(originalName))
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  const fileName = `${Date.now()}_${fileHash.slice(0, 12)}_${safeBase}${ext}`;
  const resolvedPath = path.resolve(baseDir, fileName);

  if (!resolvedPath.startsWith(baseDir + path.sep)) {
    throw new Error('Unsafe storage path rejected');
  }

  fs.writeFileSync(resolvedPath, buffer);
  return resolvedPath;
}

export function resolveStoredFileSafely(storageDir: string, storedPath: string): string {
  const baseDir = path.resolve(storageDir);
  const resolved = path.resolve(storedPath);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Path traversal attempt blocked');
  }
  return resolved;
}

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<{
  text: string;
  pageCount: number;
  warnings: string[];
}> {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const warnings: string[] = [];

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      verbosity: 0,
    });
    const pdfDoc = await loadingTask.promise;
    const pageCount = pdfDoc.numPages;

    if (pageCount === 0) {
      throw new Error('PDF contains zero pages.');
    }

    const pageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();

      // Reconstruct readable lines by grouping text items by Y coordinate
      const linesByY = new Map<number, Array<{ x: number; str: string }>>();
      for (const item of textContent.items) {
        if ('str' in item && typeof item.str === 'string') {
          const text = item.str;
          if (!text.trim()) continue;
          const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
          const x = Number(transform[4] ?? 0);
          const y = Math.round(Number(transform[5] ?? 0) / 3) * 3;
          const bucket = linesByY.get(y) ?? [];
          bucket.push({ x, str: text });
          linesByY.set(y, bucket);
        }
      }

      const sortedYs = Array.from(linesByY.keys()).sort((a, b) => b - a);
      const lines = sortedYs.map((y) => {
        const items = linesByY.get(y)!;
        items.sort((a, b) => a.x - b.x);
        return items.map((i) => i.str).join(' ').replace(/\s{2,}/g, ' ').trim();
      });

      pageTexts.push(lines.join('\n'));
    }

    const combinedText = pageTexts.join('\n--- PAGE BREAK ---\n').trim();
    if (!combinedText) {
      warnings.push(
        'PDF contains no embedded text layer (likely a scanned PDF). Multimodal vision extraction or OCR should be reviewed carefully.'
      );
    }

    return { text: combinedText, pageCount, warnings };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Corrupted or unreadable PDF document: ${msg}`);
  }
}

export async function preprocessImageForOcr(buffer: Buffer): Promise<Buffer> {
  const image = await Jimp.read(buffer);
  // Upscale smaller images so Tesseract recognizes small invoice digits cleanly
  if (image.width < 1200) {
    const scale = Math.min(2.5, 1400 / Math.max(1, image.width));
    image.resize({ w: Math.round(image.width * scale) });
  }
  image.greyscale().contrast(0.28).normalize();
  return await image.getBuffer('image/png');
}

export async function runTesseractOcr(buffer: Buffer): Promise<{
  text: string;
  averageConfidence: number | null;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const preprocessed = await preprocessImageForOcr(buffer);

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker('eng', 1, {
      logger: () => {},
    });
    const result = await worker.recognize(preprocessed);
    const text = (result.data.text || '').trim();
    const confidence =
      typeof result.data.confidence === 'number' && Number.isFinite(result.data.confidence)
        ? Math.round(result.data.confidence * 10) / 10
        : null;

    if (!text) {
      warnings.push('OCR completed but no legible text was detected in the image.');
    } else if (confidence !== null && confidence < 75) {
      warnings.push(
        `Low OCR recognition confidence (${confidence}%). Image may be blurry or skewed; clerk verification required.`
      );
    }

    return {
      text,
      averageConfidence: confidence,
      warnings,
    };
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}

export async function processDocument(
  buffer: Buffer,
  normalizedMime: 'application/pdf' | 'image/jpeg' | 'image/png'
): Promise<DocumentExtractionOutput> {
  if (normalizedMime === 'application/pdf') {
    const pdfOut = await extractTextFromPdfBuffer(buffer);
    return {
      rawText: pdfOut.text,
      pageCount: pdfOut.pageCount,
      method: pdfOut.text.length > 0 ? 'pdf_text' : 'multimodal_vision',
      ocrAverageConfidence: null,
      warnings: pdfOut.warnings,
    };
  }

  // Image document (PNG / JPG): preprocess + real Tesseract OCR
  try {
    // Verify image decodes cleanly before OCR
    await Jimp.read(buffer);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Corrupted or unreadable image file: ${msg}`);
  }

  try {
    const ocrOut = await runTesseractOcr(buffer);
    return {
      rawText: ocrOut.text,
      pageCount: 1,
      method: 'tesseract_ocr',
      ocrAverageConfidence: ocrOut.averageConfidence,
      warnings: ocrOut.warnings,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      rawText: '',
      pageCount: 1,
      method: 'multimodal_vision',
      ocrAverageConfidence: null,
      warnings: [`Local OCR engine unavailable (${msg}); multimodal extraction fallback will be used if enabled.`],
    };
  }
}
