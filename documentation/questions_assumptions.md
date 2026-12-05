# Questions and Assumptions — SmartDocs CivicVerify

This document separates **confirmed system requirements** from **open discovery questions for the city council** and **documented engineering assumptions** made for this prototype.

---

## 1. Confirmed Requirements

1. **Supported Upload Formats**: PDF, JPG, JPEG, and PNG supplier invoices with file-type and file-size validation.
2. **Human-in-the-Loop Governance**: The system must never automatically authorize, approve, or initiate payments. Final verification and payment authorization remain strictly with a human accounts clerk.
3. **Structured Extraction Guardrails**: Missing fields must be represented as `null` (never invented). Original extracted text must be preserved, extracted values distinguished from inferred values, ambiguous fields flagged, and AI output never equated with verified OCR confidence.
4. **Deterministic Financial Validation**: Exact decimal arithmetic (using `decimal.js`, never IEEE-754 binary floating-point) checking required fields, date formatting and ordering, `quantity × unit price = line total`, line-item summation vs. subtotal, `subtotal + tax + shipping - discount = grand total`, amount due consistency, negative/suspicious amounts, missing currency, and missing invoice numbers.
5. **Multi-Level Duplicate Detection**: Exact duplicate detection (normalized vendor + normalized invoice number), SHA-256 identical file detection, and fuzzy potential duplicate detection (similar vendor, invoice number, amount, and date) without falsely rejecting unrelated vendors that share an identical invoice amount.
6. **Auditability & Persistence**: All invoices, line items, validation results, and human review transitions (`Pending Review`, `Needs Correction`, `Potential Duplicate`, `Verified for Review`, `Rejected by Reviewer`) are persisted in SQLite with exportable JSON/CSV verification reports.

---

## 2. Questions for the City Council (Discovery Checklist)

| # | Question | Why It Matters |
|---|---|---|
| 1 | **What invoice formats and maximum file sizes are supported?** | Determines upload limits, multi-page PDF timeouts, and whether EDI/XML/CSV e-invoicing should be added later. |
| 2 | **Which currencies are accepted by council accounts payable?** | Dictates whether foreign-currency invoices require FX conversion rules or strict rejection if non-local currency. |
| 3 | **Are there standard vendor identifiers (e.g., ABN, EIN, VAT, or ERP Vendor Master ID)?** | Tax IDs provide far stronger duplicate and fraud matching than vendor trading names alone. |
| 4 | **How should duplicate invoices be defined across recurring contracts?** | Recurring monthly retainers may share identical amounts; council policy must clarify date windows and credit-note/re-issue handling. |
| 5 | **Are external AI APIs permitted under council data-governance policy?** | Determines whether cloud multimodal LLMs (Gemini) can process supplier invoices or if an on-premise/air-gapped OCR pipeline is mandatory. |
| 6 | **Where should invoice files and audit records be stored, and for how long?** | Municipal records retention laws often require 7-year immutable storage with encrypted object storage and database backups. |
| 7 | **What role-based access permissions do different clerks and supervisors need?** | Separates intake clerks (upload/edit) from senior AP approvers (final sign-off) and auditors (read-only). |
| 8 | **Is an immutable audit trail mandatory for every field edit?** | Required for public-sector financial audits to prove who modified a figure, when, and what the original OCR/AI value was. |
| 9 | **What is the required extraction accuracy before field verification?** | Helps calibrate OCR thresholds and decide whether low-confidence scans go straight to manual entry queues. |
| 10 | **What should happen when a scanned invoice is illegible or corrupted?** | Defines the exception workflow (e.g., bounce back to supplier vs. quarantine in `Needs Correction`). |
| 11 | **Are council Purchase Orders (POs) and Goods Receipt Notes available for 3-way matching?** | Cross-checking `poNumber` against an ERP PO table prevents paying unapproved or over-billed orders. |

---

## 3. Documented Engineering Assumptions

Because the challenge brief leaves operational policy details open for prototype delivery, the following reasonable assumptions were implemented:

1. **File Formats & Size Ceiling**: Accepted formats are `.pdf`, `.jpg`, `.jpeg`, and `.png` verified by both MIME type and binary magic-byte headers (`%PDF-`, `\x89PNG`, `\xFF\xD8\xFF`). Default maximum file size is **10 MB** (configurable 1–25 MB in Settings).
2. **Currencies**: Common ISO 4217 codes (`USD`, `AUD`, `NZD`, `GBP`, `EUR`, `CAD`, `SGD`, `JPY`, `CHF`, `INR`) are recognized. If only a `$` symbol appears without an explicit ISO code, the rule-based fallback marks `currency` as `USD` with origin `inferred` and flags it in `ambiguousFields` for clerk review.
3. **Vendor Identity Normalization**: Without a live ERP Vendor Master table, vendor identity is normalized by lowercasing, expanding `&` to `and`, stripping punctuation, and removing common legal entity suffixes (`Ltd`, `Limited`, `Pty`, `Inc`, `LLC`, `Corp`, etc.).
4. **Rounding Tolerance**: Financial checks allow a configurable rounding tolerance defaulting to **`$0.02`** to accommodate standard cent rounding across line taxes while catching genuine overcharges.
5. **External AI & Fallback Policy**: Server-side Gemini (`gemini-4-hydrogen`) structured JSON extraction is paired with a clear Settings disclosure and an automatic deterministic rule-based fallback so the system remains operational even when AI credentials are absent or external AI is disabled.
6. **Reviewer Identity & Security Scope**: This prototype records a configurable `reviewerId` string (e.g., `clerk-ap-01`) in `review_history` and stores data in local SQLite (`data/invoices.db`). It is explicitly documented as a prototype and does not claim production SSO, regulatory compliance, or ERP payment-gateway integration.
