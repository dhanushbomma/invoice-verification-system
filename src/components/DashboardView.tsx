import { useEffect, useState } from 'react';
import { ArrowRight, FileCheck2, Play, ShieldAlert, Upload } from 'lucide-react';
import { api } from '../api';
import type { DashboardSummary } from '../types';
import {
  DuplicateStatusIndicator,
  ReviewStatusIndicator,
  ValidationStatusIndicator,
  formatMoney,
  formatShortDate,
} from './StatusBadge';

interface DashboardViewProps {
  onNavigateUpload: () => void;
  onOpenInvoice: (id: number) => void;
  onNavigateHistory: () => void;
}

export function DashboardView({
  onNavigateUpload,
  onOpenInvoice,
  onNavigateHistory,
}: DashboardViewProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningSamples, setRunningSamples] = useState(false);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.getDashboard();
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleRunSamples = async () => {
    try {
      setRunningSamples(true);
      setError(null);
      await api.runAllSamples();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process sample test suite.');
    } finally {
      setRunningSamples(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg p-5 animate-pulse">
              <div className="h-3 w-24 bg-slate-200 rounded mb-4" />
              <div className="h-7 w-14 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-6 text-sm text-red-700">
        <p className="font-medium mb-2">Unable to load dashboard summary</p>
        <p className="text-red-600 mb-4">{error}</p>
        <button
          onClick={() => void loadDashboard()}
          className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  const data = summary!;
  const maxBar = Math.max(1, ...data.statusBreakdown.map((b) => b.count));

  return (
    <div className="space-y-6">
      {/* Human-in-the-loop governance notice */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 text-sm text-slate-700">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            <strong className="font-semibold text-slate-900">Human verification required:</strong>{' '}
            Automated extraction and validation assist clerk review only and never authorize or initiate payments.
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => void handleRunSamples()}
            disabled={runningSamples}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningSamples ? 'Processing 6 Samples...' : 'Run 6 Sample Invoices'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* 5 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Invoices Processed</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 font-mono tabular-nums">
            {data.totalInvoices}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Stored in SQLite ledger</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Passed Validation</div>
          <div className="mt-2 text-3xl font-semibold text-emerald-700 font-mono tabular-nums">
            {data.passedValidationCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {data.verifiedForReviewCount} verified by clerk
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Requiring Manual Review</div>
          <div className="mt-2 text-3xl font-semibold text-amber-700 font-mono tabular-nums">
            {data.manualReviewCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Awaiting clerk decision</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Potential Duplicates</div>
          <div className="mt-2 text-3xl font-semibold text-amber-700 font-mono tabular-nums">
            {data.potentialDuplicateCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Exact or fuzzy match</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Financial Failures</div>
          <div className="mt-2 text-3xl font-semibold text-red-700 font-mono tabular-nums">
            {data.financialFailureCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Flagged value: ${data.totalFlaggedAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {data.totalInvoices === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <FileCheck2 className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900">No supplier invoices processed yet</h2>
          <p className="mt-1.5 text-sm text-slate-600 max-w-lg mx-auto">
            Upload a supplier invoice (PDF, JPG, JPEG, or PNG) or run the 6 built-in synthetic test
            invoices through the extraction, validation, and duplicate detection pipeline.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              onClick={onNavigateUpload}
              className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Invoice</span>
            </button>
            <button
              onClick={() => void handleRunSamples()}
              disabled={runningSamples}
              className="px-4 py-2 text-sm font-medium bg-white text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              <span>{runningSamples ? 'Processing...' : 'Run 6 Sample Invoices'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Validation & Review Charts */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Deterministic Validation Outcomes</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Based on arithmetic, date, and completeness rules
              </p>

              <div className="mt-5 space-y-4">
                {data.statusBreakdown.map((item) => {
                  const pct = Math.round((item.count / Math.max(1, data.totalInvoices)) * 100);
                  const barWidth = Math.round((item.count / maxBar) * 100);
                  return (
                    <div key={item.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{item.label}</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded overflow-hidden">
                        <div
                          className="h-full rounded transition-all duration-300"
                          style={{ width: `${barWidth}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Human Review Queue Breakdown</h3>
              <div className="mt-3 divide-y divide-slate-100">
                {data.reviewBreakdown.map((row) => (
                  <div key={row.status} className="py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-700">{row.status}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {row.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Invoice Activity */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Recent Invoice Activity</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any invoice to inspect source evidence and record a review decision
                </p>
              </div>
              <button
                onClick={onNavigateHistory}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                    <th className="py-2.5 px-4">Invoice</th>
                    <th className="py-2.5 px-4">Vendor</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4">Validation</th>
                    <th className="py-2.5 px-4">Duplicates</th>
                    <th className="py-2.5 px-4">Review Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.recentInvoices.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => onOpenInvoice(inv.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-900 whitespace-nowrap">
                        <div>{inv.invoiceNumber || 'Missing #'}</div>
                        <div className="text-[11px] text-slate-500">
                          {formatShortDate(inv.invoiceDate)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 max-w-[180px] truncate">
                        {inv.vendorName || inv.fileName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-900 whitespace-nowrap">
                        {formatMoney(inv.grandTotal, inv.currency)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <ValidationStatusIndicator status={inv.validationStatus} />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <DuplicateStatusIndicator status={inv.duplicateStatus} />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <ReviewStatusIndicator status={inv.reviewStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
