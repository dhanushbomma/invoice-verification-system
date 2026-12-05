import { describe, expect, it } from 'vitest';
import { validateInvoice } from '../server/validator.ts';
import type { ExtractedInvoiceData } from '../server/types.ts';

function baseValidInvoice(): ExtractedInvoiceData {
  return {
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
        sourceEvidence: null,
      },
      {
        description: 'Bitumen Sealant Drum',
        quantity: 4,
        unitPrice: 210.0,
        taxRate: null,
        lineTotal: 840.0,
        isInferred: false,
        sourceEvidence: null,
      },
      {
        description: 'Traffic Cone Hire',
        quantity: 1,
        unitPrice: 320.0,
        taxRate: null,
        lineTotal: 320.0,
        isInferred: false,
        sourceEvidence: null,
      },
    ],
    fieldOrigins: {},
    ambiguousFields: [],
    sourceEvidence: {},
  };
}

describe('Deterministic Decimal Validation Engine', () => {
  it('passes a clean invoice with exact Decimal math', () => {
    const summary = validateInvoice(baseValidInvoice(), 0.02);
    expect(summary.status).toBe('passed');
    expect(summary.criticalCount).toBe(0);
    expect(summary.warningCount).toBe(0);
  });

  it('handles floating-point trap values accurately via Decimal (0.1 + 0.2 = 0.30)', () => {
    const inv = baseValidInvoice();
    inv.lineItems = [
      { description: 'Item A', quantity: 1, unitPrice: 0.1, taxRate: null, lineTotal: 0.1, isInferred: false, sourceEvidence: null },
      { description: 'Item B', quantity: 1, unitPrice: 0.2, taxRate: null, lineTotal: 0.2, isInferred: false, sourceEvidence: null },
    ];
    inv.subtotal = 0.3;
    inv.taxAmount = 0.03;
    inv.grandTotal = 0.33;
    inv.amountDue = 0.33;

    const summary = validateInvoice(inv, 0.0);
    expect(summary.status).toBe('passed');
  });

  it('flags critical failure when line item Qty x UnitPrice != LineTotal', () => {
    const inv = baseValidInvoice();
    inv.lineItems[0]!.lineTotal = 1790.0; // 12 * 145 = 1740, not 1790
    inv.subtotal = 2950.0;
    inv.grandTotal = 3240.0;
    inv.amountDue = 3240.0;

    const summary = validateInvoice(inv, 0.02);
    expect(summary.status).toBe('failed');
    const rule = summary.results.find((r) => r.ruleCode === 'LINE_ITEM_MATH');
    expect(rule?.severity).toBe('critical');
    expect(rule?.message).toContain('1740.00');
    expect(rule?.message).toContain('1790.00');
  });

  it('flags critical failure when subtotal + tax - discount + shipping != grandTotal', () => {
    const inv = baseValidInvoice();
    inv.grandTotal = 3250.0; // Should be 3190.00

    const summary = validateInvoice(inv, 0.02);
    expect(summary.status).toBe('failed');
    const rule = summary.results.find((r) => r.ruleCode === 'TOTAL_COMPUTATION');
    expect(rule?.severity).toBe('critical');
  });

  it('allows rounding differences within configured tolerance', () => {
    const inv = baseValidInvoice();
    inv.grandTotal = 3190.01;
    inv.amountDue = 3190.01;

    const summary = validateInvoice(inv, 0.02);
    expect(summary.status).toBe('passed');
  });

  it('flags missing invoice date, invalid calendar dates, and due date earlier than invoice date', () => {
    const inv1 = baseValidInvoice();
    inv1.invoiceDate = null;
    expect(validateInvoice(inv1).status).toBe('failed');

    const inv2 = baseValidInvoice();
    inv2.invoiceDate = '2026-02-30'; // Invalid calendar date
    expect(validateInvoice(inv2).status).toBe('failed');

    const inv3 = baseValidInvoice();
    inv3.invoiceDate = '2026-12-10';
    inv3.dueDate = '2026-11-01'; // Earlier than invoice date
    const s3 = validateInvoice(inv3);
    expect(s3.status).toBe('failed');
    expect(s3.results.find((r) => r.ruleCode === 'DATE_ORDER')?.severity).toBe('critical');
  });

  it('flags negative amounts, missing currency, and missing invoice numbers', () => {
    const inv = baseValidInvoice();
    inv.currency = null;
    inv.invoiceNumber = null;
    inv.taxAmount = -15;

    const summary = validateInvoice(inv);
    expect(summary.status).toBe('failed');
    expect(summary.results.find((r) => r.ruleCode === 'CURRENCY_CHECK')?.severity).toBe('warning');
    expect(summary.results.find((r) => r.ruleCode === 'INVOICE_NUMBER_CHECK')?.severity).toBe('critical');
    expect(summary.results.find((r) => r.ruleCode === 'SUSPICIOUS_AMOUNTS')?.severity).toBe('critical');
  });
});
