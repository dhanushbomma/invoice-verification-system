import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  FileSpreadsheet,
  History,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../api';
import {
  REVIEW_STATUSES,
  type ExtractedInvoiceData,
  type ExtractedLineItem,
  type InvoiceListItem,
  type InvoiceRecord,
  type ReviewStatus,
} from '../types';
import {
  DuplicateStatusIndicator,
  ReviewStatusIndicator,
  ValidationStatusIndicator,
  formatMoney,
  formatShortDate,
} from './StatusBadge';

interface ReviewViewProps {
  selectedInvoiceId: number | null;
  onSelectInvoice: (id: number) => void;
  onOpenReport: (id: number) => void;
  onNavigateUpload: () => void;
  defaultReviewerId: string;
}

function toNullableNumber(val: string): number | null {
  const t = val.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function ReviewView({
  selectedInvoiceId,
  onSelectInvoice,
  onOpenReport,
  onNavigateUpload,
  defaultReviewerId,
}: ReviewViewProps) {
  const [queue, setQueue] = useState<InvoiceListItem[]>([]);
  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);
  const [form, setForm] = useState<ExtractedInvoiceData | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('Pending Review');
  const [reviewerId, setReviewerId] = useState(defaultReviewerId || 'clerk-ap-01');
  const [notes, setNotes] = useState('');
  const [leftTab, setLeftTab] = useState<'document' | 'evidence'>('document');
  const [imageZoom, setImageZoom] = useState(1);
  const [showPassingRules, setShowPassingRules] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const loadQueueAndInvoice = async (targetId: number | null) => {
    try {
      setLoading(true);
      const listRes = await api.listInvoices({ sortBy: 'created_at', sortDir: 'desc' });
      setQueue(listRes.invoices);

      const idToLoad = targetId ?? listRes.invoices[0]?.id ?? null;
      if (!idToLoad) {
        setInvoice(null);
        setForm(null);
        return;
      }

      if (idToLoad !== selectedInvoiceId) {
        onSelectInvoice(idToLoad);
      }

      const detail = await api.getInvoice(idToLoad);
      setInvoice(detail.invoice);
      setForm(structuredClone(detail.invoice.correctedData));
      setReviewStatus(detail.invoice.reviewStatus);
      setReviewerId(detail.invoice.reviewerId || defaultReviewerId || 'clerk-ap-01');
      setNotes(detail.invoice.reviewNotes || '');
      setSaveFeedback(null);
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to load invoice record.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQueueAndInvoice(selectedInvoiceId);
  }, [selectedInvoiceId]);

  const updateScalarField = (
    key: keyof ExtractedInvoiceData,
    value: string | number | null
  ) => {
    if (!form) return;
    setForm({
      ...form,
      [key]: value,
    });
  };

  const updateLineItem = (
    idx: number,
    key: keyof ExtractedLineItem,
    value: string | number | null
  ) => {
    if (!form) return;
    const nextLines = form.lineItems.map((item, i) =>
      i === idx ? { ...item, [key]: value } : item
    );
    setForm({ ...form, lineItems: nextLines });
  };

  const addLineItem = () => {
    if (!form) return;
    setForm({
      ...form,
      lineItems: [
        ...form.lineItems,
        {
          description: '',
          quantity: 1,
          unitPrice: 0,
          taxRate: null,
          lineTotal: 0,
          isInferred: false,
          sourceEvidence: 'Added manually by clerk',
        },
      ],
    });
  };

  const removeLineItem = (idx: number) => {
    if (!form) return;
    setForm({
      ...form,
      lineItems: form.lineItems.filter((_, i) => i !== idx),
    });
  };

  const handleSave = async (overrideStatus?: ReviewStatus) => {
    if (!invoice || !form) return;
    try {
      setSaving(true);
      setSaveFeedback(null);
      const targetStatus = overrideStatus ?? reviewStatus;
      const res = await api.saveReview(invoice.id, {
        correctedData: form,
        reviewStatus: targetStatus,
        reviewerId: reviewerId.trim() || defaultReviewerId || 'clerk-ap-01',
        notes: notes.trim() || null,
      });
      setInvoice(res.invoice);
      setForm(structuredClone(res.invoice.correctedData));
      setReviewStatus(res.invoice.reviewStatus);
      setSaveFeedback({
        type: 'success',
        msg: `Saved corrections, re-ran deterministic validation & duplicate checks, and recorded status "${res.invoice.reviewStatus}".`,
      });
      const listRes = await api.listInvoices({ sortBy: 'created_at', sortDir: 'desc' });
      setQueue(listRes.invoices);
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to save review.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !invoice) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
        Loading review workspace...
      </div>
    );
  }

  if (!invoice || !form) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <Eye className="w-9 h-9 text-slate-400 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-900">No invoices in review queue</h2>
        <p className="text-sm text-slate-600 mt-1 mb-5">
          Upload an invoice or process a sample invoice first to review extracted fields and validation results.
        </p>
        <button
          onClick={onNavigateUpload}
          className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors"
        >
          Go to Upload Invoice
        </button>
      </div>
    );
  }

  const flaggedFieldNames = new Set(
    invoice.validationResults
      .filter((r) => r.severity !== 'pass' && r.fieldName)
      .map((r) => r.fieldName as string)
  );

  const renderOriginLabel = (field: string) => {
    const origin = form.fieldOrigins?.[field];
    if (origin === 'corrected') return <span className="text-[11px] text-blue-700">Edited</span>;
    if (origin === 'inferred') return <span className="text-[11px] text-amber-700">Inferred</span>;
    if (origin === 'missing' || form[field as keyof ExtractedInvoiceData] === null) {
      return <span className="text-[11px] text-red-700">Missing</span>;
    }
    return <span className="text-[11px] text-slate-400">Extracted</span>;
  };

  const criticalAndWarningRules = invoice.validationResults.filter((r) => r.severity !== 'pass');
  const passingRules = invoice.validationResults.filter((r) => r.severity === 'pass');

  return (
    <div className="space-y-4">
      {/* Top Queue Selector & Status Summary Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="invoice-selector" className="text-xs font-medium text-slate-600">
            Active Invoice:
          </label>
          <select
            id="invoice-selector"
            value={invoice.id}
            onChange={(e) => onSelectInvoice(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-900 max-w-xs"
          >
            {queue.map((item) => (
              <option key={item.id} value={item.id}>
                #{item.id} · {item.invoiceNumber || 'No Inv #'} · {item.vendorName || item.fileName}
              </option>
            ))}
          </select>

          <ValidationStatusIndicator status={invoice.validationStatus} />
          <span className="text-slate-300">·</span>
          <DuplicateStatusIndicator status={invoice.duplicateStatus} />
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <ReviewStatusIndicator status={invoice.reviewStatus} />
          <button
            onClick={() => onOpenReport(invoice.id)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Verification Report</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Review Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT COLUMN: Original Invoice Preview + Raw Extracted Text & Evidence */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
              <button
                onClick={() => setLeftTab('document')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  leftTab === 'document'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Original Document
              </button>
              <button
                onClick={() => setLeftTab('evidence')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  leftTab === 'evidence'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Raw Text &amp; Evidence
              </button>
            </div>

            {leftTab === 'document' && invoice.fileMime !== 'application/pdf' && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setImageZoom((z) => Math.max(0.5, z - 0.2))}
                  title="Zoom out"
                  className="p-1 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-200/60"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono text-slate-600 w-10 text-center">
                  {Math.round(imageZoom * 100)}%
                </span>
                <button
                  onClick={() => setImageZoom((z) => Math.min(2.2, z + 0.2))}
                  title="Zoom in"
                  className="p-1 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-200/60"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {leftTab === 'document' ? (
            <div className="flex-1 min-h-[680px] bg-slate-100 p-3 overflow-auto flex items-start justify-center">
              {invoice.fileMime === 'application/pdf' ? (
                <iframe
                  src={`/api/invoices/${invoice.id}/file`}
                  title={`Original PDF ${invoice.fileName}`}
                  className="w-full h-[760px] bg-white border border-slate-200 rounded"
                />
              ) : (
                <img
                  src={`/api/invoices/${invoice.id}/file`}
                  alt={`Original scan ${invoice.fileName}`}
                  style={{ transform: `scale(${imageZoom})`, transformOrigin: 'top center' }}
                  className="max-w-full bg-white border border-slate-200 rounded transition-transform"
                />
              )}
            </div>
          ) : (
            <div className="p-4 space-y-4 overflow-y-auto max-h-[780px]">
              <div className="text-xs text-slate-600 space-y-1 bg-slate-50 border border-slate-200 rounded p-3">
                <div>
                  <span className="font-medium text-slate-800">File:</span> {invoice.fileName} (
                  {(invoice.fileSize / 1024).toFixed(1)} KB)
                </div>
                <div className="font-mono text-[11px] break-all">
                  <span className="font-sans font-medium text-slate-800">SHA-256:</span>{' '}
                  {invoice.fileHash}
                </div>
                <div>
                  <span className="font-medium text-slate-800">Extraction Provider:</span>{' '}
                  {invoice.extractionProvider} · Method: {invoice.extractionMethod}
                </div>
                <div>
                  <span className="font-medium text-slate-800">Verified OCR Confidence:</span>{' '}
                  {invoice.ocrConfidence !== null
                    ? `${invoice.ocrConfidence}% (Tesseract OCR)`
                    : 'Not applicable (PDF text / AI vision — AI output is not treated as OCR confidence)'}
                </div>
              </div>

              {Object.keys(form.sourceEvidence || {}).length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 mb-2">Source Evidence Snippets</h4>
                  <div className="border border-slate-200 rounded divide-y divide-slate-100 text-xs">
                    {Object.entries(form.sourceEvidence).map(([field, snippet]) => (
                      <div key={field} className="p-2 flex flex-col gap-0.5">
                        <span className="font-medium text-slate-700">{field}</span>
                        <span className="font-mono text-[11px] text-slate-600 break-words">
                          {snippet}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-slate-800 mb-2">
                  Preserved Raw Extracted Text
                </h4>
                <pre className="p-3 bg-slate-900 text-slate-100 rounded text-[11px] font-mono whitespace-pre-wrap break-words max-h-[380px] overflow-y-auto">
                  {invoice.rawExtractedText || '(No raw text extracted)'}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Duplicate Warnings, Validation Findings, Editable Fields, Line Items, Decision */}
        <div className="lg:col-span-7 space-y-5">
          {/* Duplicate Detection Panel */}
          {invoice.duplicateAnalysis.matches.length > 0 && (
            <div
              className={`border rounded-lg p-4 space-y-3 ${
                invoice.duplicateStatus === 'exact'
                  ? 'bg-red-50 border-red-200'
                  : invoice.duplicateStatus === 'potential'
                    ? 'bg-amber-50 border-amber-200'
                    : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Copy
                    className={`w-4 h-4 shrink-0 ${
                      invoice.duplicateStatus === 'exact'
                        ? 'text-red-700'
                        : invoice.duplicateStatus === 'potential'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                    }`}
                  />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Duplicate Detection Analysis
                  </h3>
                </div>
              </div>
              <p className="text-xs text-slate-700">{invoice.duplicateAnalysis.summary}</p>

              <div className="space-y-2">
                {invoice.duplicateAnalysis.matches.map((m) => (
                  <div
                    key={`${m.matchedInvoiceId}-${m.level}`}
                    className="bg-white border border-slate-200 rounded p-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="font-medium text-slate-900">{m.reason}</div>
                      <div className="text-slate-600 font-mono">
                        Prior Record #{m.matchedInvoiceId} · {m.matchedInvoiceNumber || 'No Inv #'} ·{' '}
                        {m.matchedVendorName || 'Unknown'} ·{' '}
                        {formatMoney(m.matchedGrandTotal, invoice.currency)} ·{' '}
                        {formatShortDate(m.matchedInvoiceDate)} · Status: {m.matchedReviewStatus}
                      </div>
                    </div>
                    <button
                      onClick={() => onSelectInvoice(m.matchedInvoiceId)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                    >
                      Compare #{m.matchedInvoiceId}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Deterministic Validation Results */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Deterministic Validation Results
              </h3>
              <ValidationStatusIndicator status={invoice.validationStatus} />
            </div>

            {criticalAndWarningRules.length === 0 ? (
              <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  All {passingRules.length} deterministic checks passed (completeness, dates,
                  line-item arithmetic, subtotal, grand total).
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                {criticalAndWarningRules.map((rule, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded border text-xs flex items-start gap-2.5 ${
                      rule.severity === 'critical'
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {rule.severity === 'critical' ? (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-semibold">{rule.ruleName}</div>
                      <div>{rule.message}</div>
                      {(rule.expectedValue || rule.actualValue) && (
                        <div className="font-mono text-[11px] opacity-90">
                          Expected: {rule.expectedValue ?? '—'} · Actual: {rule.actualValue ?? '—'}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {passingRules.length > 0 && (
              <div>
                <button
                  onClick={() => setShowPassingRules((v) => !v)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  {showPassingRules
                    ? `Hide ${passingRules.length} passing checks`
                    : `Show ${passingRules.length} passing checks`}
                </button>
                {showPassingRules && (
                  <div className="mt-2 space-y-1.5">
                    {passingRules.map((r, i) => (
                      <div
                        key={i}
                        className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-3 py-2 flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          <strong>{r.ruleName}:</strong> {r.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Editable Extracted Fields */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Extracted &amp; Editable Invoice Fields
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Original AI/OCR extraction is preserved separately in the audit record
                </p>
              </div>
              <button
                onClick={() => void handleSave()}
                disabled={saving}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Validating...' : 'Save & Re-Validate'}</span>
              </button>
            </div>

            {/* Vendor Information */}
            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-3">Vendor Information</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {[
                  { key: 'vendorName', label: 'Vendor Name', type: 'text' },
                  { key: 'vendorTaxId', label: 'Vendor Tax ID / ABN', type: 'text' },
                  { key: 'vendorEmail', label: 'Vendor Email', type: 'email' },
                  { key: 'vendorAddress', label: 'Vendor Address', type: 'text' },
                ].map((f) => (
                  <div key={f.key}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-700">{f.label}</label>
                      {renderOriginLabel(f.key)}
                    </div>
                    <input
                      type={f.type}
                      value={(form[f.key as keyof ExtractedInvoiceData] as string | null) ?? ''}
                      onChange={(e) =>
                        updateScalarField(
                          f.key as keyof ExtractedInvoiceData,
                          e.target.value || null
                        )
                      }
                      placeholder="null (missing)"
                      className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                        flaggedFieldNames.has(f.key) || flaggedFieldNames.has(f.label)
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-slate-300 bg-white'
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Invoice Metadata */}
            <div className="pt-2 border-t border-slate-100">
              <h4 className="text-xs font-semibold text-slate-700 mb-3">Invoice Metadata</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {[
                  { key: 'invoiceNumber', label: 'Invoice Number', mono: true },
                  { key: 'invoiceDate', label: 'Invoice Date (YYYY-MM-DD)', mono: true },
                  { key: 'dueDate', label: 'Due Date (YYYY-MM-DD)', mono: true },
                  { key: 'poNumber', label: 'Purchase Order #', mono: true },
                  { key: 'currency', label: 'Currency (ISO)', mono: true },
                ].map((f) => (
                  <div key={f.key}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-700">{f.label}</label>
                      {renderOriginLabel(f.key)}
                    </div>
                    <input
                      type="text"
                      value={(form[f.key as keyof ExtractedInvoiceData] as string | null) ?? ''}
                      onChange={(e) =>
                        updateScalarField(
                          f.key as keyof ExtractedInvoiceData,
                          e.target.value || null
                        )
                      }
                      placeholder="null"
                      className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                        f.mono ? 'font-mono' : ''
                      } ${
                        flaggedFieldNames.has(f.key) || flaggedFieldNames.has(f.label)
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-slate-300 bg-white'
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Financial Totals */}
            <div className="pt-2 border-t border-slate-100">
              <h4 className="text-xs font-semibold text-slate-700 mb-3">Financial Totals</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {[
                  { key: 'subtotal', label: 'Subtotal' },
                  { key: 'taxAmount', label: 'Tax Amount' },
                  { key: 'discount', label: 'Discount' },
                  { key: 'shippingCharges', label: 'Shipping Charges' },
                  { key: 'grandTotal', label: 'Grand Total' },
                  { key: 'amountDue', label: 'Amount Due' },
                ].map((f) => (
                  <div key={f.key}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-700">{f.label}</label>
                      {renderOriginLabel(f.key)}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      value={
                        form[f.key as keyof ExtractedInvoiceData] !== null &&
                        form[f.key as keyof ExtractedInvoiceData] !== undefined
                          ? String(form[f.key as keyof ExtractedInvoiceData])
                          : ''
                      }
                      onChange={(e) =>
                        updateScalarField(
                          f.key as keyof ExtractedInvoiceData,
                          toNullableNumber(e.target.value)
                        )
                      }
                      placeholder="null"
                      className={`w-full px-3 py-1.5 text-sm font-mono tabular-nums border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                        flaggedFieldNames.has(f.key) || flaggedFieldNames.has(f.label)
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-slate-300 bg-white'
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Editable Line Items */}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-semibold text-slate-700">
                  Line Items ({form.lineItems.length})
                </h4>
                <button
                  onClick={addLineItem}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Line</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-2 px-2.5">Description</th>
                      <th className="py-2 px-2 w-20 text-right">Qty</th>
                      <th className="py-2 px-2 w-24 text-right">Unit Price</th>
                      <th className="py-2 px-2 w-20 text-right">Tax %</th>
                      <th className="py-2 px-2 w-24 text-right">Line Total</th>
                      <th className="py-2 px-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {form.lineItems.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-4 text-center text-slate-500">
                          No line items extracted. Click &quot;Add Line&quot; to enter itemized rows.
                        </td>
                      </tr>
                    ) : (
                      form.lineItems.map((item, idx) => {
                        const expected =
                          item.quantity !== null && item.unitPrice !== null
                            ? Math.round(item.quantity * item.unitPrice * 100) / 100
                            : null;
                        const mismatch =
                          expected !== null &&
                          item.lineTotal !== null &&
                          Math.abs(expected - item.lineTotal) > 0.02;

                        return (
                          <tr key={idx} className={mismatch ? 'bg-red-50/50' : ''}>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={item.description ?? ''}
                                onChange={(e) =>
                                  updateLineItem(idx, 'description', e.target.value || null)
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="any"
                                value={item.quantity ?? ''}
                                onChange={(e) =>
                                  updateLineItem(idx, 'quantity', toNullableNumber(e.target.value))
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-mono text-right"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                value={item.unitPrice ?? ''}
                                onChange={(e) =>
                                  updateLineItem(idx, 'unitPrice', toNullableNumber(e.target.value))
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-mono text-right"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.1"
                                value={item.taxRate ?? ''}
                                onChange={(e) =>
                                  updateLineItem(idx, 'taxRate', toNullableNumber(e.target.value))
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-mono text-right"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                value={item.lineTotal ?? ''}
                                onChange={(e) =>
                                  updateLineItem(idx, 'lineTotal', toNullableNumber(e.target.value))
                                }
                                title={
                                  mismatch
                                    ? `Qty × Unit Price = ${expected?.toFixed(2)}`
                                    : undefined
                                }
                                className={`w-full px-2 py-1 border rounded text-xs font-mono text-right ${
                                  mismatch ? 'border-red-400 text-red-800 bg-white' : 'border-slate-200'
                                }`}
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <button
                                onClick={() => removeLineItem(idx)}
                                title="Remove line item"
                                className="p-1 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Human Review Decision Panel */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Record Human Review Decision</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verification confirms clerk review only and never authorizes or initiates payment.
                </p>
              </div>
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
            </div>

            {saveFeedback && (
              <div
                className={`p-3 rounded text-xs border ${
                  saveFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {saveFeedback.msg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Review Status
                </label>
                <select
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value as ReviewStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {REVIEW_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reviewer Identifier
                </label>
                <input
                  type="text"
                  value={reviewerId}
                  onChange={(e) => setReviewerId(e.target.value)}
                  placeholder="clerk-ap-01"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Clerk Review Notes / Audit Justification
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Explain any manual corrections, duplicate verification outcome, or reason for rejection..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                onClick={() => void handleSave('Rejected by Reviewer')}
                disabled={saving}
                className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                Reject Invoice
              </button>
              <button
                onClick={() => void handleSave('Verified for Review')}
                disabled={saving}
                className="px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                Mark Verified for Review
              </button>
              <button
                onClick={() => void handleSave()}
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {saving ? 'Recording...' : 'Save Review Decision'}
              </button>
            </div>
          </div>

          {/* Audit Trail (Review History) */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              <h3 className="text-sm font-semibold text-slate-900">
                Review Audit Trail ({invoice.reviewHistory.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {invoice.reviewHistory.map((h) => (
                <div key={h.id} className="py-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">
                      {h.previousStatus ? `${h.previousStatus} → ${h.newStatus}` : h.newStatus}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {h.reviewerId} · {h.createdAt.replace('T', ' ').slice(0, 19)} UTC
                    </span>
                  </div>
                  {h.notes && <p className="text-slate-600">{h.notes}</p>}
                  {h.changesJson && (
                    <pre className="p-2 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono text-slate-700 overflow-x-auto">
                      {h.changesJson}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
