import { describe, expect, it } from 'vitest';
import { extractWithRuleBasedFallback } from '../server/aiExtractor.ts';
import { ExtractedInvoiceSchema } from '../server/types.ts';

describe('Structured Extraction & Schema Validation', () => {
  it('validates a complete structured invoice against ExtractedInvoiceSchema', () => {
    const parsed = ExtractedInvoiceSchema.parse({
      vendorName: 'Acme Roadworks Ltd',
      vendorAddress: '42 Quarry Road',
      vendorEmail: 'billing@acmeroadworks.example',
      vendorTaxId: '48-123-456-789',
      invoiceNumber: 'INV-2026-1042',
      invoiceDate: '2026-11-10',
      dueDate: '2026-12-10',
      poNumber: 'PO-CC-8821',
      currency: 'USD',
      subtotal: 2900.0,
      taxAmount: 290.0,
      discount: 0,
      shippingCharges: 0,
      grandTotal: 3190.0,
      amountDue: 3190.0,
      lineItems: [
        {
          description: 'Asphalt Patching Crew',
          quantity: 12,
          unitPrice: 145.0,
          taxRate: null,
          lineTotal: 1740.0,
          isInferred: false,
          sourceEvidence: 'Asphalt Patching Crew 12 $145.00 $1740.00',
        },
      ],
      fieldOrigins: { vendorName: 'extracted', invoiceNumber: 'extracted' },
      ambiguousFields: [],
      sourceEvidence: { invoiceNumber: 'Invoice Number: INV-2026-1042' },
    });

    expect(parsed.vendorName).toBe('Acme Roadworks Ltd');
    expect(parsed.lineItems).toHaveLength(1);
  });

  it('extracts structured fields via rule-based fallback and preserves null for missing values', () => {
    const sampleText = `
      Vendor: Civic IT Solutions Pty Ltd
      Address: Level 3, 100 Civic Plaza
      Email: ar@civicit.example
      Invoice Number: INV-CIT-309
      Currency: USD
      Library Workstation Security Patch 8 $120.00 $960.00
      Subtotal: $960.00
      Tax (10%): $96.00
      Grand Total: $1056.00
    `;

    const result = extractWithRuleBasedFallback(sampleText);

    expect(result.vendorName).toBe('Civic IT Solutions Pty Ltd');
    expect(result.invoiceNumber).toBe('INV-CIT-309');
    expect(result.invoiceDate).toBeNull();
    expect(result.dueDate).toBeNull();
    expect(result.fieldOrigins.invoiceDate).toBe('missing');
    expect(result.subtotal).toBe(960);
    expect(result.taxAmount).toBe(96);
    expect(result.grandTotal).toBe(1056);
    expect(result.lineItems).toHaveLength(1);
    expect(result.lineItems[0]?.lineTotal).toBe(960);
  });

  it('does not invent values when text is empty', () => {
    const result = extractWithRuleBasedFallback('');
    expect(result.vendorName).toBeNull();
    expect(result.invoiceNumber).toBeNull();
    expect(result.grandTotal).toBeNull();
    expect(result.lineItems).toEqual([]);
  });

  it('flags ambiguous numeric slash dates like 04/05/2026', () => {
    const result = extractWithRuleBasedFallback(`
      Vendor: Northside Supply Co
      Invoice Number: INV-101
      Invoice Date: 04/05/2026
      Grand Total: $100.00
    `);
    expect(result.ambiguousFields).toContain('invoiceDate');
    expect(result.fieldOrigins.invoiceDate).toBe('inferred');
  });
});
