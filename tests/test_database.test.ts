import { describe, expect, it } from 'vitest';
import { InvoiceDatabase } from '../server/database.ts';
import { validateUploadedFile } from '../server/documentProcessor.ts';
import { applyHumanReviewUpdate } from '../server/pipeline.ts';
import type { ExtractedInvoiceData } from '../server/types.ts';

function sampleData(): ExtractedInvoiceData {
  return {
    vendorName: 'Harbour Electrical Services',
    vendorAddress: '7 Dockside Terrace',
    vendorEmail: 'finance@harbourelectrical.example',
    vendorTaxId: '33-8841200',
    invoiceNumber: 'INV-HE-5520',
    invoiceDate: '2026-11-18',
    dueDate: '2026-12-18',
    poNumber: 'PO-CC-9100',
    currency: 'USD',
    subtotal: 800,
    taxAmount: 80,
    discount: 0,
    shippingCharges: 0,
    grandTotal: 880,
    amountDue: 880,
    lineItems: [
      {
        description: 'Streetlight Retrofit',
        quantity: 4,
        unitPrice: 125,
        taxRate: null,
        lineTotal: 500,
        isInferred: false,
        sourceEvidence: null,
      },
      {
        description: 'Emergency Callout',
        quantity: 2,
        unitPrice: 150,
        taxRate: null,
        lineTotal: 300,
        isInferred: false,
        sourceEvidence: null,
      },
    ],
    fieldOrigins: {},
    ambiguousFields: [],
    sourceEvidence: {},
  };
}

describe('File Validation & SQLite Database Operations', () => {
  it('rejects unsupported extensions, empty files, oversized files, and spoofed PDFs', () => {
    const emptyRes = validateUploadedFile('inv.pdf', 'application/pdf', Buffer.alloc(0));
    expect(emptyRes.valid).toBe(false);

    const badExt = validateUploadedFile('inv.exe', 'application/octet-stream', Buffer.from('MZ123'));
    expect(badExt.valid).toBe(false);

    const fakePdf = validateUploadedFile('corrupt.pdf', 'application/pdf', Buffer.from('NOT A REAL PDF'));
    expect(fakePdf.valid).toBe(false);
    expect(fakePdf.error).toContain('%PDF-');

    const validPng = validateUploadedFile(
      'scan.png',
      'image/png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
    expect(validPng.valid).toBe(true);
  });

  it('inserts, retrieves, updates with review audit history, and searches SQLite records', () => {
    const db = new InvoiceDatabase(':memory:');
    const id = db.insertInvoice({
      fileName: 'harbour.pdf',
      fileMime: 'application/pdf',
      fileSize: 2048,
      fileHash: 'abc123',
      fileStoragePath: '/tmp/harbour.pdf',
      pageCount: 1,
      extractionProvider: 'rule-based-fallback',
      extractionMethod: 'pdf_text',
      ocrConfidence: null,
      rawExtractedText: 'Harbour Electrical Services',
      extractedData: sampleData(),
      normalizedVendorName: 'harbour electrical services',
      normalizedInvoiceNumber: 'INVHE5520',
      validationStatus: 'passed',
      validationResults: [],
      duplicateStatus: 'none',
      duplicateAnalysis: { status: 'none', matches: [], summary: 'None' },
      initialReviewStatus: 'Pending Review',
    });

    const loaded = db.getInvoiceById(id);
    expect(loaded).not.toBeNull();
    expect(loaded?.lineItems).toHaveLength(2);
    expect(loaded?.reviewHistory).toHaveLength(1);

    const corrected = sampleData();
    corrected.poNumber = 'PO-CC-9199';

    const updated = applyHumanReviewUpdate({
      db,
      invoiceId: id,
      correctedData: corrected,
      newReviewStatus: 'Verified for Review',
      reviewerId: 'clerk-jane',
      notes: 'Verified PO update with engineering department.',
    });

    expect(updated.reviewStatus).toBe('Verified for Review');
    expect(updated.poNumber).toBe('PO-CC-9199');
    expect(updated.extractedData.poNumber).toBe('PO-CC-9100'); // Original preserved
    expect(updated.reviewHistory).toHaveLength(2);
    expect(updated.reviewHistory[0]?.changesJson).toContain('PO-CC-9199');

    const searchRes = db.listInvoices({ search: 'harbour' });
    expect(searchRes).toHaveLength(1);
    db.close();
  });
});
