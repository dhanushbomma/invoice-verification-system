import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Play,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import type { InvoiceRecord, SampleInvoiceDescriptor } from '../types';
import {
  DuplicateStatusIndicator,
  ReviewStatusIndicator,
  ValidationStatusIndicator,
  formatMoney,
} from './StatusBadge';

interface UploadViewProps {
  onOpenReview: (invoiceId: number) => void;
}

type ProcessingStep = 'idle' | 'uploading' | 'extracting' | 'validating' | 'complete' | 'error';

export function UploadView({ onOpenReview }: UploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [step, setStep] = useState<ProcessingStep>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [samples, setSamples] = useState<SampleInvoiceDescriptor[]>([]);
  const [runningSampleName, setRunningSampleName] = useState<string | null>(null);
  const [result, setResult] = useState<{
    invoice: InvoiceRecord;
    warnings: string[];
    confidenceNote: string;
    fallbackTriggered: boolean;
    fallbackReason: string | null;
  } | null>(null);

  useEffect(() => {
    api
      .getSamples()
      .then((res) => setSamples(res.samples))
      .catch(() => {});
  }, []);

  const validateClientFile = (file: File): string | null => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
      return `Unsupported file type ".${ext}". Please upload a PDF, JPG, JPEG, or PNG invoice.`;
    }
    if (file.size === 0) {
      return 'Selected file is empty (0 bytes).';
    }
    if (file.size > 15 * 1024 * 1024) {
      return 'File exceeds maximum upload limit.';
    }
    return null;
  };

  const handleFileUpload = async (file: File) => {
    const clientErr = validateClientFile(file);
    if (clientErr) {
      setStep('error');
      setErrorMsg(clientErr);
      setResult(null);
      return;
    }

    try {
      setErrorMsg(null);
      setResult(null);
      setStep('uploading');
      const timer1 = setTimeout(() => setStep((s) => (s === 'uploading' ? 'extracting' : s)), 350);
      const timer2 = setTimeout(() => setStep((s) => (s === 'extracting' ? 'validating' : s)), 950);

      const res = await api.uploadInvoice(file);
      clearTimeout(timer1);
      clearTimeout(timer2);

      setStep('complete');
      setResult({
        invoice: res.invoice,
        warnings: res.documentOutput.warnings,
        confidenceNote: res.aiMeta.confidenceNote,
        fallbackTriggered: res.aiMeta.fallbackTriggered,
        fallbackReason: res.aiMeta.fallbackReason,
      });
    } catch (err) {
      setStep('error');
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process uploaded invoice.');
    }
  };

  const handleProcessSample = async (sample: SampleInvoiceDescriptor) => {
    try {
      setRunningSampleName(sample.fileName);
      setErrorMsg(null);
      setStep('extracting');
      const res = await api.processSample(sample.fileName);
      setStep('complete');
      setResult({
        invoice: res.invoice,
        warnings: res.documentOutput.warnings,
        confidenceNote: res.aiMeta.confidenceNote,
        fallbackTriggered: res.aiMeta.fallbackTriggered,
        fallbackReason: res.aiMeta.fallbackReason,
      });
    } catch (err) {
      setStep('error');
      setErrorMsg(err instanceof Error ? err.message : 'Failed to run sample invoice.');
    } finally {
      setRunningSampleName(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload Dropzone & Status */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Upload Supplier Invoice</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Accepted formats: PDF, JPG, JPEG, PNG · Maximum 10 MB · Magic-byte &amp; SHA-256 verified
            </p>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleFileUpload(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`border-2 border-dashed rounded-lg p-10 text-center cursor-pointer transition-colors ${
            dragActive
              ? 'border-blue-600 bg-blue-50/40'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) void handleFileUpload(picked);
              e.target.value = '';
            }}
          />
          <Upload className="w-8 h-8 text-slate-500 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-900">
            Drag and drop a supplier invoice here, or click to browse
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Digital PDFs use structured text extraction; scanned images run through preprocessing and Tesseract OCR
          </p>
        </div>

        {/* Processing Status Bar */}
        {step !== 'idle' && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            {step === 'error' ? (
              <div className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md p-3.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <div>
                  <div className="font-medium">Document processing halted</div>
                  <div className="text-xs text-red-600 mt-0.5">{errorMsg}</div>
                </div>
              </div>
            ) : step === 'complete' && result ? (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <div className="flex items-start gap-2.5 text-sm text-slate-800">
                  <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-medium">Ingestion completed for {result.invoice.fileName}</span>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Provider: {result.invoice.extractionProvider} · Method: {result.invoice.extractionMethod}
                      {result.invoice.ocrConfidence !== null
                        ? ` · OCR Confidence: ${result.invoice.ocrConfidence}%`
                        : ''}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => onOpenReview(result.invoice.id)}
                  className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Open in Review Workspace
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                <span>
                  {step === 'uploading' && 'Validating file signature and computing SHA-256 hash...'}
                  {step === 'extracting' && 'Extracting PDF text / running image OCR and structuring fields...'}
                  {step === 'validating' && 'Running Decimal financial checks and SQLite duplicate detection...'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Two-Column Preview of Latest Upload */}
      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <span className="text-xs font-semibold text-slate-800 truncate">
                Document Preview · {result.invoice.fileName}
              </span>
              <span className="text-xs text-slate-500 font-mono">
                {result.invoice.pageCount} page(s)
              </span>
            </div>
            <div className="flex-1 min-h-[440px] bg-slate-100 flex items-center justify-center p-3">
              {result.invoice.fileMime === 'application/pdf' ? (
                <iframe
                  src={`/api/invoices/${result.invoice.id}/file`}
                  title={`Preview of ${result.invoice.fileName}`}
                  className="w-full h-[440px] bg-white border border-slate-200 rounded"
                />
              ) : (
                <img
                  src={`/api/invoices/${result.invoice.id}/file`}
                  alt={`Preview of ${result.invoice.fileName}`}
                  className="max-h-[440px] w-auto object-contain rounded border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {result.invoice.vendorName || 'Vendor Name Missing'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  Invoice {result.invoice.invoiceNumber || 'Missing'} ·{' '}
                  {result.invoice.invoiceDate || 'No Date'} ·{' '}
                  {formatMoney(result.invoice.grandTotal, result.invoice.currency)}
                </p>
              </div>
              <ReviewStatusIndicator status={result.invoice.reviewStatus} />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-slate-500 mb-1">Deterministic Validation</div>
                <ValidationStatusIndicator status={result.invoice.validationStatus} />
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-slate-500 mb-1">Duplicate Check</div>
                <DuplicateStatusIndicator status={result.invoice.duplicateStatus} />
              </div>
            </div>

            {(result.fallbackTriggered || result.warnings.length > 0) && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 space-y-1">
                {result.fallbackTriggered && result.fallbackReason && (
                  <p>
                    <strong>Fallback Activated:</strong> {result.fallbackReason}
                  </p>
                )}
                {result.warnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-600">{result.confidenceNote}</p>

            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-2">Key Validation Findings</h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {result.invoice.validationResults
                  .filter((r) => r.severity !== 'pass')
                  .map((r, i) => (
                    <div
                      key={i}
                      className={`text-xs p-2.5 rounded border ${
                        r.severity === 'critical'
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      <span className="font-semibold">{r.ruleName}:</span> {r.message}
                    </div>
                  ))}
                {result.invoice.validationResults.every((r) => r.severity === 'pass') && (
                  <div className="text-xs p-2.5 rounded border bg-emerald-50 border-emerald-200 text-emerald-800">
                    All deterministic financial and completeness checks passed. Ready for clerk verification.
                  </div>
                )}
              </div>
            </div>

            {result.invoice.duplicateAnalysis.matches.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 space-y-1">
                <div className="font-semibold">Duplicate Detection Notes</div>
                {result.invoice.duplicateAnalysis.matches.map((m) => (
                  <div key={m.matchedInvoiceId}>
                    • {m.reason}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Synthetic Test Invoices Bench */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">Synthetic Test Invoices</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Run any of the 6 realistic challenge scenarios directly through the extraction &amp; verification pipeline, or download them to test drag-and-drop.
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {samples.map((s) => (
            <div
              key={s.fileName}
              className="px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{s.title}</span>
                </div>
                <p className="text-xs text-slate-600">{s.scenario}</p>
                <p className="text-xs text-slate-500">Expected: {s.expectedOutcome}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/samples/${encodeURIComponent(s.fileName)}/download`}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  onClick={() => void handleProcessSample(s)}
                  disabled={runningSampleName !== null}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{runningSampleName === s.fileName ? 'Processing...' : 'Run Pipeline'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
