# The Invoice That Almost Got Paid: SmartDocs CivicVerify

An explainable, human-in-the-loop supplier invoice extraction, financial validation, and duplicate-payment prevention workbench built for city council accounts payable teams.

> **Governance Principle:** Automated extraction and validation assist accounts clerks—they **never** authorize or initiate payments. Final verification and approval always remain with a human clerk.

---

## The problem, in my words

City council accounts payable teams process hundreds of supplier invoices arriving as digital PDFs, scanned images, and re-issued reminders. When a clerk works quickly under payment-run deadlines, three silent failures cause real financial loss:

1. **Duplicate payments** happen when a supplier re-sends an invoice with a slightly altered filename, a corporate suffix variation (`Ltd` vs. `Limited`), or minor formatting differences (`INV-2026-1042` vs. `INV 2026 1042`).
2. **Arithmetic overcharges and incomplete records** slip through when line-item multiplication (`Qty × Unit Price`) doesn't match the printed line total, or when a missing invoice date hides an out-of-period charge.
3. **False confidence in OCR/AI** occurs when tools invent missing fields or mark an invoice "verified" simply because text extraction succeeded.

**SmartDocs CivicVerify** solves this by separating **probabilistic document extraction** from **deterministic Decimal financial validation**, **multi-level duplicate detection**, and an **auditable human review queue**.

---

## Questions I asked (and the answers), and questions I'd still ask

See [`documentation/questions_assumptions.md`](documentation/questions_assumptions.md) for the complete breakdown. Key discovery questions for the council include:

- **Accepted formats & limits**: Confirmed PDF, JPG, JPEG, and PNG; assumed a configurable 10 MB ceiling with binary magic-byte validation.
- **Vendor master & PO cross-validation**: Are ERP vendor IDs and purchase orders available via API for 3-way matching? (Not yet connected; prototype normalizes vendor names and records `poNumber` for clerk cross-check.)
- **External AI data governance**: Are external cloud LLM APIs permitted for council invoices? (Prototype provides an explicit disclosure banner and a Settings switch to disable external AI and run 100% locally via PDF.js + Tesseract OCR + deterministic rule-based extraction.)
- **Audit trail & RBAC**: Is an immutable field-level edit log mandatory, and how are intake clerks separated from payment approvers? (Prototype records full `review_history` diffs and timestamps in SQLite; SSO/RBAC is scoped as a next-phase enhancement.)

---

## Assumptions I made

1. **Runtime Environment & Architecture**: Adapted to the interactive full-stack TypeScript web workspace (React 19 + Vite + Tailwind CSS + Express + Node `node:sqlite` + `@google/genai`), providing a responsive single-elevation SaaS workspace on port `3000` while preserving every required backend module, SQLite table, deterministic `Decimal` engine, OCR pipeline, and automated test suite.
2. **Monetary Precision**: All financial checks use `decimal.js` rather than native IEEE-754 floating-point numbers, with a configurable `$0.02` rounding tolerance.
3. **Conservative Missing-Data Policy**: Unavailable fields remain `null`. Rule-based currency inference from `$` is explicitly tagged `inferred` and flagged in `ambiguousFields`.
4. **No Auto-Rejection on Amount Alone**: Two invoices with identical totals from clearly different vendors produce an informational note rather than a duplicate block.

---

## What I built and how to run it

### Architecture & Module Structure

- `server/documentProcessor.ts` — Magic-byte + MIME + size validation, SHA-256 hashing, path-confined file storage, `pdfjs-dist` text/page extraction, and `jimp` image preprocessing + `tesseract.js` OCR.
- `server/aiExtractor.ts` — Structured JSON extraction via server-side Gemini (`gemini-4-hydrogen`) with strict `responseSchema`, `zod` validation, untrusted-input prompt-injection guardrails, and a deterministic rule-based fallback extractor.
- `server/validator.ts` — 10-rule deterministic `Decimal` validation engine (required fields, date formats/ordering, line-item `Qty × Unit Price`, subtotal summation, tax/shipping/discount reconciliation, amount due, negative amounts, currency, invoice number).
- `server/duplicateDetector.ts` — Multi-level duplicate detection (SHA-256 file hash, normalized vendor + normalized invoice #, fuzzy Levenshtein/Jaccard matching, and safe non-rejection for unrelated same-amount vendors).
- `server/database.ts` — SQLite persistence (`node:sqlite`) with `invoices`, `invoice_line_items`, `validation_results`, `review_history`, and `app_settings` tables, foreign keys, indexes, and ACID transactions.
- `server/reportGenerator.ts` — Verification report builder and RFC-4180 CSV / JSON exporter.
- `server/sampleGenerator.ts` — Programmatic generator creating 6 realistic synthetic PDF/PNG test invoices in `data/sample_invoices/`.
- `src/components/` — Six workspace views: **Dashboard**, **Upload Invoice**, **Invoice Review** (two-column document preview + editable fields/line items + duplicate comparison + audit trail), **Invoice History**, **Verification Reports**, and **Settings**.

### Environment Setup & Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional: configure `GEMINI_API_KEY` in environment secrets for multimodal Gemini extraction (if omitted, the app automatically falls back to local deterministic rule-based extraction).
3. Start the full-stack server on port `3000`:
   ```bash
   npm run dev
   ```
4. Run automated unit & integration tests:
   ```bash
   npm test
   ```
5. Type-check and build for production:
   ```bash
   npm run lint && npm run build
   ```

---

## How I checked it works

- Executed `npm test` (`vitest run`) across **5 test files / 19 tests** covering extraction schemas, all 10 Decimal validation rules, multi-level duplicate detection, SQLite transactions/audit trails, file-signature validation, and an end-to-end integration run across all **6 synthetic test invoices**.
- During testing, Vitest caught a `jimp` v1 `rotate` API mismatch and an overly strict `0.72` fuzzy vendor threshold (`"Acme Roadworks Group"` vs. `"acme roadworks"` scored `0.70`); both were fixed and re-verified with 19/19 tests passing.
- Full per-invoice extraction outputs, warnings, and verification outcomes are recorded in [`documentation/verification_log.md`](documentation/verification_log.md).

---

## How I used AI tools

- **Runtime AI Integration**: Gemini (`gemini-4-hydrogen`) runs strictly server-side with `responseSchema` structured JSON output, prompt-injection isolation (`<UNTRUSTED_INVOICE_TEXT>`), and automatic deterministic fallback—never trusted for math or payment approval.
- **Engineering Workflow**: Used AI assistance to scaffold modular TypeScript components, cross-check edge cases in `decimal.js` rounding and duplicate normalization, and draft the synthetic invoice scenarios—while verifying every rule and bug fix through real `vitest` test execution.

---

## What I'd do next with more time

1. **ERP 3-Way Matching**: Connect `poNumber` lookups against a live council Purchase Order & Goods Receipt API.
2. **SSO & Role-Based Access Control**: Enforce authenticated clerk vs. finance-manager approval roles.
3. **Multi-Page Scanned PDF Rasterization**: Render image-only scanned PDF pages to PNG buffers server-side to run Tesseract OCR page-by-page even when external AI is disabled.
4. **Vendor Bank-Account Change Alerts**: Track historical BSB/IBAN/routing numbers per normalized vendor to flag potential Business Email Compromise (BEC) invoice fraud.

---

## Demo: [3–5 minute video script]

1. **0:00–0:45 — Problem & Governance Framing (Dashboard)**: Open Dashboard, highlight the human-verification guardrail banner ("never authorizes payments") and click **Run 6 Sample Invoices** to populate the SQLite ledger in real time.
2. **0:45–1:45 — Catching the Invoice That Almost Got Paid (Review Workspace)**: Open `04_duplicate_acme_roadworks.pdf` (`INV-2026-1042` from `"Acme Roadworks Limited"`). Show the red **Exact Duplicate** comparison against `#1` (`"Acme Roadworks Ltd"`), explaining how corporate-suffix normalization caught it even with a different file hash.
3. **1:45–2:45 — Deterministic Math & Missing Fields**: Open `05_math_error_harbour_electrical.pdf` to show `LINE_ITEM_MATH` flagging the exact `$50.00` overcharge (`4 × $125.00 = $500.00` vs. `$550.00`), edit the line total, click **Save & Re-Validate**, and inspect the `review_history` audit diff. Briefly show `06_same_amount_different_vendor_metro_water.pdf` (`$3,190.00`) to prove unrelated vendors are not falsely flagged.
4. **2:45–3:30 — Scanned OCR & Untrusted Input Safeguards**: Open `02_scanned_blurry_greenvalley_parks.png`, toggle **Raw Text & Evidence** to show real Tesseract OCR confidence (`84%`) vs. unverified AI extraction, and show **Settings** where external AI can be disabled.
5. **3:30–4:15 — Searchable History & Audit Exports**: Filter **Invoice History**, open **Verification Reports**, and export a CSV/JSON verification report showing full provenance and audit trail.

---

## Technical Interview Q&A Reference

- **Why separate AI extraction from Decimal validation?** LLMs are probabilistic and notoriously unreliable at multi-step arithmetic; deterministic `decimal.js` rules guarantee reproducible, auditable math checks.
- **How do you prevent prompt injection inside uploaded invoices?** Invoice bytes and OCR text are isolated inside `<UNTRUSTED_INVOICE_TEXT>` delimiters with explicit system instructions to treat content strictly as data, and all output must pass strict `zod` schema validation before entering SQLite.
- **Why not reject invoices automatically on duplicate amount?** Legitimate recurring suppliers or unrelated vendors (Scenario 6) frequently bill identical standard amounts; surfacing context for a human clerk prevents blocking valid civic services while still catching true duplicates.
