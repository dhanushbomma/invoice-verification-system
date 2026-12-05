import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { InvoiceDatabase } from './server/database.ts';
import { resolveStoredFileSafely } from './server/documentProcessor.ts';
import { applyHumanReviewUpdate, ingestInvoiceFile } from './server/pipeline.ts';
import { buildVerificationReport, verificationReportToCsv } from './server/reportGenerator.ts';
import { ensureSampleInvoicesExist, SAMPLE_INVOICES } from './server/sampleGenerator.ts';
import { ExtractedInvoiceSchema, REVIEW_STATUSES, type ReviewStatus } from './server/types.ts';

const PORT = 3000;
const UPLOAD_STORAGE_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const SAMPLE_STORAGE_DIR = path.resolve(process.cwd(), 'data', 'sample_invoices');

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  const db = new InvoiceDatabase(path.resolve(process.cwd(), 'data', 'invoices.db'));
  fs.mkdirSync(UPLOAD_STORAGE_DIR, { recursive: true });
  await ensureSampleInvoicesExist(SAMPLE_STORAGE_DIR);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 25 * 1024 * 1024, // hard ceiling; configurable policy checked in pipeline
    },
  });

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'SmartDocs CivicVerify' });
  });

  // Dashboard metrics
  app.get('/api/dashboard', (_req, res) => {
    try {
      res.json(db.getDashboardSummary());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: msg });
    }
  });

  // List / Search / Filter invoices
  app.get('/api/invoices', (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const validationStatus =
        typeof req.query.validationStatus === 'string' ? req.query.validationStatus : undefined;
      const duplicateStatus =
        typeof req.query.duplicateStatus === 'string' ? req.query.duplicateStatus : undefined;
      const reviewStatus =
        typeof req.query.reviewStatus === 'string' ? req.query.reviewStatus : undefined;
      const sortBy = (
        typeof req.query.sortBy === 'string' &&
        ['created_at', 'invoice_date', 'grand_total', 'vendor_name'].includes(req.query.sortBy)
          ? req.query.sortBy
          : 'created_at'
      ) as 'created_at' | 'invoice_date' | 'grand_total' | 'vendor_name';
      const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

      const items = db.listInvoices({
        search,
        validationStatus,
        duplicateStatus,
        reviewStatus,
        sortBy,
        sortDir,
      });
      res.json({ invoices: items });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: msg });
    }
  });

  // Upload & process invoice
  app.post('/api/invoices/upload', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No invoice file attached.' });
      }

      const result = await ingestInvoiceFile({
        db,
        storageDir: UPLOAD_STORAGE_DIR,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        buffer: req.file.buffer,
      });

      return res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(400).json({ error: msg });
    }
  });

  // List available synthetic test invoices
  app.get('/api/samples', (_req, res) => {
    res.json({ samples: SAMPLE_INVOICES });
  });

  // Download a synthetic sample invoice file safely
  app.get('/api/samples/:fileName/download', (req, res) => {
    try {
      const requested = path.basename(req.params.fileName);
      const target = resolveStoredFileSafely(
        SAMPLE_STORAGE_DIR,
        path.join(SAMPLE_STORAGE_DIR, requested)
      );
      if (!fs.existsSync(target)) {
        return res.status(404).json({ error: 'Sample invoice not found.' });
      }
      return res.download(target, requested);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(400).json({ error: msg });
    }
  });

  // Run one synthetic sample invoice through the real pipeline
  app.post('/api/samples/:fileName/process', async (req, res) => {
    try {
      const requested = path.basename(req.params.fileName);
      const spec = SAMPLE_INVOICES.find((s) => s.fileName === requested);
      if (!spec) {
        return res.status(404).json({ error: 'Unknown sample invoice identifier.' });
      }
      const target = resolveStoredFileSafely(
        SAMPLE_STORAGE_DIR,
        path.join(SAMPLE_STORAGE_DIR, requested)
      );
      const buffer = fs.readFileSync(target);
      const result = await ingestInvoiceFile({
        db,
        storageDir: UPLOAD_STORAGE_DIR,
        fileName: spec.fileName,
        mimeType: spec.mimeType,
        buffer,
      });
      return res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Run all 6 synthetic sample invoices sequentially through the real pipeline
  app.post('/api/samples/run-all', async (_req, res) => {
    try {
      const processed = [];
      for (const spec of SAMPLE_INVOICES) {
        const target = resolveStoredFileSafely(
          SAMPLE_STORAGE_DIR,
          path.join(SAMPLE_STORAGE_DIR, spec.fileName)
        );
        const buffer = fs.readFileSync(target);
        const result = await ingestInvoiceFile({
          db,
          storageDir: UPLOAD_STORAGE_DIR,
          fileName: spec.fileName,
          mimeType: spec.mimeType,
          buffer,
        });
        processed.push({
          id: result.invoice.id,
          fileName: result.invoice.fileName,
          validationStatus: result.invoice.validationStatus,
          duplicateStatus: result.invoice.duplicateStatus,
          reviewStatus: result.invoice.reviewStatus,
        });
      }
      return res.status(201).json({ processed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Single invoice detail
  app.get('/api/invoices/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid invoice ID.' });
    }
    const invoice = db.getInvoiceById(id);
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice not found.' });
    }
    return res.json({ invoice });
  });

  // Serve original uploaded PDF/Image safely for inline preview
  app.get('/api/invoices/:id/file', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid invoice ID.' });
    }
    const invoice = db.getInvoiceById(id);
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice not found.' });
    }

    try {
      const safePath = resolveStoredFileSafely(UPLOAD_STORAGE_DIR, invoice.fileStoragePath);
      if (!fs.existsSync(safePath)) {
        return res.status(404).json({ error: 'Original file missing from storage.' });
      }
      res.setHeader('Content-Type', invoice.fileMime);
      res.setHeader('Content-Disposition', `inline; filename="${path.basename(invoice.fileName)}"`);
      return res.sendFile(safePath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(403).json({ error: msg });
    }
  });

  // Save clerk corrections & record human review decision
  app.put('/api/invoices/:id/review', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid invoice ID.' });
    }

    try {
      const body = req.body as {
        correctedData?: unknown;
        reviewStatus?: string;
        reviewerId?: string;
        notes?: string | null;
      };

      const parsedData = ExtractedInvoiceSchema.parse(body.correctedData);
      const reviewStatus = body.reviewStatus as ReviewStatus;
      if (!REVIEW_STATUSES.includes(reviewStatus)) {
        return res.status(400).json({ error: `Invalid review status: ${body.reviewStatus}` });
      }

      const updated = applyHumanReviewUpdate({
        db,
        invoiceId: id,
        correctedData: parsedData,
        newReviewStatus: reviewStatus,
        reviewerId: typeof body.reviewerId === 'string' ? body.reviewerId : 'clerk-ap-01',
        notes: typeof body.notes === 'string' ? body.notes : null,
      });

      return res.json({ invoice: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(400).json({ error: msg });
    }
  });

  // Delete invoice record (for test cleanup)
  app.delete('/api/invoices/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid invoice ID.' });
    }
    const deleted = db.deleteInvoice(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Invoice not found.' });
    }
    return res.json({ deleted: true });
  });

  // Verification Report (JSON or CSV export)
  app.get('/api/invoices/:id/report', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid invoice ID.' });
    }
    const invoice = db.getInvoiceById(id);
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice not found.' });
    }

    const report = buildVerificationReport(invoice);
    const format = req.query.format === 'csv' ? 'csv' : 'json';

    if (format === 'csv') {
      const csv = verificationReportToCsv(report);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="verification_report_${invoice.id}.csv"`
      );
      return res.send(csv);
    }

    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="verification_report_${invoice.id}.json"`
      );
    }
    return res.json(report);
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    res.json({ settings: db.getSettings() });
  });

  app.put('/api/settings', (req, res) => {
    try {
      const body = req.body as {
        extractionProvider?: 'gemini_with_fallback' | 'rule_based_only';
        roundingTolerance?: number;
        maxFileSizeMb?: number;
        defaultReviewerId?: string;
      };
      const updated = db.updateSettings(body);
      return res.json({ settings: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(400).json({ error: msg });
    }
  });

  // Multer file-size error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    return next(err);
  });

  // Vite dev middleware vs production static serve
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartDocs CivicVerify running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
