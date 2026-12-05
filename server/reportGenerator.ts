import { validateInvoice } from './validator.ts';
import type { InvoiceRecord, VerificationReport } from './types.ts';

export function buildVerificationReport(invoice: InvoiceRecord): VerificationReport {
  const valSummary = validateInvoice(invoice.correctedData);

  return {
    generatedAt: new Date().toISOString(),
    invoiceId: invoice.id,
    fileName: invoice.fileName,
    fileHash: invoice.fileHash,
    extractionProvider: invoice.extractionProvider,
    extractionMethod: invoice.extractionMethod,
    ocrConfidence: invoice.ocrConfidence,
    humanVerificationNotice:
      'Verification confirms data accuracy and flags duplicates or arithmetic anomalies. This report never authorizes or initiates payment; final approval remains with an authorized city council clerk.',
    extractedInformation: invoice.extractedData,
    correctedInformation: invoice.correctedData,
    validationStatus: invoice.validationStatus,
    validationResults: invoice.validationResults,
    missingInformation: valSummary.missingFields,
    financialInconsistencies: valSummary.financialInconsistencies,
    duplicateDetection: invoice.duplicateAnalysis,
    humanReview: {
      reviewStatus: invoice.reviewStatus,
      reviewerId: invoice.reviewerId,
      reviewTimestamp: invoice.reviewTimestamp,
      reviewNotes: invoice.reviewNotes,
      history: invoice.reviewHistory,
    },
  };
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function verificationReportToCsv(report: VerificationReport): string {
  const rows: string[][] = [];
  const d = report.correctedInformation;

  rows.push(['Section', 'Field / Rule', 'Value / Status', 'Details / Evidence']);
  rows.push(['Summary', 'Report Generated At', report.generatedAt, '']);
  rows.push(['Summary', 'Invoice Record ID', String(report.invoiceId), report.fileName]);
  rows.push(['Summary', 'File SHA-256 Hash', report.fileHash, '']);
  rows.push(['Summary', 'Extraction Provider', report.extractionProvider, `Method: ${report.extractionMethod}`]);
  rows.push([
    'Summary',
    'OCR Confidence',
    report.ocrConfidence !== null ? `${report.ocrConfidence}%` : 'N/A (non-OCR or AI vision)',
    'AI confidence is never equated with verified OCR confidence',
  ]);
  rows.push(['Summary', 'Validation Status', report.validationStatus, '']);
  rows.push(['Summary', 'Duplicate Status', report.duplicateDetection.status, report.duplicateDetection.summary]);
  rows.push(['Summary', 'Human Review Status', report.humanReview.reviewStatus, report.humanVerificationNotice]);
  rows.push(['Summary', 'Reviewer ID', report.humanReview.reviewerId || 'Unassigned', report.humanReview.reviewTimestamp || '']);

  const fields: Array<[string, unknown]> = [
    ['Vendor Name', d.vendorName],
    ['Vendor Address', d.vendorAddress],
    ['Vendor Email', d.vendorEmail],
    ['Vendor Tax ID', d.vendorTaxId],
    ['Invoice Number', d.invoiceNumber],
    ['Invoice Date', d.invoiceDate],
    ['Due Date', d.dueDate],
    ['PO Number', d.poNumber],
    ['Currency', d.currency],
    ['Subtotal', d.subtotal],
    ['Tax Amount', d.taxAmount],
    ['Discount', d.discount],
    ['Shipping Charges', d.shippingCharges],
    ['Grand Total', d.grandTotal],
    ['Amount Due', d.amountDue],
  ];

  for (const [label, val] of fields) {
    rows.push(['Invoice Data', label, val === null || val === undefined ? 'null' : String(val), '']);
  }

  d.lineItems.forEach((item, idx) => {
    rows.push([
      'Line Item',
      `Line ${idx + 1}: ${item.description || 'Unnamed'}`,
      `Qty ${item.quantity ?? 'null'} x ${item.unitPrice ?? 'null'} = ${item.lineTotal ?? 'null'}`,
      `Tax Rate: ${item.taxRate ?? 'null'}`,
    ]);
  });

  for (const v of report.validationResults) {
    rows.push(['Validation Rule', `${v.ruleCode} (${v.ruleName})`, v.severity.toUpperCase(), v.message]);
  }

  if (report.missingInformation.length > 0) {
    rows.push(['Missing Information', 'Missing Fields', report.missingInformation.join('; '), '']);
  }

  if (report.financialInconsistencies.length > 0) {
    for (const inc of report.financialInconsistencies) {
      rows.push(['Financial Inconsistency', 'Discrepancy', 'CRITICAL/WARNING', inc]);
    }
  }

  for (const dup of report.duplicateDetection.matches) {
    rows.push([
      'Duplicate Detection',
      `Match #${dup.matchedInvoiceId} (${dup.level})`,
      dup.severity.toUpperCase(),
      dup.reason,
    ]);
  }

  for (const hist of report.humanReview.history) {
    rows.push([
      'Review Audit Trail',
      `${hist.createdAt} (${hist.reviewerId})`,
      `${hist.previousStatus ?? 'NEW'} -> ${hist.newStatus}`,
      hist.notes || '',
    ]);
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}
