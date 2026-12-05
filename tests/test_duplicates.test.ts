import { describe, expect, it } from 'vitest';
import {
  detectDuplicates,
  normalizeInvoiceNumber,
  normalizeVendorName,
  type DuplicateCandidateRecord,
} from '../server/duplicateDetector.ts';

const existingRecords: DuplicateCandidateRecord[] = [
  {
    id: 1,
    fileName: 'acme_1042.pdf',
    fileHash: 'hash_acme_1042',
    vendorName: 'Acme Roadworks Ltd',
    normalizedVendorName: 'acme roadworks',
    invoiceNumber: 'INV-2026-1042',
    normalizedInvoiceNumber: 'INV20261042',
    invoiceDate: '2026-11-10',
    grandTotal: 3190.0,
    reviewStatus: 'Pending Review',
  },
];

describe('Multi-Level Duplicate Invoice Detection', () => {
  it('normalizes vendor corporate suffixes and punctuation consistently', () => {
    expect(normalizeVendorName('Acme Roadworks Limited')).toBe('acme roadworks');
    expect(normalizeVendorName('ACME ROADWORKS PTY. LTD.')).toBe('acme roadworks');
    expect(normalizeInvoiceNumber('INV-2026 / 1042')).toBe('INV20261042');
  });

  it('flags exact file hash match', () => {
    const res = detectDuplicates(
      {
        fileHash: 'hash_acme_1042',
        vendorName: 'Acme Roadworks Ltd',
        invoiceNumber: 'INV-2026-1042',
        invoiceDate: '2026-11-10',
        grandTotal: 3190.0,
      },
      existingRecords
    );
    expect(res.status).toBe('exact');
    expect(res.matches[0]?.level).toBe('exact_file_hash');
  });

  it('flags exact duplicate across vendor suffix variation (Limited vs Ltd) with different file hash', () => {
    const res = detectDuplicates(
      {
        fileHash: 'different_hash_999',
        vendorName: 'Acme Roadworks Limited',
        invoiceNumber: 'INV-2026-1042',
        invoiceDate: '2026-11-10',
        grandTotal: 3190.0,
      },
      existingRecords
    );
    expect(res.status).toBe('exact');
    expect(res.matches[0]?.level).toBe('exact_duplicate');
  });

  it('flags potential duplicate for similar vendor + similar invoice number/amount/date', () => {
    const res = detectDuplicates(
      {
        fileHash: 'different_hash_888',
        vendorName: 'Acme Roadworks Group',
        invoiceNumber: 'INV-2026-1043',
        invoiceDate: '2026-11-12',
        grandTotal: 3190.0,
      },
      existingRecords
    );
    expect(res.status).toBe('potential');
    expect(res.matches[0]?.level).toBe('potential_duplicate');
  });

  it('does NOT flag a different vendor with the exact same invoice amount as a duplicate', () => {
    const res = detectDuplicates(
      {
        fileHash: 'different_hash_metro',
        vendorName: 'Metro Water Testing Lab',
        invoiceNumber: 'INV-MW-7721',
        invoiceDate: '2026-11-22',
        grandTotal: 3190.0,
      },
      existingRecords
    );
    expect(res.status).toBe('none');
    expect(res.matches[0]?.level).toBe('amount_collision_info');
    expect(res.matches[0]?.severity).toBe('info');
  });
});
