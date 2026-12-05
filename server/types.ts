import { z } from 'zod';

export type FieldOrigin = 'extracted' | 'inferred' | 'missing' | 'corrected';

export type ValidationSeverity = 'pass' | 'warning' | 'critical';

export type ValidationStatus = 'passed' | 'needs_review' | 'failed';

export type DuplicateStatus = 'none' | 'potential' | 'exact';

export type ReviewStatus =
  | 'Pending Review'
  | 'Needs Correction'
  | 'Potential Duplicate'
  | 'Verified for Review'
  | 'Rejected by Reviewer';

export const REVIEW_STATUSES: ReviewStatus[] = [
  'Pending Review',
  'Needs Correction',
  'Potential Duplicate',
  'Verified for Review',
  'Rejected by Reviewer',
];

export type ExtractionProvider = 'gemini_with_fallback' | 'rule_based_only';

export const LineItemSchema = z.object({
  description: z.string().nullable(),
  quantity: z.number().nullable(),
  unitPrice: z.number().nullable(),
  taxRate: z.number().nullable(),
  lineTotal: z.number().nullable(),
  isInferred: z.boolean().optional().default(false),
  sourceEvidence: z.string().nullable().optional().default(null),
});

export type ExtractedLineItem = z.infer<typeof LineItemSchema>;

export const ExtractedInvoiceSchema = z.object({
  vendorName: z.string().nullable(),
  vendorAddress: z.string().nullable(),
  vendorEmail: z.string().nullable(),
  vendorTaxId: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  invoiceDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  poNumber: z.string().nullable(),
  currency: z.string().nullable(),
  subtotal: z.number().nullable(),
  taxAmount: z.number().nullable(),
  discount: z.number().nullable(),
  shippingCharges: z.number().nullable(),
  grandTotal: z.number().nullable(),
  amountDue: z.number().nullable(),
  lineItems: z.array(LineItemSchema).default([]),
  fieldOrigins: z.record(z.string(), z.enum(['extracted', 'inferred', 'missing', 'corrected'])).optional().default({}),
  ambiguousFields: z.array(z.string()).optional().default([]),
  sourceEvidence: z.record(z.string(), z.string()).optional().default({}),
});

export type ExtractedInvoiceData = z.infer<typeof ExtractedInvoiceSchema>;

export interface DocumentExtractionOutput {
  rawText: string;
  pageCount: number;
  method: 'pdf_text' | 'tesseract_ocr' | 'multimodal_vision';
  ocrAverageConfidence: number | null; // Real Tesseract confidence (0-100) only when OCR runs; null otherwise
  warnings: string[];
}

export interface AIExtractionMeta {
  providerUsed: 'gemini-4-hydrogen' | 'rule-based-fallback';
  fallbackTriggered: boolean;
  fallbackReason: string | null;
  confidenceNote: string;
  externalAiUsed: boolean;
}

export interface ValidationRuleResult {
  ruleCode: string;
  ruleName: string;
  severity: ValidationSeverity;
  message: string;
  fieldName: string | null;
  expectedValue: string | null;
  actualValue: string | null;
}

export interface ValidationSummary {
  status: ValidationStatus;
  results: ValidationRuleResult[];
  missingFields: string[];
  financialInconsistencies: string[];
  criticalCount: number;
  warningCount: number;
  passCount: number;
}

export type DuplicateMatchLevel =
  | 'exact_file_hash'
  | 'exact_duplicate'
  | 'duplicate_invoice_number'
  | 'potential_duplicate'
  | 'amount_collision_info';

export interface DuplicateMatch {
  matchedInvoiceId: number;
  matchedInvoiceNumber: string | null;
  matchedVendorName: string | null;
  matchedGrandTotal: number | null;
  matchedInvoiceDate: string | null;
  matchedReviewStatus: ReviewStatus;
  matchedFileName: string;
  level: DuplicateMatchLevel;
  severity: 'exact' | 'potential' | 'info';
  reason: string;
  vendorSimilarity: number;
  invoiceNumberSimilarity: number;
}

export interface DuplicateAnalysis {
  status: DuplicateStatus;
  matches: DuplicateMatch[];
  summary: string;
}

export interface ReviewHistoryEntry {
  id: number;
  invoiceId: number;
  previousStatus: ReviewStatus | null;
  newStatus: ReviewStatus;
  reviewerId: string;
  notes: string | null;
  changesJson: string | null;
  createdAt: string;
}

export interface InvoiceRecord {
  id: number;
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
  correctedData: ExtractedInvoiceData;
  vendorName: string | null;
  normalizedVendorName: string | null;
  vendorAddress: string | null;
  vendorEmail: string | null;
  vendorTaxId: string | null;
  invoiceNumber: string | null;
  normalizedInvoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  poNumber: string | null;
  currency: string | null;
  subtotal: number | null;
  taxAmount: number | null;
  discount: number | null;
  shippingCharges: number | null;
  grandTotal: number | null;
  amountDue: number | null;
  validationStatus: ValidationStatus;
  duplicateStatus: DuplicateStatus;
  reviewStatus: ReviewStatus;
  reviewerId: string | null;
  reviewNotes: string | null;
  reviewTimestamp: string | null;
  createdAt: string;
  updatedAt: string;
  lineItems: ExtractedLineItem[];
  validationResults: ValidationRuleResult[];
  duplicateAnalysis: DuplicateAnalysis;
  reviewHistory: ReviewHistoryEntry[];
}

export interface InvoiceListItem {
  id: number;
  fileName: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  currency: string | null;
  grandTotal: number | null;
  validationStatus: ValidationStatus;
  duplicateStatus: DuplicateStatus;
  reviewStatus: ReviewStatus;
  extractionProvider: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  extractionProvider: ExtractionProvider;
  roundingTolerance: number;
  maxFileSizeMb: number;
  defaultReviewerId: string;
  geminiKeyConfigured: boolean;
}

export interface DashboardSummary {
  totalInvoices: number;
  passedValidationCount: number;
  manualReviewCount: number;
  potentialDuplicateCount: number;
  financialFailureCount: number;
  verifiedForReviewCount: number;
  rejectedCount: number;
  totalFlaggedAmount: number;
  statusBreakdown: Array<{ label: string; count: number; color: string }>;
  reviewBreakdown: Array<{ status: ReviewStatus; count: number }>;
  recentInvoices: InvoiceListItem[];
}

export interface VerificationReport {
  generatedAt: string;
  invoiceId: number;
  fileName: string;
  fileHash: string;
  extractionProvider: string;
  extractionMethod: string;
  ocrConfidence: number | null;
  humanVerificationNotice: string;
  extractedInformation: ExtractedInvoiceData;
  correctedInformation: ExtractedInvoiceData;
  validationStatus: ValidationStatus;
  validationResults: ValidationRuleResult[];
  missingInformation: string[];
  financialInconsistencies: string[];
  duplicateDetection: DuplicateAnalysis;
  humanReview: {
    reviewStatus: ReviewStatus;
    reviewerId: string | null;
    reviewTimestamp: string | null;
    reviewNotes: string | null;
    history: ReviewHistoryEntry[];
  };
}
