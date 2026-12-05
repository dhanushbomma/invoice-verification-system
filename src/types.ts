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

export interface ExtractedLineItem {
  description: string | null;
  quantity: number | null;
  unitPrice: number | null;
  taxRate: number | null;
  lineTotal: number | null;
  isInferred?: boolean;
  sourceEvidence?: string | null;
}

export interface ExtractedInvoiceData {
  vendorName: string | null;
  vendorAddress: string | null;
  vendorEmail: string | null;
  vendorTaxId: string | null;
  invoiceNumber: string | null;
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
  lineItems: ExtractedLineItem[];
  fieldOrigins: Record<string, FieldOrigin>;
  ambiguousFields: string[];
  sourceEvidence: Record<string, string>;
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

export interface DuplicateMatch {
  matchedInvoiceId: number;
  matchedInvoiceNumber: string | null;
  matchedVendorName: string | null;
  matchedGrandTotal: number | null;
  matchedInvoiceDate: string | null;
  matchedReviewStatus: ReviewStatus;
  matchedFileName: string;
  level: string;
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
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  poNumber: string | null;
  currency: string | null;
  grandTotal: number | null;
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

export interface SampleInvoiceDescriptor {
  fileName: string;
  title: string;
  scenario: string;
  expectedOutcome: string;
  mimeType: 'application/pdf' | 'image/png';
}

export interface AppSettings {
  extractionProvider: 'gemini_with_fallback' | 'rule_based_only';
  roundingTolerance: number;
  maxFileSizeMb: number;
  defaultReviewerId: string;
  geminiKeyConfigured: boolean;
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
