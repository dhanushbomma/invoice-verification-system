import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api } from '../api';
import type { InvoiceListItem, VerificationReport } from '../types';
import { ReviewStatusIndicator, ValidationStatusIndicator, formatMoney } from './StatusBadge';

interface ReportsViewProps {
  selectedInvoiceId: number | null;
  onSelectInvoice: (id: number) => void;
  onNavigateUpload: () => void;
}

export function ReportsView({
  selectedInvoiceId,
  onSelectInvoice,
  onNavigateUpload,
}: ReportsViewProps) {
  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const listRes = await api.listInvoices({ sortBy: 'created_at', sortDir: 'desc' });
        setInvoices(listRes.invoices);

        const idToLoad = selectedInvoiceId ?? listRes.invoices[0]?.id ?? null;
        if (!idToLoad) {
          setReport(null);
          return;
        }
        if (idToLoad !== selectedInvoiceId) {
          onSelectInvoice(idToLoad);
        }
        const rep = await api.getReport(idToLoad);
        setReport(rep);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load verification report.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [selectedInvoiceId]);

  if (loading && !report) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
        Generating verification report...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <FileSpreadsheet className="w-9 h-9 text-slate-400 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-900">No verification reports available</h2>
        <p className="text-sm text-slate-600 mt-1 mb-5">
          Process an invoice first to inspect or export its JSON and CSV verification report.
        </p>
        <button
          onClick={onNavigateUpload}
          className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors"
        >
          Upload Invoice
        </button>
      </div>
    );
  }

  const d = report.correctedInformation;

  return (
    <div className="space-y-5">
      {/* Selector & Export Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <label htmlFor="report-selector" className="text-xs font-medium text-slate-600">
            Select Invoice:
          </label>
          <select
            id="report-selector"
            value={report.invoiceId}
            onChange={(e) => onSelectInvoice(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-900"
          >
            {invoices.map((inv) => (
              <option key={inv.id} value={inv.id}>
                #{inv.id} · {inv.invoiceNumber || 'No Inv #'} · {inv.vendorName || inv.fileName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={`/api/invoices/${report.invoiceId}/report?format=json&download=1`}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </a>
          <a
            href={`/api/invoices/${report.invoiceId}/report?format=csv`}
            className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Printable Verification Report Document */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Invoice Verification Report #{report.invoiceId}
            </h2>
            <p className="text-xs text-slate-500 mt-1 font-mono">
              File: {report.fileName} · SHA-256: {report.fileHash.slice(0, 20)}... · Generated:{' '}
              {report.generatedAt.replace('T', ' ').slice(0, 19)} UTC
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ValidationStatusIndicator status={report.validationStatus} />
            <ReviewStatusIndicator status={report.humanReview.reviewStatus} />
          </div>
        </div>

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700">
          {report.humanVerificationNotice}
        </div>

        {/* Extracted / Corrected Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
          <div className="space-y-1.5">
            <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-1">
              Vendor Information
            </h3>
            <div>Vendor: {d.vendorName || 'null'}</div>
            <div>Tax ID: {d.vendorTaxId || 'null'}</div>
            <div>Email: {d.vendorEmail || 'null'}</div>
            <div>Address: {d.vendorAddress || 'null'}</div>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-1">
              Invoice Metadata
            </h3>
            <div className="font-mono">Invoice #: {d.invoiceNumber || 'null'}</div>
            <div className="font-mono">Invoice Date: {d.invoiceDate || 'null'}</div>
            <div className="font-mono">Due Date: {d.dueDate || 'null'}</div>
            <div className="font-mono">PO #: {d.poNumber || 'null'}</div>
            <div className="font-mono">Currency: {d.currency || 'null'}</div>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-1">
              Financial Figures
            </h3>
            <div className="font-mono">Subtotal: {formatMoney(d.subtotal, d.currency)}</div>
            <div className="font-mono">Tax: {formatMoney(d.taxAmount, d.currency)}</div>
            <div className="font-mono">Discount: {formatMoney(d.discount, d.currency)}</div>
            <div className="font-mono">Shipping: {formatMoney(d.shippingCharges, d.currency)}</div>
            <div className="font-mono font-semibold text-slate-900">
              Grand Total: {formatMoney(d.grandTotal, d.currency)}
            </div>
            <div className="font-mono">Amount Due: {formatMoney(d.amountDue, d.currency)}</div>
          </div>
        </div>

        {/* Missing Information & Financial Inconsistencies */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="border border-slate-200 rounded p-4">
            <h3 className="font-semibold text-slate-800 mb-2">Missing Information</h3>
            {report.missingInformation.length === 0 ? (
              <p className="text-slate-500">No missing core or recommended fields.</p>
            ) : (
              <ul className="list-disc pl-4 space-y-1 text-amber-800">
                {report.missingInformation.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="border border-slate-200 rounded p-4">
            <h3 className="font-semibold text-slate-800 mb-2">Financial Inconsistencies</h3>
            {report.financialInconsistencies.length === 0 ? (
              <p className="text-emerald-700">No arithmetic or monetary inconsistencies detected.</p>
            ) : (
              <ul className="list-disc pl-4 space-y-1 text-red-700">
                {report.financialInconsistencies.map((inc, i) => (
                  <li key={i}>{inc}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Validation Rules Table */}
        <div>
          <h3 className="text-xs font-semibold text-slate-800 mb-2">
            Validation Rules Breakdown
          </h3>
          <div className="border border-slate-200 rounded overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">Rule</th>
                  <th className="py-2 px-3">Outcome</th>
                  <th className="py-2 px-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.validationResults.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 px-3 font-medium text-slate-800 whitespace-nowrap">
                      {r.ruleName}
                    </td>
                    <td className="py-2 px-3 font-mono uppercase whitespace-nowrap">
                      <span
                        className={
                          r.severity === 'critical'
                            ? 'text-red-700 font-semibold'
                            : r.severity === 'warning'
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700'
                        }
                      >
                        {r.severity}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-700">{r.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Duplicate Detection Summary */}
        <div className="border border-slate-200 rounded p-4 text-xs space-y-2">
          <h3 className="font-semibold text-slate-800">Duplicate Detection Results</h3>
          <p className="text-slate-700">{report.duplicateDetection.summary}</p>
          {report.duplicateDetection.matches.map((m) => (
            <div key={m.matchedInvoiceId} className="p-2.5 bg-slate-50 border border-slate-200 rounded">
              <span className="font-medium text-slate-900">{m.reason}</span> (Prior record #
              {m.matchedInvoiceId} · {m.matchedInvoiceNumber || 'No Inv #'} ·{' '}
              {m.matchedVendorName || 'Unknown'})
            </div>
          ))}
        </div>

        {/* Human Review Status & Audit */}
        <div className="border border-slate-200 rounded p-4 text-xs space-y-2">
          <h3 className="font-semibold text-slate-800">Human Review Record</h3>
          <div className="text-slate-700">
            Status: <strong>{report.humanReview.reviewStatus}</strong> · Reviewer:{' '}
            <span className="font-mono">{report.humanReview.reviewerId || 'Unassigned'}</span> ·
            Timestamp:{' '}
            <span className="font-mono">{report.humanReview.reviewTimestamp || 'Pending'}</span>
          </div>
          {report.humanReview.reviewNotes && (
            <div className="text-slate-600">Notes: {report.humanReview.reviewNotes}</div>
          )}
        </div>
      </div>
    </div>
  );
}
