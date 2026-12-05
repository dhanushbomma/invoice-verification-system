import Decimal from 'decimal.js';
import type {
  ExtractedInvoiceData,
  ValidationRuleResult,
  ValidationStatus,
  ValidationSummary,
} from './types.ts';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KNOWN_CURRENCIES = new Set([
  'USD',
  'AUD',
  'NZD',
  'GBP',
  'EUR',
  'CAD',
  'SGD',
  'JPY',
  'CHF',
  'INR',
]);

function parseStrictIsoDate(value: string | null): { valid: boolean; date?: Date; reason?: string } {
  if (!value || !value.trim()) {
    return { valid: false, reason: 'Missing date value' };
  }
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) {
    return {
      valid: false,
      reason: `Date "${trimmed}" is not in standard YYYY-MM-DD format.`,
    };
  }
  const [yStr, mStr, dStr] = trimmed.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return {
      valid: false,
      reason: `Date "${trimmed}" is not a valid calendar date.`,
    };
  }
  return { valid: true, date: dt };
}

function fmtMoney(val: Decimal | number | null): string {
  if (val === null) return 'null';
  const d = val instanceof Decimal ? val : new Decimal(val);
  return d.toFixed(2);
}

export function validateInvoice(
  data: ExtractedInvoiceData,
  roundingTolerance: number = 0.02
): ValidationSummary {
  const results: ValidationRuleResult[] = [];
  const missingFields: string[] = [];
  const financialInconsistencies: string[] = [];
  const tol = new Decimal(Math.max(0, roundingTolerance));

  // 1. Required-field validation
  const requiredChecks: Array<{ key: keyof ExtractedInvoiceData; label: string }> = [
    { key: 'vendorName', label: 'Vendor Name' },
    { key: 'invoiceNumber', label: 'Invoice Number' },
    { key: 'invoiceDate', label: 'Invoice Date' },
    { key: 'grandTotal', label: 'Grand Total' },
  ];

  const missingRequired: string[] = [];
  for (const chk of requiredChecks) {
    const v = data[chk.key];
    if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) {
      missingRequired.push(chk.label);
      missingFields.push(chk.label);
    }
  }

  if (data.dueDate === null || data.dueDate === undefined || data.dueDate.trim() === '') {
    missingFields.push('Due Date');
  }
  if (data.currency === null || data.currency === undefined || data.currency.trim() === '') {
    missingFields.push('Currency');
  }

  if (missingRequired.length > 0) {
    results.push({
      ruleCode: 'REQ_FIELDS',
      ruleName: 'Required Field Completeness',
      severity: 'critical',
      message: `Missing required invoice fields: ${missingRequired.join(', ')}.`,
      fieldName: missingRequired[0],
      expectedValue: 'Non-empty required fields',
      actualValue: `Missing: ${missingRequired.join(', ')}`,
    });
  } else {
    results.push({
      ruleCode: 'REQ_FIELDS',
      ruleName: 'Required Field Completeness',
      severity: 'pass',
      message: 'All core required fields (vendor, invoice #, invoice date, grand total) are present.',
      fieldName: null,
      expectedValue: null,
      actualValue: null,
    });
  }

  // 2. Invoice Number check (rule 10)
  const invNum = data.invoiceNumber?.trim() ?? '';
  if (!invNum) {
    results.push({
      ruleCode: 'INVOICE_NUMBER_CHECK',
      ruleName: 'Invoice Number Presence',
      severity: 'critical',
      message: 'Invoice number is missing; cannot track uniqueness or prevent duplicate payments.',
      fieldName: 'invoiceNumber',
      expectedValue: 'Valid supplier invoice identifier',
      actualValue: 'null',
    });
  } else if (/^(n\/a|na|none|unknown|null|tbd|0+)$/i.test(invNum)) {
    results.push({
      ruleCode: 'INVOICE_NUMBER_CHECK',
      ruleName: 'Invoice Number Presence',
      severity: 'critical',
      message: `Invoice number "${invNum}" appears to be a placeholder rather than a real supplier reference.`,
      fieldName: 'invoiceNumber',
      expectedValue: 'Unique supplier invoice number',
      actualValue: invNum,
    });
  } else {
    results.push({
      ruleCode: 'INVOICE_NUMBER_CHECK',
      ruleName: 'Invoice Number Presence',
      severity: 'pass',
      message: `Invoice number "${invNum}" is present.`,
      fieldName: 'invoiceNumber',
      expectedValue: null,
      actualValue: invNum,
    });
  }

  // 3. Currency check (rule 8)
  const curr = data.currency?.trim().toUpperCase() ?? '';
  if (!curr) {
    results.push({
      ruleCode: 'CURRENCY_CHECK',
      ruleName: 'Currency Specification',
      severity: 'warning',
      message: 'Currency code is missing from the invoice; verify payment currency before processing.',
      fieldName: 'currency',
      expectedValue: 'ISO 4217 currency code (e.g., USD, AUD)',
      actualValue: 'null',
    });
  } else if (!KNOWN_CURRENCIES.has(curr)) {
    results.push({
      ruleCode: 'CURRENCY_CHECK',
      ruleName: 'Currency Specification',
      severity: 'warning',
      message: `Unusual or unrecognized currency code "${curr}". Confirm council AP currency support.`,
      fieldName: 'currency',
      expectedValue: 'Standard ISO 4217 currency code',
      actualValue: curr,
    });
  } else {
    results.push({
      ruleCode: 'CURRENCY_CHECK',
      ruleName: 'Currency Specification',
      severity: 'pass',
      message: `Currency "${curr}" verified.`,
      fieldName: 'currency',
      expectedValue: null,
      actualValue: curr,
    });
  }

  // 4. Date format & Date ordering validation (rules 2 & 9)
  const invDateParsed = parseStrictIsoDate(data.invoiceDate);
  const dueDateParsed = data.dueDate ? parseStrictIsoDate(data.dueDate) : null;

  if (!data.invoiceDate) {
    results.push({
      ruleCode: 'DATE_FORMAT',
      ruleName: 'Date Format Validation',
      severity: 'critical',
      message: 'Invoice date is missing. Date is required to determine fiscal period and duplicate window.',
      fieldName: 'invoiceDate',
      expectedValue: 'YYYY-MM-DD',
      actualValue: 'null',
    });
  } else if (!invDateParsed.valid) {
    results.push({
      ruleCode: 'DATE_FORMAT',
      ruleName: 'Date Format Validation',
      severity: 'critical',
      message: `Invalid invoice date: ${invDateParsed.reason}`,
      fieldName: 'invoiceDate',
      expectedValue: 'YYYY-MM-DD',
      actualValue: data.invoiceDate,
    });
  } else if (data.dueDate && dueDateParsed && !dueDateParsed.valid) {
    results.push({
      ruleCode: 'DATE_FORMAT',
      ruleName: 'Date Format Validation',
      severity: 'warning',
      message: `Invalid due date: ${dueDateParsed.reason}`,
      fieldName: 'dueDate',
      expectedValue: 'YYYY-MM-DD',
      actualValue: data.dueDate,
    });
  } else {
    results.push({
      ruleCode: 'DATE_FORMAT',
      ruleName: 'Date Format Validation',
      severity: 'pass',
      message: 'Invoice date format is valid ISO YYYY-MM-DD.',
      fieldName: 'invoiceDate',
      expectedValue: null,
      actualValue: data.invoiceDate,
    });
  }

  if (invDateParsed.valid && invDateParsed.date) {
    if (!data.dueDate) {
      results.push({
        ruleCode: 'DATE_ORDER',
        ruleName: 'Invoice & Due Date Consistency',
        severity: 'warning',
        message: 'Payment due date is missing; clerk should confirm council payment terms.',
        fieldName: 'dueDate',
        expectedValue: 'Due date >= Invoice date',
        actualValue: 'null',
      });
    } else if (dueDateParsed?.valid && dueDateParsed.date) {
      if (dueDateParsed.date.getTime() < invDateParsed.date.getTime()) {
        results.push({
          ruleCode: 'DATE_ORDER',
          ruleName: 'Invoice & Due Date Consistency',
          severity: 'critical',
          message: `Due date (${data.dueDate}) is earlier than invoice date (${data.invoiceDate}).`,
          fieldName: 'dueDate',
          expectedValue: `>= ${data.invoiceDate}`,
          actualValue: data.dueDate,
        });
      } else {
        results.push({
          ruleCode: 'DATE_ORDER',
          ruleName: 'Invoice & Due Date Consistency',
          severity: 'pass',
          message: `Due date (${data.dueDate}) is on or after invoice date (${data.invoiceDate}).`,
          fieldName: 'dueDate',
          expectedValue: null,
          actualValue: data.dueDate,
        });
      }
    }
  }

  // 5. Negative or suspicious amounts (rule 7)
  const amountChecks: Array<{ label: string; field: string; val: number | null }> = [
    { label: 'Subtotal', field: 'subtotal', val: data.subtotal },
    { label: 'Tax Amount', field: 'taxAmount', val: data.taxAmount },
    { label: 'Shipping Charges', field: 'shippingCharges', val: data.shippingCharges },
    { label: 'Discount', field: 'discount', val: data.discount },
    { label: 'Grand Total', field: 'grandTotal', val: data.grandTotal },
    { label: 'Amount Due', field: 'amountDue', val: data.amountDue },
  ];

  const suspiciousMsgs: string[] = [];
  for (const item of amountChecks) {
    if (item.val !== null && item.val !== undefined) {
      if (!Number.isFinite(item.val)) {
        suspiciousMsgs.push(`${item.label} is not a finite number.`);
      } else if (new Decimal(item.val).lt(0)) {
        suspiciousMsgs.push(`${item.label} is negative (${item.val}).`);
      }
    }
  }
  if (data.grandTotal !== null && new Decimal(data.grandTotal).eq(0)) {
    suspiciousMsgs.push('Grand total is 0.00; confirm whether invoice is a zero-dollar statement or extraction error.');
  }
  data.lineItems.forEach((li, idx) => {
    if (li.quantity !== null && new Decimal(li.quantity).lt(0)) {
      suspiciousMsgs.push(`Line ${idx + 1} has negative quantity (${li.quantity}).`);
    }
    if (li.unitPrice !== null && new Decimal(li.unitPrice).lt(0)) {
      suspiciousMsgs.push(`Line ${idx + 1} has negative unit price (${li.unitPrice}).`);
    }
    if (li.lineTotal !== null && new Decimal(li.lineTotal).lt(0)) {
      suspiciousMsgs.push(`Line ${idx + 1} has negative line total (${li.lineTotal}).`);
    }
  });

  if (suspiciousMsgs.length > 0) {
    financialInconsistencies.push(...suspiciousMsgs);
    results.push({
      ruleCode: 'SUSPICIOUS_AMOUNTS',
      ruleName: 'Negative or Suspicious Amounts',
      severity: 'critical',
      message: suspiciousMsgs.join(' '),
      fieldName: 'grandTotal',
      expectedValue: 'Non-negative monetary values',
      actualValue: suspiciousMsgs[0],
    });
  } else {
    results.push({
      ruleCode: 'SUSPICIOUS_AMOUNTS',
      ruleName: 'Negative or Suspicious Amounts',
      severity: 'pass',
      message: 'No negative or invalid monetary values detected.',
      fieldName: null,
      expectedValue: null,
      actualValue: null,
    });
  }

  // 6. Quantity × Unit Price validation for every line item (rule 3)
  if (data.lineItems.length === 0) {
    results.push({
      ruleCode: 'LINE_ITEM_MATH',
      ruleName: 'Line-Item Calculation (Qty × Unit Price)',
      severity: 'warning',
      message: 'No line items were extracted; clerk must verify itemized charges against original document.',
      fieldName: 'lineItems',
      expectedValue: '>= 1 itemized line',
      actualValue: '0 lines',
    });
  } else {
    const lineFailures: string[] = [];
    let checkedLines = 0;

    data.lineItems.forEach((item, idx) => {
      if (item.quantity !== null && item.unitPrice !== null && item.lineTotal !== null) {
        checkedLines++;
        const qty = new Decimal(item.quantity);
        const unit = new Decimal(item.unitPrice);
        const expectedPreTax = qty.mul(unit);
        const actual = new Decimal(item.lineTotal);
        const diffPreTax = expectedPreTax.minus(actual).abs();

        // Also check if line total includes line-level taxRate
        let matchesWithLineTax = false;
        let expectedWithTax = expectedPreTax;
        if (item.taxRate !== null && item.taxRate > 0) {
          const taxMultiplier = new Decimal(1).plus(new Decimal(item.taxRate).div(100));
          expectedWithTax = expectedPreTax.mul(taxMultiplier);
          if (expectedWithTax.minus(actual).abs().lte(tol)) {
            matchesWithLineTax = true;
          }
        }

        if (diffPreTax.gt(tol) && !matchesWithLineTax) {
          const msg = `Line ${idx + 1} ("${item.description || 'Unnamed item'}"): ${qty.toString()} × ${fmtMoney(unit)} = ${fmtMoney(expectedPreTax)}, but stated line total is ${fmtMoney(actual)} (variance ${fmtMoney(actual.minus(expectedPreTax))}).`;
          lineFailures.push(msg);
          financialInconsistencies.push(msg);
        }
      } else if (item.lineTotal === null) {
        lineFailures.push(`Line ${idx + 1} ("${item.description || 'Unnamed item'}") is missing a line total.`);
      }
    });

    if (lineFailures.length > 0) {
      results.push({
        ruleCode: 'LINE_ITEM_MATH',
        ruleName: 'Line-Item Calculation (Qty × Unit Price)',
        severity: 'critical',
        message: lineFailures.join(' '),
        fieldName: 'lineItems',
        expectedValue: 'Qty × Unit Price = Line Total',
        actualValue: lineFailures[0],
      });
    } else if (checkedLines === 0) {
      results.push({
        ruleCode: 'LINE_ITEM_MATH',
        ruleName: 'Line-Item Calculation (Qty × Unit Price)',
        severity: 'warning',
        message: 'Line items lack quantity or unit price breakdown; arithmetic could not be independently verified.',
        fieldName: 'lineItems',
        expectedValue: 'Quantity and unit price per line',
        actualValue: 'Missing qty/unit price',
      });
    } else {
      results.push({
        ruleCode: 'LINE_ITEM_MATH',
        ruleName: 'Line-Item Calculation (Qty × Unit Price)',
        severity: 'pass',
        message: `All ${checkedLines} line items pass Qty × Unit Price arithmetic within ±${tol.toFixed(2)} tolerance.`,
        fieldName: 'lineItems',
        expectedValue: null,
        actualValue: `${checkedLines} verified`,
      });
    }
  }

  // 7. Line-item subtotal validation (rule 4)
  const lineTotals = data.lineItems
    .map((li) => li.lineTotal)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (lineTotals.length > 0 && data.subtotal !== null) {
    const sumLines = lineTotals.reduce((acc, v) => acc.plus(new Decimal(v)), new Decimal(0));
    const statedSubtotal = new Decimal(data.subtotal);
    const diff = sumLines.minus(statedSubtotal).abs();

    if (diff.gt(tol)) {
      const msg = `Sum of line items (${fmtMoney(sumLines)}) does not match stated subtotal (${fmtMoney(statedSubtotal)}); discrepancy of ${fmtMoney(statedSubtotal.minus(sumLines))}.`;
      financialInconsistencies.push(msg);
      results.push({
        ruleCode: 'LINE_SUBTOTAL',
        ruleName: 'Line-Items Sum vs. Subtotal',
        severity: 'critical',
        message: msg,
        fieldName: 'subtotal',
        expectedValue: fmtMoney(sumLines),
        actualValue: fmtMoney(statedSubtotal),
      });
    } else {
      results.push({
        ruleCode: 'LINE_SUBTOTAL',
        ruleName: 'Line-Items Sum vs. Subtotal',
        severity: 'pass',
        message: `Sum of line items (${fmtMoney(sumLines)}) matches stated subtotal (${fmtMoney(statedSubtotal)}).`,
        fieldName: 'subtotal',
        expectedValue: fmtMoney(sumLines),
        actualValue: fmtMoney(statedSubtotal),
      });
    }
  } else if (data.subtotal === null) {
    results.push({
      ruleCode: 'LINE_SUBTOTAL',
      ruleName: 'Line-Items Sum vs. Subtotal',
      severity: 'warning',
      message: 'Subtotal is missing; cannot verify line-item summation against subtotal.',
      fieldName: 'subtotal',
      expectedValue: lineTotals.length > 0 ? fmtMoney(lineTotals.reduce((a, b) => a.plus(b), new Decimal(0))) : 'Numeric subtotal',
      actualValue: 'null',
    });
  }

  // 8. Subtotal + Tax + Shipping - Discount = Grand Total (rule 5)
  if (data.subtotal !== null && data.grandTotal !== null) {
    const sub = new Decimal(data.subtotal);
    const tax = new Decimal(data.taxAmount ?? 0);
    const shipping = new Decimal(data.shippingCharges ?? 0);
    const discount = new Decimal(data.discount ?? 0);
    const expectedGrand = sub.plus(tax).plus(shipping).minus(discount);
    const actualGrand = new Decimal(data.grandTotal);
    const diff = expectedGrand.minus(actualGrand).abs();

    if (diff.gt(tol)) {
      const msg = `Subtotal (${fmtMoney(sub)}) + Tax (${fmtMoney(tax)}) + Shipping (${fmtMoney(shipping)}) - Discount (${fmtMoney(discount)}) = ${fmtMoney(expectedGrand)}, which differs from stated Grand Total (${fmtMoney(actualGrand)}) by ${fmtMoney(actualGrand.minus(expectedGrand))}.`;
      financialInconsistencies.push(msg);
      results.push({
        ruleCode: 'TOTAL_COMPUTATION',
        ruleName: 'Subtotal + Charges vs. Grand Total',
        severity: 'critical',
        message: msg,
        fieldName: 'grandTotal',
        expectedValue: fmtMoney(expectedGrand),
        actualValue: fmtMoney(actualGrand),
      });
    } else {
      results.push({
        ruleCode: 'TOTAL_COMPUTATION',
        ruleName: 'Subtotal + Charges vs. Grand Total',
        severity: 'pass',
        message: `Grand Total (${fmtMoney(actualGrand)}) reconciles cleanly with Subtotal + Tax + Shipping - Discount (${fmtMoney(expectedGrand)}).`,
        fieldName: 'grandTotal',
        expectedValue: fmtMoney(expectedGrand),
        actualValue: fmtMoney(actualGrand),
      });
    }
  } else {
    results.push({
      ruleCode: 'TOTAL_COMPUTATION',
      ruleName: 'Subtotal + Charges vs. Grand Total',
      severity: data.grandTotal === null ? 'critical' : 'warning',
      message:
        data.grandTotal === null
          ? 'Grand Total is missing; financial reconciliation cannot complete.'
          : 'Subtotal is missing; cannot verify Tax/Charges arithmetic against Grand Total.',
      fieldName: data.grandTotal === null ? 'grandTotal' : 'subtotal',
      expectedValue: 'Both Subtotal and Grand Total',
      actualValue: `Subtotal=${data.subtotal ?? 'null'}, GrandTotal=${data.grandTotal ?? 'null'}`,
    });
  }

  // 9. Grand Total vs Amount Due consistency (rule 6)
  if (data.grandTotal !== null && data.amountDue !== null) {
    const gt = new Decimal(data.grandTotal);
    const due = new Decimal(data.amountDue);
    const diff = gt.minus(due).abs();

    if (diff.gt(tol)) {
      const msg = `Amount Due (${fmtMoney(due)}) differs from Grand Total (${fmtMoney(gt)}) by ${fmtMoney(due.minus(gt))}. Confirm if prior partial payment or credit applies.`;
      financialInconsistencies.push(msg);
      results.push({
        ruleCode: 'AMOUNT_DUE_CONSISTENCY',
        ruleName: 'Grand Total vs. Amount Due',
        severity: 'warning',
        message: msg,
        fieldName: 'amountDue',
        expectedValue: fmtMoney(gt),
        actualValue: fmtMoney(due),
      });
    } else {
      results.push({
        ruleCode: 'AMOUNT_DUE_CONSISTENCY',
        ruleName: 'Grand Total vs. Amount Due',
        severity: 'pass',
        message: `Amount Due (${fmtMoney(due)}) matches Grand Total (${fmtMoney(gt)}).`,
        fieldName: 'amountDue',
        expectedValue: fmtMoney(gt),
        actualValue: fmtMoney(due),
      });
    }
  }

  // 10. Ambiguous fields warning from extraction
  if (data.ambiguousFields && data.ambiguousFields.length > 0) {
    results.push({
      ruleCode: 'AMBIGUOUS_EXTRACTION',
      ruleName: 'Ambiguous Fields Flagged',
      severity: 'warning',
      message: `Extraction flagged ambiguous or low-clarity fields for manual verification: ${data.ambiguousFields.join(', ')}.`,
      fieldName: data.ambiguousFields[0] || null,
      expectedValue: 'Clear source evidence',
      actualValue: data.ambiguousFields.join(', '),
    });
  }

  const criticalCount = results.filter((r) => r.severity === 'critical').length;
  const warningCount = results.filter((r) => r.severity === 'warning').length;
  const passCount = results.filter((r) => r.severity === 'pass').length;

  let status: ValidationStatus = 'passed';
  if (criticalCount > 0) {
    status = 'failed';
  } else if (warningCount > 0) {
    status = 'needs_review';
  }

  return {
    status,
    results,
    missingFields: Array.from(new Set(missingFields)),
    financialInconsistencies,
    criticalCount,
    warningCount,
    passCount,
  };
}
