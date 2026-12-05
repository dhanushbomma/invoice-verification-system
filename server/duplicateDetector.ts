import Decimal from 'decimal.js';
import type { DuplicateAnalysis, DuplicateMatch, DuplicateStatus, ReviewStatus } from './types.ts';

const CORPORATE_SUFFIXES = new Set([
  'ltd',
  'limited',
  'pty',
  'inc',
  'incorporated',
  'llc',
  'llp',
  'plc',
  'corp',
  'corporation',
  'co',
  'company',
  'gmbh',
]);

export function normalizeVendorName(name: string | null | undefined): string | null {
  if (!name) return null;
  const cleaned = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;

  const tokens = cleaned.split(' ').filter((t) => t && !CORPORATE_SUFFIXES.has(t));
  const result = (tokens.length > 0 ? tokens : cleaned.split(' ')).join(' ').trim();
  return result || null;
}

export function normalizeInvoiceNumber(invNum: string | null | undefined): string | null {
  if (!invNum) return null;
  const cleaned = invNum
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
  return cleaned || null;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function computeStringSimilarity(a: string | null, b: string | null): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  const levSim = 1 - levenshteinDistance(a, b) / maxLen;

  const tokensA = new Set(a.split(/\s+/).filter(Boolean));
  const tokensB = new Set(b.split(/\s+/).filter(Boolean));
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = union > 0 ? intersection / union : 0;

  return Math.round(Math.max(levSim, (levSim + jaccard) / 2) * 1000) / 1000;
}

function daysBetweenIso(dateA: string | null, dateB: string | null): number | null {
  if (!dateA || !dateB) return null;
  const msA = Date.parse(dateA);
  const msB = Date.parse(dateB);
  if (Number.isNaN(msA) || Number.isNaN(msB)) return null;
  return Math.abs(Math.round((msA - msB) / (1000 * 60 * 60 * 24)));
}

export interface DuplicateCandidateRecord {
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
}

export function detectDuplicates(
  current: {
    fileHash: string;
    vendorName: string | null;
    invoiceNumber: string | null;
    invoiceDate: string | null;
    grandTotal: number | null;
  },
  existingRecords: DuplicateCandidateRecord[]
): DuplicateAnalysis {
  const normVendor = normalizeVendorName(current.vendorName);
  const normInvNum = normalizeInvoiceNumber(current.invoiceNumber);
  const matches: DuplicateMatch[] = [];

  for (const rec of existingRecords) {
    const recNormVendor = rec.normalizedVendorName ?? normalizeVendorName(rec.vendorName);
    const recNormInv = rec.normalizedInvoiceNumber ?? normalizeInvoiceNumber(rec.invoiceNumber);

    const vendorSim = computeStringSimilarity(normVendor, recNormVendor);
    const invSim = computeStringSimilarity(normInvNum, recNormInv);
    const sameHash = Boolean(current.fileHash && rec.fileHash && current.fileHash === rec.fileHash);

    const sameAmount =
      current.grandTotal !== null &&
      rec.grandTotal !== null &&
      new Decimal(current.grandTotal).minus(new Decimal(rec.grandTotal)).abs().lte(new Decimal('0.01'));

    const dateDiff = daysBetweenIso(current.invoiceDate, rec.invoiceDate);
    const similarDate = dateDiff !== null && dateDiff <= 7;

    // Level 1: Exact file hash match
    if (sameHash) {
      matches.push({
        matchedInvoiceId: rec.id,
        matchedInvoiceNumber: rec.invoiceNumber,
        matchedVendorName: rec.vendorName,
        matchedGrandTotal: rec.grandTotal,
        matchedInvoiceDate: rec.invoiceDate,
        matchedReviewStatus: rec.reviewStatus,
        matchedFileName: rec.fileName,
        level: 'exact_file_hash',
        severity: 'exact',
        reason: `Identical SHA-256 file hash to previously uploaded invoice #${rec.id} (${rec.fileName}).`,
        vendorSimilarity: vendorSim,
        invoiceNumberSimilarity: invSim,
      });
      continue;
    }

    // Level 2: Exact duplicate (normalized vendor + normalized invoice number)
    if (normVendor && recNormVendor && normInvNum && recNormInv && normVendor === recNormVendor && normInvNum === recNormInv) {
      matches.push({
        matchedInvoiceId: rec.id,
        matchedInvoiceNumber: rec.invoiceNumber,
        matchedVendorName: rec.vendorName,
        matchedGrandTotal: rec.grandTotal,
        matchedInvoiceDate: rec.invoiceDate,
        matchedReviewStatus: rec.reviewStatus,
        matchedFileName: rec.fileName,
        level: 'exact_duplicate',
        severity: 'exact',
        reason: `Exact duplicate: normalized vendor ("${normVendor}") and normalized invoice number ("${normInvNum}") match record #${rec.id}.`,
        vendorSimilarity: vendorSim,
        invoiceNumberSimilarity: invSim,
      });
      continue;
    }

    // Level 3: Exact normalized invoice number with similar or differing vendor
    if (normInvNum && recNormInv && normInvNum === recNormInv) {
      matches.push({
        matchedInvoiceId: rec.id,
        matchedInvoiceNumber: rec.invoiceNumber,
        matchedVendorName: rec.vendorName,
        matchedGrandTotal: rec.grandTotal,
        matchedInvoiceDate: rec.invoiceDate,
        matchedReviewStatus: rec.reviewStatus,
        matchedFileName: rec.fileName,
        level: 'duplicate_invoice_number',
        severity: vendorSim >= 0.65 ? 'exact' : 'potential',
        reason:
          vendorSim >= 0.65
            ? `Same invoice number ("${current.invoiceNumber}") and highly similar vendor (${Math.round(vendorSim * 100)}% match) to record #${rec.id}.`
            : `Invoice number "${current.invoiceNumber}" already exists on record #${rec.id} (${rec.vendorName || 'Unknown vendor'}). Verify whether supplier reused an invoice ID.`,
        vendorSimilarity: vendorSim,
        invoiceNumberSimilarity: invSim,
      });
      continue;
    }

    // Level 4: Potential duplicate (similar vendor + matching amount + similar date OR similar invoice number)
    const similarVendor = vendorSim >= 0.65;
    const similarInvNum =
      normInvNum &&
      recNormInv &&
      (invSim >= 0.8 || levenshteinDistance(normInvNum, recNormInv) <= 2);

    if (similarVendor && (similarInvNum || (sameAmount && similarDate) || sameAmount)) {
      const reasons: string[] = [`Similar vendor (${Math.round(vendorSim * 100)}%)`];
      if (similarInvNum) reasons.push(`similar invoice # (${Math.round(invSim * 100)}%)`);
      if (sameAmount) reasons.push(`matching total ($${current.grandTotal?.toFixed(2)})`);
      if (similarDate && dateDiff !== null) reasons.push(`invoice date within ${dateDiff} day(s)`);

      matches.push({
        matchedInvoiceId: rec.id,
        matchedInvoiceNumber: rec.invoiceNumber,
        matchedVendorName: rec.vendorName,
        matchedGrandTotal: rec.grandTotal,
        matchedInvoiceDate: rec.invoiceDate,
        matchedReviewStatus: rec.reviewStatus,
        matchedFileName: rec.fileName,
        level: 'potential_duplicate',
        severity: 'potential',
        reason: `Potential duplicate with record #${rec.id}: ${reasons.join(', ')}.`,
        vendorSimilarity: vendorSim,
        invoiceNumberSimilarity: invSim,
      });
      continue;
    }

    // Level 5: Same amount ONLY from a clearly different vendor -> informational note, NOT flagged as duplicate!
    if (sameAmount && vendorSim < 0.5) {
      matches.push({
        matchedInvoiceId: rec.id,
        matchedInvoiceNumber: rec.invoiceNumber,
        matchedVendorName: rec.vendorName,
        matchedGrandTotal: rec.grandTotal,
        matchedInvoiceDate: rec.invoiceDate,
        matchedReviewStatus: rec.reviewStatus,
        matchedFileName: rec.fileName,
        level: 'amount_collision_info',
        severity: 'info',
        reason: `Same amount ($${current.grandTotal?.toFixed(2)}) as record #${rec.id} (${rec.vendorName || 'different vendor'}), but vendor identity and invoice number differ — not flagged as a duplicate.`,
        vendorSimilarity: vendorSim,
        invoiceNumberSimilarity: invSim,
      });
    }
  }

  // Sort matches by severity (exact -> potential -> info)
  const rank = { exact: 0, potential: 1, info: 2 };
  matches.sort((a, b) => rank[a.severity] - rank[b.severity]);

  const hasExact = matches.some((m) => m.severity === 'exact');
  const hasPotential = matches.some((m) => m.severity === 'potential');

  let status: DuplicateStatus = 'none';
  if (hasExact) status = 'exact';
  else if (hasPotential) status = 'potential';

  let summary = 'No duplicate or potentially duplicate invoices detected in SQLite records.';
  if (status === 'exact') {
    summary = `Exact duplicate risk detected (${matches.filter((m) => m.severity === 'exact').length} matching record(s)). Human verification required before any payment action.`;
  } else if (status === 'potential') {
    summary = `Potential duplicate risk detected (${matches.filter((m) => m.severity === 'potential').length} similar record(s)). Review prior invoice comparison carefully.`;
  } else if (matches.some((m) => m.severity === 'info')) {
    summary = 'Amount matches an unrelated vendor invoice; no duplicate risk flagged.';
  }

  return {
    status,
    matches,
    summary,
  };
}
