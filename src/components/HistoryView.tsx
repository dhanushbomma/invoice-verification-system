import { useEffect, useState } from 'react';
import { ArrowDownUp, FileSpreadsheet, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import { REVIEW_STATUSES, type InvoiceListItem } from '../types';
import {
  DuplicateStatusIndicator,
  ReviewStatusIndicator,
  ValidationStatusIndicator,
  formatMoney,
  formatShortDate,
} from './StatusBadge';

interface HistoryViewProps {
  onOpenReview: (id: number) => void;
  onOpenReport: (id: number) => void;
  onNavigateUpload: () => void;
}

export function HistoryView({
  onOpenReview,
  onOpenReport,
  onNavigateUpload,
}: HistoryViewProps) {
  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [validationFilter, setValidationFilter] = useState('all');
  const [duplicateFilter, setDuplicateFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'created_at' | 'invoice_date' | 'grand_total' | 'vendor_name'>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const fetchHistory = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.listInvoices({
        search,
        validationStatus: validationFilter,
        duplicateStatus: duplicateFilter,
        reviewStatus: reviewFilter,
        sortBy,
        sortDir,
      });
      setInvoices(res.invoices);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load invoice history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchHistory();
    }, 150);
    return () => clearTimeout(t);
  }, [search, validationFilter, duplicateFilter, reviewFilter, sortBy, sortDir]);

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const handleDelete = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteInvoice(id);
      await fetchHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete invoice.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by vendor, invoice #, PO #, or file name..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by validation status"
            value={validationFilter}
            onChange={(e) => setValidationFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Validation States</option>
            <option value="passed">Passed Validation</option>
            <option value="needs_review">Needs Review</option>
            <option value="failed">Validation Failed</option>
          </select>

          <select
            aria-label="Filter by duplicate status"
            value={duplicateFilter}
            onChange={(e) => setDuplicateFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Duplicate States</option>
            <option value="exact">Exact Duplicate</option>
            <option value="potential">Potential Duplicate</option>
            <option value="none">No Duplicate</option>
          </select>

          <select
            aria-label="Filter by review status"
            value={reviewFilter}
            onChange={(e) => setReviewFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Review Statuses</option>
            {REVIEW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* SQLite Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">
                  <button
                    onClick={() => toggleSort('vendor_name')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Vendor</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    onClick={() => toggleSort('invoice_date')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Invoice Date</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('grand_total')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Total Amount</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    onClick={() => toggleSort('created_at')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Processed</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Validation</th>
                <th className="py-3 px-4">Duplicate Status</th>
                <th className="py-3 px-4">Review Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={10} className="py-3 px-4">
                      <div className="h-5 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 px-4 text-center text-sm text-slate-500">
                    <p className="mb-3">No matching invoice records found in SQLite.</p>
                    <button
                      onClick={onNavigateUpload}
                      className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors"
                    >
                      Upload Invoice
                    </button>
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => onOpenReview(inv.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500">
                      #{inv.id}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {inv.invoiceNumber || 'Missing'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 max-w-[200px] truncate">
                      {inv.vendorName || inv.fileName}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDate(inv.invoiceDate)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-medium text-slate-900 whitespace-nowrap">
                      {formatMoney(inv.grandTotal, inv.currency)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {formatShortDate(inv.createdAt)}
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
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenReport(inv.id);
                          }}
                          title="View Verification Report"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                        >
                          <FileSpreadsheet className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => void handleDelete(inv.id, e)}
                          title="Delete record"
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
