import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { InvoiceDatabase } from '../server/database.ts';
import { ingestInvoiceFile } from '../server/pipeline.ts';
import { buildVerificationReport, verificationReportToCsv } from '../server/reportGenerator.ts';
import { ensureSampleInvoicesExist, SAMPLE_INVOICES } from '../server/sampleGenerator.ts';

describe('End-to-End 6 Synthetic Test Invoices Pipeline', () => {
  it('processes all 6 synthetic invoice scenarios accurately with deterministic rule-based extraction', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartdocs-test-'));
    const sampleDir = path.join(tmpDir, 'samples');
    const uploadDir = path.join(tmpDir, 'uploads');
    await ensureSampleInvoicesExist(sampleDir);

    const db = new InvoiceDatabase(':memory:');
    const results: Record<string, Awaited<ReturnType<typeof ingestInvoiceFile>>> = {};

    for (const spec of SAMPLE_INVOICES) {
      const buf = fs.readFileSync(path.join(sampleDir, spec.fileName));
      results[spec.fileName] = await ingestInvoiceFile({
        db,
        storageDir: uploadDir,
        fileName: spec.fileName,
        mimeType: spec.mimeType,
        buffer: buf,
        forceRuleBased: true,
      });
    }

    // 1. Clean digital PDF
    const inv1 = results['01_clean_digital_acme_roadworks.pdf']!.invoice;
    expect(inv1.validationStatus).toBe('passed');
    expect(inv1.duplicateStatus).toBe('none');
    expect(inv1.grandTotal).toBe(3190);

    // 2. Scanned & blurry PNG (real Tesseract OCR)
    const inv2 = results['02_scanned_blurry_greenvalley_parks.png']!.invoice;
    expect(inv2.extractionMethod).toBe('tesseract_ocr');
    expect(inv2.ocrConfidence).not.toBeNull();
    expect(inv2.rawExtractedText.toLowerCase()).toContain('greenvalley');

    // 3. Missing invoice date
    const inv3 = results['03_missing_date_civic_it.pdf']!.invoice;
    expect(inv3.invoiceDate).toBeNull();
    expect(inv3.validationStatus).toBe('failed');
    expect(inv3.reviewStatus).toBe('Needs Correction');

    // 4. Duplicate invoice number (Acme Roadworks Limited vs Ltd)
    const inv4 = results['04_duplicate_acme_roadworks.pdf']!.invoice;
    expect(inv4.duplicateStatus).toBe('exact');
    expect(inv4.reviewStatus).toBe('Potential Duplicate');
    expect(inv4.duplicateAnalysis.matches.some((m) => m.matchedInvoiceId === inv1.id)).toBe(true);

    // 5. Incorrect line-item total (4 * 125 = 500, stated 550)
    const inv5 = results['05_math_error_harbour_electrical.pdf']!.invoice;
    expect(inv5.validationStatus).toBe('failed');
    expect(inv5.validationResults.some((r) => r.ruleCode === 'LINE_ITEM_MATH' && r.severity === 'critical')).toBe(true);

    // 6. Different vendor with same amount ($3190.00) -> NOT flagged as duplicate
    const inv6 = results['06_same_amount_different_vendor_metro_water.pdf']!.invoice;
    expect(inv6.grandTotal).toBe(3190);
    expect(inv6.validationStatus).toBe('passed');
    expect(inv6.duplicateStatus).toBe('none');

    // Verify JSON & CSV report export
    const report = buildVerificationReport(inv5);
    expect(report.financialInconsistencies.length).toBeGreaterThan(0);
    const csv = verificationReportToCsv(report);
    expect(csv).toContain('LINE_ITEM_MATH');
    expect(csv).toContain('CRITICAL');

    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 60000);
});
