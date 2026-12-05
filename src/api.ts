import type {
  AppSettings,
  DashboardSummary,
  ExtractedInvoiceData,
  InvoiceListItem,
  InvoiceRecord,
  ReviewStatus,
  SampleInvoiceDescriptor,
  VerificationReport,
} from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getDashboard(): Promise<DashboardSummary> {
    return requestJson<DashboardSummary>('/api/dashboard');
  },

  listInvoices(params?: {
    search?: string;
    validationStatus?: string;
    duplicateStatus?: string;
    reviewStatus?: string;
    sortBy?: string;
    sortDir?: string;
  }): Promise<{ invoices: InvoiceListItem[] }> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.validationStatus) qs.set('validationStatus', params.validationStatus);
    if (params?.duplicateStatus) qs.set('duplicateStatus', params.duplicateStatus);
    if (params?.reviewStatus) qs.set('reviewStatus', params.reviewStatus);
    if (params?.sortBy) qs.set('sortBy', params.sortBy);
    if (params?.sortDir) qs.set('sortDir', params.sortDir);
    const query = qs.toString();
    return requestJson<{ invoices: InvoiceListItem[] }>(`/api/invoices${query ? `?${query}` : ''}`);
  },

  getInvoice(id: number): Promise<{ invoice: InvoiceRecord }> {
    return requestJson<{ invoice: InvoiceRecord }>(`/api/invoices/${id}`);
  },

  uploadInvoice(file: File): Promise<{
    invoice: InvoiceRecord;
    documentOutput: { rawText: string; pageCount: number; method: string; ocrAverageConfidence: number | null; warnings: string[] };
    aiMeta: { providerUsed: string; fallbackTriggered: boolean; fallbackReason: string | null; confidenceNote: string; externalAiUsed: boolean };
  }> {
    const form = new FormData();
    form.append('file', file);
    return requestJson('/api/invoices/upload', {
      method: 'POST',
      body: form,
    });
  },

  saveReview(
    id: number,
    payload: {
      correctedData: ExtractedInvoiceData;
      reviewStatus: ReviewStatus;
      reviewerId: string;
      notes: string | null;
    }
  ): Promise<{ invoice: InvoiceRecord }> {
    return requestJson<{ invoice: InvoiceRecord }>(`/api/invoices/${id}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteInvoice(id: number): Promise<{ deleted: boolean }> {
    return requestJson<{ deleted: boolean }>(`/api/invoices/${id}`, {
      method: 'DELETE',
    });
  },

  getSamples(): Promise<{ samples: SampleInvoiceDescriptor[] }> {
    return requestJson<{ samples: SampleInvoiceDescriptor[] }>('/api/samples');
  },

  processSample(fileName: string): Promise<{
    invoice: InvoiceRecord;
    documentOutput: { rawText: string; pageCount: number; method: string; ocrAverageConfidence: number | null; warnings: string[] };
    aiMeta: { providerUsed: string; fallbackTriggered: boolean; fallbackReason: string | null; confidenceNote: string; externalAiUsed: boolean };
  }> {
    return requestJson(`/api/samples/${encodeURIComponent(fileName)}/process`, {
      method: 'POST',
    });
  },

  runAllSamples(): Promise<{
    processed: Array<{
      id: number;
      fileName: string;
      validationStatus: string;
      duplicateStatus: string;
      reviewStatus: string;
    }>;
  }> {
    return requestJson('/api/samples/run-all', { method: 'POST' });
  },

  getReport(id: number): Promise<VerificationReport> {
    return requestJson<VerificationReport>(`/api/invoices/${id}/report`);
  },

  getSettings(): Promise<{ settings: AppSettings }> {
    return requestJson<{ settings: AppSettings }>('/api/settings');
  },

  updateSettings(
    partial: Partial<Omit<AppSettings, 'geminiKeyConfigured'>>
  ): Promise<{ settings: AppSettings }> {
    return requestJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partial),
    });
  },
};
