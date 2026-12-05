import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  DashboardSummary,
  DuplicateAnalysis,
  ExtractedInvoiceData,
  ExtractedLineItem,
  ExtractionProvider,
  InvoiceListItem,
  InvoiceRecord,
  ReviewHistoryEntry,
  ReviewStatus,
  ValidationRuleResult,
  ValidationStatus,
  DuplicateStatus,
} from './types.ts';

export class InvoiceDatabase {
  public readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath?: string) {
    const resolvedPath = dbPath ?? path.resolve(process.cwd(), 'data', 'invoices.db');
    this.dbPath = resolvedPath;

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (resolvedPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS invoices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_name TEXT NOT NULL,
        file_mime TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        file_hash TEXT NOT NULL,
        file_storage_path TEXT NOT NULL,
        page_count INTEGER NOT NULL DEFAULT 1,
        extraction_provider TEXT NOT NULL,
        extraction_method TEXT NOT NULL DEFAULT 'pdf_text',
        ocr_confidence REAL,
        raw_extracted_text TEXT NOT NULL DEFAULT '',
        extracted_json TEXT NOT NULL,
        corrected_json TEXT NOT NULL,
        vendor_name TEXT,
        normalized_vendor_name TEXT,
        vendor_address TEXT,
        vendor_email TEXT,
        vendor_tax_id TEXT,
        invoice_number TEXT,
        normalized_invoice_number TEXT,
        invoice_date TEXT,
        due_date TEXT,
        po_number TEXT,
        currency TEXT,
        subtotal REAL,
        tax_amount REAL,
        discount REAL,
        shipping_charges REAL,
        grand_total REAL,
        amount_due REAL,
        validation_status TEXT NOT NULL CHECK (validation_status IN ('passed', 'needs_review', 'failed')),
        duplicate_status TEXT NOT NULL CHECK (duplicate_status IN ('none', 'potential', 'exact')),
        duplicate_analysis_json TEXT NOT NULL DEFAULT '{"status":"none","matches":[],"summary":"No duplicates detected."}',
        review_status TEXT NOT NULL CHECK (review_status IN (
          'Pending Review',
          'Needs Correction',
          'Potential Duplicate',
          'Verified for Review',
          'Rejected by Reviewer'
        )),
        reviewer_id TEXT,
        review_notes TEXT,
        review_timestamp TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS invoice_line_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id INTEGER NOT NULL,
        line_index INTEGER NOT NULL,
        description TEXT,
        quantity REAL,
        unit_price REAL,
        tax_rate REAL,
        line_total REAL,
        is_inferred INTEGER NOT NULL DEFAULT 0,
        source_evidence TEXT,
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS validation_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id INTEGER NOT NULL,
        rule_code TEXT NOT NULL,
        rule_name TEXT NOT NULL,
        severity TEXT NOT NULL CHECK (severity IN ('pass', 'warning', 'critical')),
        message TEXT NOT NULL,
        field_name TEXT,
        expected_value TEXT,
        actual_value TEXT,
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS review_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id INTEGER NOT NULL,
        previous_status TEXT,
        new_status TEXT NOT NULL,
        reviewer_id TEXT NOT NULL,
        notes TEXT,
        changes_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_invoices_file_hash ON invoices(file_hash);
      CREATE INDEX IF NOT EXISTS idx_invoices_norm_vendor ON invoices(normalized_vendor_name);
      CREATE INDEX IF NOT EXISTS idx_invoices_norm_inv_num ON invoices(normalized_invoice_number);
      CREATE INDEX IF NOT EXISTS idx_invoices_review_status ON invoices(review_status);
      CREATE INDEX IF NOT EXISTS idx_invoices_validation_status ON invoices(validation_status);
      CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON invoices(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_line_items_invoice_id ON invoice_line_items(invoice_id);
      CREATE INDEX IF NOT EXISTS idx_validation_invoice_id ON validation_results(invoice_id);
      CREATE INDEX IF NOT EXISTS idx_review_history_invoice_id ON review_history(invoice_id);
    `);

    this.ensureDefaultSettings();
  }

  private ensureDefaultSettings(): void {
    const now = new Date().toISOString();
    const defaults: Record<string, string> = {
      extraction_provider: 'gemini_with_fallback',
      rounding_tolerance: '0.02',
      max_file_size_mb: '10',
      default_reviewer_id: 'clerk-ap-01',
    };
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)'
    );
    for (const [k, v] of Object.entries(defaults)) {
      stmt.run(k, v, now);
    }
  }

  public getSettings(): AppSettings {
    const rows = this.db.prepare('SELECT key, value FROM app_settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      extractionProvider: (map.get('extraction_provider') as ExtractionProvider) || 'gemini_with_fallback',
      roundingTolerance: Number(map.get('rounding_tolerance') ?? '0.02') || 0.02,
      maxFileSizeMb: Number(map.get('max_file_size_mb') ?? '10') || 10,
      defaultReviewerId: map.get('default_reviewer_id') || 'clerk-ap-01',
      geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    };
  }

  public updateSettings(partial: Partial<Omit<AppSettings, 'geminiKeyConfigured'>>): AppSettings {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    );
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (partial.extractionProvider !== undefined) {
        stmt.run('extraction_provider', partial.extractionProvider, now);
      }
      if (partial.roundingTolerance !== undefined && Number.isFinite(partial.roundingTolerance)) {
        stmt.run('rounding_tolerance', String(Math.max(0, Math.min(1, partial.roundingTolerance))), now);
      }
      if (partial.maxFileSizeMb !== undefined && Number.isFinite(partial.maxFileSizeMb)) {
        stmt.run('max_file_size_mb', String(Math.max(1, Math.min(25, partial.maxFileSizeMb))), now);
      }
      if (partial.defaultReviewerId !== undefined && partial.defaultReviewerId.trim()) {
        stmt.run('default_reviewer_id', partial.defaultReviewerId.trim().slice(0, 80), now);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return this.getSettings();
  }

  public insertInvoice(params: {
    fileName: string;
    fileMime: string;
    fileSize: number;
    fileHash: string;
    fileStoragePath: string;
    pageCount: number;
    extractionProvider: string;
    extractionMethod: string;
    ocrConfidence: number | null;
    rawExtractedText: string;
    extractedData: ExtractedInvoiceData;
    normalizedVendorName: string | null;
    normalizedInvoiceNumber: string | null;
    validationStatus: ValidationStatus;
    validationResults: ValidationRuleResult[];
    duplicateStatus: DuplicateStatus;
    duplicateAnalysis: DuplicateAnalysis;
    initialReviewStatus: ReviewStatus;
    reviewerId?: string;
  }): number {
    const now = new Date().toISOString();
    const d = params.extractedData;
    const extractedJson = JSON.stringify(d);

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const insertStmt = this.db.prepare(`
        INSERT INTO invoices (
          file_name, file_mime, file_size, file_hash, file_storage_path, page_count,
          extraction_provider, extraction_method, ocr_confidence, raw_extracted_text,
          extracted_json, corrected_json,
          vendor_name, normalized_vendor_name, vendor_address, vendor_email, vendor_tax_id,
          invoice_number, normalized_invoice_number, invoice_date, due_date, po_number, currency,
          subtotal, tax_amount, discount, shipping_charges, grand_total, amount_due,
          validation_status, duplicate_status, duplicate_analysis_json, review_status,
          reviewer_id, review_notes, review_timestamp, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?, ?
        )
      `);

      const info = insertStmt.run(
        params.fileName,
        params.fileMime,
        params.fileSize,
        params.fileHash,
        params.fileStoragePath,
        params.pageCount,
        params.extractionProvider,
        params.extractionMethod,
        params.ocrConfidence,
        params.rawExtractedText,
        extractedJson,
        extractedJson,
        d.vendorName,
        params.normalizedVendorName,
        d.vendorAddress,
        d.vendorEmail,
        d.vendorTaxId,
        d.invoiceNumber,
        params.normalizedInvoiceNumber,
        d.invoiceDate,
        d.dueDate,
        d.poNumber,
        d.currency,
        d.subtotal,
        d.taxAmount,
        d.discount,
        d.shippingCharges,
        d.grandTotal,
        d.amountDue,
        params.validationStatus,
        params.duplicateStatus,
        JSON.stringify(params.duplicateAnalysis),
        params.initialReviewStatus,
        null,
        null,
        null,
        now,
        now
      );

      const invoiceId = Number(info.lastInsertRowid);

      const lineStmt = this.db.prepare(`
        INSERT INTO invoice_line_items (
          invoice_id, line_index, description, quantity, unit_price, tax_rate, line_total, is_inferred, source_evidence
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      d.lineItems.forEach((item, idx) => {
        lineStmt.run(
          invoiceId,
          idx,
          item.description,
          item.quantity,
          item.unitPrice,
          item.taxRate,
          item.lineTotal,
          item.isInferred ? 1 : 0,
          item.sourceEvidence ?? null
        );
      });

      const valStmt = this.db.prepare(`
        INSERT INTO validation_results (
          invoice_id, rule_code, rule_name, severity, message, field_name, expected_value, actual_value
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const res of params.validationResults) {
        valStmt.run(
          invoiceId,
          res.ruleCode,
          res.ruleName,
          res.severity,
          res.message,
          res.fieldName,
          res.expectedValue,
          res.actualValue
        );
      }

      const histStmt = this.db.prepare(`
        INSERT INTO review_history (
          invoice_id, previous_status, new_status, reviewer_id, notes, changes_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      histStmt.run(
        invoiceId,
        null,
        params.initialReviewStatus,
        params.reviewerId || 'system-ingestion',
        `Automated ingestion via ${params.extractionProvider}. Status set to ${params.initialReviewStatus} for clerk review.`,
        null,
        now
      );

      this.db.exec('COMMIT;');
      return invoiceId;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public updateInvoiceReview(params: {
    invoiceId: number;
    correctedData: ExtractedInvoiceData;
    normalizedVendorName: string | null;
    normalizedInvoiceNumber: string | null;
    validationStatus: ValidationStatus;
    validationResults: ValidationRuleResult[];
    duplicateStatus: DuplicateStatus;
    duplicateAnalysis: DuplicateAnalysis;
    newReviewStatus: ReviewStatus;
    reviewerId: string;
    notes: string | null;
    changesDiff: Record<string, { from: unknown; to: unknown }>;
  }): InvoiceRecord {
    const existing = this.getInvoiceById(params.invoiceId);
    if (!existing) {
      throw new Error(`Invoice ${params.invoiceId} not found`);
    }

    const now = new Date().toISOString();
    const d = params.correctedData;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(`
          UPDATE invoices SET
            corrected_json = ?,
            vendor_name = ?,
            normalized_vendor_name = ?,
            vendor_address = ?,
            vendor_email = ?,
            vendor_tax_id = ?,
            invoice_number = ?,
            normalized_invoice_number = ?,
            invoice_date = ?,
            due_date = ?,
            po_number = ?,
            currency = ?,
            subtotal = ?,
            tax_amount = ?,
            discount = ?,
            shipping_charges = ?,
            grand_total = ?,
            amount_due = ?,
            validation_status = ?,
            duplicate_status = ?,
            duplicate_analysis_json = ?,
            review_status = ?,
            reviewer_id = ?,
            review_notes = ?,
            review_timestamp = ?,
            updated_at = ?
          WHERE id = ?
        `)
        .run(
          JSON.stringify(d),
          d.vendorName,
          params.normalizedVendorName,
          d.vendorAddress,
          d.vendorEmail,
          d.vendorTaxId,
          d.invoiceNumber,
          params.normalizedInvoiceNumber,
          d.invoiceDate,
          d.dueDate,
          d.poNumber,
          d.currency,
          d.subtotal,
          d.taxAmount,
          d.discount,
          d.shippingCharges,
          d.grandTotal,
          d.amountDue,
          params.validationStatus,
          params.duplicateStatus,
          JSON.stringify(params.duplicateAnalysis),
          params.newReviewStatus,
          params.reviewerId,
          params.notes,
          now,
          now,
          params.invoiceId
        );

      this.db.prepare('DELETE FROM invoice_line_items WHERE invoice_id = ?').run(params.invoiceId);
      const lineStmt = this.db.prepare(`
        INSERT INTO invoice_line_items (
          invoice_id, line_index, description, quantity, unit_price, tax_rate, line_total, is_inferred, source_evidence
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      d.lineItems.forEach((item, idx) => {
        lineStmt.run(
          params.invoiceId,
          idx,
          item.description,
          item.quantity,
          item.unitPrice,
          item.taxRate,
          item.lineTotal,
          item.isInferred ? 1 : 0,
          item.sourceEvidence ?? null
        );
      });

      this.db.prepare('DELETE FROM validation_results WHERE invoice_id = ?').run(params.invoiceId);
      const valStmt = this.db.prepare(`
        INSERT INTO validation_results (
          invoice_id, rule_code, rule_name, severity, message, field_name, expected_value, actual_value
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const res of params.validationResults) {
        valStmt.run(
          params.invoiceId,
          res.ruleCode,
          res.ruleName,
          res.severity,
          res.message,
          res.fieldName,
          res.expectedValue,
          res.actualValue
        );
      }

      this.db
        .prepare(`
          INSERT INTO review_history (
            invoice_id, previous_status, new_status, reviewer_id, notes, changes_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          params.invoiceId,
          existing.reviewStatus,
          params.newReviewStatus,
          params.reviewerId,
          params.notes,
          Object.keys(params.changesDiff).length > 0 ? JSON.stringify(params.changesDiff) : null,
          now
        );

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    const updated = this.getInvoiceById(params.invoiceId);
    if (!updated) throw new Error('Failed to retrieve updated invoice');
    return updated;
  }

  public getInvoiceById(id: number): InvoiceRecord | null {
    const row = this.db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;

    const lineRows = this.db
      .prepare('SELECT * FROM invoice_line_items WHERE invoice_id = ? ORDER BY line_index ASC')
      .all(id) as Array<Record<string, unknown>>;

    const valRows = this.db
      .prepare('SELECT * FROM validation_results WHERE invoice_id = ? ORDER BY id ASC')
      .all(id) as Array<Record<string, unknown>>;

    const histRows = this.db
      .prepare('SELECT * FROM review_history WHERE invoice_id = ? ORDER BY created_at DESC, id DESC')
      .all(id) as Array<Record<string, unknown>>;

    const extractedData = JSON.parse(String(row.extracted_json)) as ExtractedInvoiceData;
    const correctedData = JSON.parse(String(row.corrected_json)) as ExtractedInvoiceData;
    const duplicateAnalysis = JSON.parse(String(row.duplicate_analysis_json)) as DuplicateAnalysis;

    const lineItems: ExtractedLineItem[] = lineRows.map((l) => ({
      description: l.description !== null ? String(l.description) : null,
      quantity: l.quantity !== null ? Number(l.quantity) : null,
      unitPrice: l.unit_price !== null ? Number(l.unit_price) : null,
      taxRate: l.tax_rate !== null ? Number(l.tax_rate) : null,
      lineTotal: l.line_total !== null ? Number(l.line_total) : null,
      isInferred: Boolean(l.is_inferred),
      sourceEvidence: l.source_evidence !== null ? String(l.source_evidence) : null,
    }));

    const validationResults: ValidationRuleResult[] = valRows.map((v) => ({
      ruleCode: String(v.rule_code),
      ruleName: String(v.rule_name),
      severity: v.severity as ValidationRuleResult['severity'],
      message: String(v.message),
      fieldName: v.field_name !== null ? String(v.field_name) : null,
      expectedValue: v.expected_value !== null ? String(v.expected_value) : null,
      actualValue: v.actual_value !== null ? String(v.actual_value) : null,
    }));

    const reviewHistory: ReviewHistoryEntry[] = histRows.map((h) => ({
      id: Number(h.id),
      invoiceId: Number(h.invoice_id),
      previousStatus: h.previous_status !== null ? (String(h.previous_status) as ReviewStatus) : null,
      newStatus: String(h.new_status) as ReviewStatus,
      reviewerId: String(h.reviewer_id),
      notes: h.notes !== null ? String(h.notes) : null,
      changesJson: h.changes_json !== null ? String(h.changes_json) : null,
      createdAt: String(h.created_at),
    }));

    return {
      id: Number(row.id),
      fileName: String(row.file_name),
      fileMime: String(row.file_mime),
      fileSize: Number(row.file_size),
      fileHash: String(row.file_hash),
      fileStoragePath: String(row.file_storage_path),
      pageCount: Number(row.page_count),
      extractionProvider: String(row.extraction_provider),
      extractionMethod: String(row.extraction_method),
      ocrConfidence: row.ocr_confidence !== null ? Number(row.ocr_confidence) : null,
      rawExtractedText: String(row.raw_extracted_text),
      extractedData,
      correctedData,
      vendorName: row.vendor_name !== null ? String(row.vendor_name) : null,
      normalizedVendorName: row.normalized_vendor_name !== null ? String(row.normalized_vendor_name) : null,
      vendorAddress: row.vendor_address !== null ? String(row.vendor_address) : null,
      vendorEmail: row.vendor_email !== null ? String(row.vendor_email) : null,
      vendorTaxId: row.vendor_tax_id !== null ? String(row.vendor_tax_id) : null,
      invoiceNumber: row.invoice_number !== null ? String(row.invoice_number) : null,
      normalizedInvoiceNumber:
        row.normalized_invoice_number !== null ? String(row.normalized_invoice_number) : null,
      invoiceDate: row.invoice_date !== null ? String(row.invoice_date) : null,
      dueDate: row.due_date !== null ? String(row.due_date) : null,
      poNumber: row.po_number !== null ? String(row.po_number) : null,
      currency: row.currency !== null ? String(row.currency) : null,
      subtotal: row.subtotal !== null ? Number(row.subtotal) : null,
      taxAmount: row.tax_amount !== null ? Number(row.tax_amount) : null,
      discount: row.discount !== null ? Number(row.discount) : null,
      shippingCharges: row.shipping_charges !== null ? Number(row.shipping_charges) : null,
      grandTotal: row.grand_total !== null ? Number(row.grand_total) : null,
      amountDue: row.amount_due !== null ? Number(row.amount_due) : null,
      validationStatus: String(row.validation_status) as ValidationStatus,
      duplicateStatus: String(row.duplicate_status) as DuplicateStatus,
      reviewStatus: String(row.review_status) as ReviewStatus,
      reviewerId: row.reviewer_id !== null ? String(row.reviewer_id) : null,
      reviewNotes: row.review_notes !== null ? String(row.review_notes) : null,
      reviewTimestamp: row.review_timestamp !== null ? String(row.review_timestamp) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      lineItems,
      validationResults,
      duplicateAnalysis,
      reviewHistory,
    };
  }

  public listInvoices(filters?: {
    search?: string;
    validationStatus?: string;
    duplicateStatus?: string;
    reviewStatus?: string;
    sortBy?: 'created_at' | 'invoice_date' | 'grand_total' | 'vendor_name';
    sortDir?: 'asc' | 'desc';
  }): InvoiceListItem[] {
    const clauses: string[] = [];
    const args: Array<string | number> = [];

    if (filters?.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(COALESCE(vendor_name, \'\')) LIKE ? OR LOWER(COALESCE(invoice_number, \'\')) LIKE ? OR LOWER(COALESCE(po_number, \'\')) LIKE ? OR LOWER(file_name) LIKE ?)'
      );
      args.push(q, q, q, q);
    }
    if (filters?.validationStatus && filters.validationStatus !== 'all') {
      clauses.push('validation_status = ?');
      args.push(filters.validationStatus);
    }
    if (filters?.duplicateStatus && filters.duplicateStatus !== 'all') {
      clauses.push('duplicate_status = ?');
      args.push(filters.duplicateStatus);
    }
    if (filters?.reviewStatus && filters.reviewStatus !== 'all') {
      clauses.push('review_status = ?');
      args.push(filters.reviewStatus);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const allowedCols: Record<string, string> = {
      created_at: 'created_at',
      invoice_date: 'invoice_date',
      grand_total: 'grand_total',
      vendor_name: 'vendor_name',
    };
    const sortCol = allowedCols[filters?.sortBy || 'created_at'] || 'created_at';
    const sortDir = filters?.sortDir === 'asc' ? 'ASC' : 'DESC';

    const sql = `
      SELECT id, file_name, vendor_name, invoice_number, invoice_date, currency, grand_total,
             validation_status, duplicate_status, review_status, extraction_provider, created_at, updated_at
      FROM invoices
      ${whereSql}
      ORDER BY ${sortCol} ${sortDir}, id DESC
    `;

    const rows = this.db.prepare(sql).all(...args) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      fileName: String(r.file_name),
      vendorName: r.vendor_name !== null ? String(r.vendor_name) : null,
      invoiceNumber: r.invoice_number !== null ? String(r.invoice_number) : null,
      invoiceDate: r.invoice_date !== null ? String(r.invoice_date) : null,
      currency: r.currency !== null ? String(r.currency) : null,
      grandTotal: r.grand_total !== null ? Number(r.grand_total) : null,
      validationStatus: String(r.validation_status) as ValidationStatus,
      duplicateStatus: String(r.duplicate_status) as DuplicateStatus,
      reviewStatus: String(r.review_status) as ReviewStatus,
      extractionProvider: String(r.extraction_provider),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public getAllCandidateRecordsForDuplicateCheck(excludeInvoiceId?: number): Array<{
    id: number;
    fileName: string;
    fileHash: string;
    vendorName: string | null;
    normalizedVendorName: string | null;
    invoiceNumber: string | null;
    normalizedInvoiceNumber: string | null;
    invoiceDate: string | null;
    grandTotal: number | null;
    reviewStatus: ReviewStatus;
  }> {
    const sql = excludeInvoiceId
      ? `SELECT id, file_name, file_hash, vendor_name, normalized_vendor_name, invoice_number, normalized_invoice_number, invoice_date, grand_total, review_status FROM invoices WHERE id != ?`
      : `SELECT id, file_name, file_hash, vendor_name, normalized_vendor_name, invoice_number, normalized_invoice_number, invoice_date, grand_total, review_status FROM invoices`;
    const rows = (excludeInvoiceId ? this.db.prepare(sql).all(excludeInvoiceId) : this.db.prepare(sql).all()) as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => ({
      id: Number(r.id),
      fileName: String(r.file_name),
      fileHash: String(r.file_hash),
      vendorName: r.vendor_name !== null ? String(r.vendor_name) : null,
      normalizedVendorName: r.normalized_vendor_name !== null ? String(r.normalized_vendor_name) : null,
      invoiceNumber: r.invoice_number !== null ? String(r.invoice_number) : null,
      normalizedInvoiceNumber:
        r.normalized_invoice_number !== null ? String(r.normalized_invoice_number) : null,
      invoiceDate: r.invoice_date !== null ? String(r.invoice_date) : null,
      grandTotal: r.grand_total !== null ? Number(r.grand_total) : null,
      reviewStatus: String(r.review_status) as ReviewStatus,
    }));
  }

  public deleteInvoice(id: number): boolean {
    const res = this.db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  public getDashboardSummary(): DashboardSummary {
    const rows = this.db
      .prepare(
        `SELECT validation_status, duplicate_status, review_status, grand_total FROM invoices`
      )
      .all() as Array<{
      validation_status: ValidationStatus;
      duplicate_status: DuplicateStatus;
      review_status: ReviewStatus;
      grand_total: number | null;
    }>;

    let passedValidationCount = 0;
    let manualReviewCount = 0;
    let potentialDuplicateCount = 0;
    let financialFailureCount = 0;
    let verifiedForReviewCount = 0;
    let rejectedCount = 0;
    let totalFlaggedAmount = 0;

    const reviewCounts = new Map<ReviewStatus, number>([
      ['Pending Review', 0],
      ['Needs Correction', 0],
      ['Potential Duplicate', 0],
      ['Verified for Review', 0],
      ['Rejected by Reviewer', 0],
    ]);

    for (const r of rows) {
      if (r.validation_status === 'passed') passedValidationCount++;
      if (r.validation_status === 'failed') financialFailureCount++;
      if (r.duplicate_status !== 'none') potentialDuplicateCount++;
      if (
        r.review_status === 'Pending Review' ||
        r.review_status === 'Needs Correction' ||
        r.review_status === 'Potential Duplicate'
      ) {
        manualReviewCount++;
      }
      if (r.review_status === 'Verified for Review') verifiedForReviewCount++;
      if (r.review_status === 'Rejected by Reviewer') rejectedCount++;

      if (r.validation_status !== 'passed' || r.duplicate_status !== 'none') {
        totalFlaggedAmount += r.grand_total ?? 0;
      }
      reviewCounts.set(r.review_status, (reviewCounts.get(r.review_status) ?? 0) + 1);
    }

    const recentInvoices = this.listInvoices({ sortBy: 'created_at', sortDir: 'desc' }).slice(0, 8);

    return {
      totalInvoices: rows.length,
      passedValidationCount,
      manualReviewCount,
      potentialDuplicateCount,
      financialFailureCount,
      verifiedForReviewCount,
      rejectedCount,
      totalFlaggedAmount: Math.round(totalFlaggedAmount * 100) / 100,
      statusBreakdown: [
        { label: 'Passed Validation', count: passedValidationCount, color: '#16A34A' },
        {
          label: 'Needs Review',
          count: rows.filter((r) => r.validation_status === 'needs_review').length,
          color: '#D97706',
        },
        { label: 'Failed Validation', count: financialFailureCount, color: '#DC2626' },
      ],
      reviewBreakdown: Array.from(reviewCounts.entries()).map(([status, count]) => ({
        status,
        count,
      })),
      recentInvoices,
    };
  }

  public close(): void {
    this.db.close();
  }
}
