import { AlertTriangle, CheckCircle2, Clock, Copy, XCircle } from 'lucide-react';
import type { DuplicateStatus, ReviewStatus, ValidationStatus } from '../types';

export function ValidationStatusIndicator({ status }: { status: ValidationStatus }) {
  if (status === 'passed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        <span>Passed Validation</span>
      </span>
    );
  }
  if (status === 'needs_review') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
        <span>Needs Review</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0 text-red-600" />
      <span>Validation Failed</span>
    </span>
  );
}

export function DuplicateStatusIndicator({ status }: { status: DuplicateStatus }) {
  if (status === 'exact') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        <Copy className="w-3.5 h-3.5 shrink-0 text-red-600" />
        <span>Exact Duplicate</span>
      </span>
    );
  }
  if (status === 'potential') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Copy className="w-3.5 h-3.5 shrink-0 text-amber-600" />
        <span>Potential Duplicate</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <span>No Duplicate</span>
    </span>
  );
}

export function ReviewStatusIndicator({ status }: { status: ReviewStatus }) {
  switch (status) {
    case 'Verified for Review':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
          <span>Verified for Review</span>
        </span>
      );
    case 'Rejected by Reviewer':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium bg-red-50 text-red-800 border border-red-200 rounded whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0 text-red-600" />
          <span>Rejected by Reviewer</span>
        </span>
      );
    case 'Potential Duplicate':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded whitespace-nowrap">
          <Copy className="w-3.5 h-3.5 shrink-0 text-amber-600" />
          <span>Potential Duplicate</span>
        </span>
      );
    case 'Needs Correction':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
          <span>Needs Correction</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
          <span>Pending Review</span>
        </span>
      );
  }
}

export function formatMoney(amount: number | null | undefined, currency?: string | null): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  const code = currency && currency.trim() ? currency.trim().toUpperCase() : 'USD';
  return `${code} ${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}
