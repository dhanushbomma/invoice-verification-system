import path from 'node:path';
import { InvoiceDatabase } from './database.ts';
import {
  computeSha256,
  processDocument,
  saveUploadedFileSafely,
  validateUploadedFile,
} from './documentProcessor.ts';
import { extractStructuredInvoice } from './aiExtractor.ts';
import { validateInvoice } from './validator.ts';
import {
  detectDuplicates,
  normalizeInvoiceNumber,
  normalizeVendorName,
} from './duplicateDetector.ts';
import type {
  AIExtractionMeta,
  DocumentExtractionOutput,
  ExtractedInvoiceData,
  InvoiceRecord,
  ReviewStatus,
} from './types.ts';

export interface IngestPipelineResult {
  invoice: InvoiceRecord;
  documentOutput: DocumentExtractionOutput;
  aiMeta: AIExtractionMeta;
}

export async function ingestInvoiceFile(params: {
  db: InvoiceDatabase;
  storageDir: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  forceRuleBased?: boolean;
}): Promise<IngestPipelineResult> {
  const settings = params.db.getSettings();

  const fileValidation = validateUploadedFile(
    params.fileName,
    params.mimeType,
    params.buffer,
    settings.maxFileSizeMb
  );
  if (!fileValidation.valid || !fileValidation.normalizedMime) {
    throw new Error(fileValidation.error || 'Invalid invoice file.');
  }

  const fileHash = computeSha256(params.buffer);
  const documentOutput = await processDocument(params.buffer, fileValidation.normalizedMime);

  const { data: extractedData, meta: aiMeta } = await extractStructuredInvoice({
    fileBuffer: params.buffer,
    fileMime: fileValidation.normalizedMime,
    rawText: documentOutput.rawText,
    providerSetting: params.forceRuleBased ? 'rule_based_only' : settings.extractionProvider,
  });

  const validationSummary = validateInvoice(extractedData, settings.roundingTolerance);

  const candidates = params.db.getAllCandidateRecordsForDuplicateCheck();
  const duplicateAnalysis = detectDuplicates(
    {
      fileHash,
      vendorName: extractedData.vendorName,
      invoiceNumber: extractedData.invoiceNumber,
      invoiceDate: extractedData.invoiceDate,
      grandTotal: extractedData.grandTotal,
    },
    candidates
  );

  // Determine conservative initial review status (never auto-approve or auto-reject!)
  let initialReviewStatus: ReviewStatus = 'Pending Review';
  if (duplicateAnalysis.status === 'exact' || duplicateAnalysis.status === 'potential') {
    initialReviewStatus = 'Potential Duplicate';
  } else if (validationSummary.status === 'failed') {
    initialReviewStatus = 'Needs Correction';
  }

  const storedPath = saveUploadedFileSafely(
    params.storageDir,
    params.fileName,
    fileHash,
    params.buffer
  );

  const invoiceId = params.db.insertInvoice({
    fileName: path.basename(params.fileName),
    fileMime: fileValidation.normalizedMime,
    fileSize: params.buffer.length,
    fileHash,
    fileStoragePath: storedPath,
    pageCount: documentOutput.pageCount,
    extractionProvider: aiMeta.providerUsed,
    extractionMethod: documentOutput.method,
    ocrConfidence: documentOutput.ocrAverageConfidence,
    rawExtractedText: documentOutput.rawText,
    extractedData,
    normalizedVendorName: normalizeVendorName(extractedData.vendorName),
    normalizedInvoiceNumber: normalizeInvoiceNumber(extractedData.invoiceNumber),
    validationStatus: validationSummary.status,
    validationResults: validationSummary.results,
    duplicateStatus: duplicateAnalysis.status,
    duplicateAnalysis,
    initialReviewStatus,
    reviewerId: settings.defaultReviewerId,
  });

  const invoice = params.db.getInvoiceById(invoiceId);
  if (!invoice) {
    throw new Error('Failed to load newly stored invoice record.');
  }

  return {
    invoice,
    documentOutput,
    aiMeta,
  };
}

export function applyHumanReviewUpdate(params: {
  db: InvoiceDatabase;
  invoiceId: number;
  correctedData: ExtractedInvoiceData;
  newReviewStatus: ReviewStatus;
  reviewerId: string;
  notes: string | null;
}): InvoiceRecord {
  const existing = params.db.getInvoiceById(params.invoiceId);
  if (!existing) {
    throw new Error(`Invoice #${params.invoiceId} not found.`);
  }

  const settings = params.db.getSettings();
  const prev = existing.correctedData;
  const next: ExtractedInvoiceData = {
    ...params.correctedData,
    fieldOrigins: { ...(prev.fieldOrigins || {}) },
  };

  const diff: Record<string, { from: unknown; to: unknown }> = {};
  const scalarKeys: Array<keyof ExtractedInvoiceData> = [
    'vendorName',
    'vendorAddress',
    'vendorEmail',
    'vendorTaxId',
    'invoiceNumber',
    'invoiceDate',
    'dueDate',
    'poNumber',
    'currency',
    'subtotal',
    'taxAmount',
    'discount',
    'shippingCharges',
    'grandTotal',
    'amountDue',
  ];

  for (const key of scalarKeys) {
    if (prev[key] !== next[key]) {
      diff[key] = { from: prev[key], to: next[key] };
      next.fieldOrigins[key] = 'corrected';
    }
  }
  if (JSON.stringify(prev.lineItems) !== JSON.stringify(next.lineItems)) {
    diff.lineItems = { from: prev.lineItems.length, to: next.lineItems.length };
  }

  const validationSummary = validateInvoice(next, settings.roundingTolerance);
  const candidates = params.db.getAllCandidateRecordsForDuplicateCheck(params.invoiceId);
  const duplicateAnalysis = detectDuplicates(
    {
      fileHash: existing.fileHash,
      vendorName: next.vendorName,
      invoiceNumber: next.invoiceNumber,
      invoiceDate: next.invoiceDate,
      grandTotal: next.grandTotal,
    },
    candidates
  );

  return params.db.updateInvoiceReview({
    invoiceId: params.invoiceId,
    correctedData: next,
    normalizedVendorName: normalizeVendorName(next.vendorName),
    normalizedInvoiceNumber: normalizeInvoiceNumber(next.invoiceNumber),
    validationStatus: validationSummary.status,
    validationResults: validationSummary.results,
    duplicateStatus: duplicateAnalysis.status,
    duplicateAnalysis,
    newReviewStatus: params.newReviewStatus,
    reviewerId: params.reviewerId.trim() || settings.defaultReviewerId,
    notes: params.notes,
    changesDiff: diff,
  });
}
