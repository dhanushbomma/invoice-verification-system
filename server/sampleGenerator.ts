import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Jimp, loadFont } from 'jimp';
import { SANS_16_BLACK, SANS_32_BLACK } from 'jimp/fonts';

export interface SampleInvoiceDescriptor {
  fileName: string;
  title: string;
  scenario: string;
  expectedOutcome: string;
  mimeType: 'application/pdf' | 'image/png';
}

export const SAMPLE_INVOICES: SampleInvoiceDescriptor[] = [
  {
    fileName: '01_clean_digital_acme_roadworks.pdf',
    title: '01. Clean Digital PDF (Acme Roadworks)',
    scenario: 'Clean digital PDF invoice with complete metadata and valid Decimal arithmetic.',
    expectedOutcome: 'Passed Validation (Green), No Duplicates, Pending Review.',
    mimeType: 'application/pdf',
  },
  {
    fileName: '02_scanned_blurry_greenvalley_parks.png',
    title: '02. Scanned & Blurry PNG (GreenValley Parks)',
    scenario: 'Slightly tilted and blurred scanned PNG image processed via Jimp + Tesseract OCR.',
    expectedOutcome: 'Extracted via OCR/AI, arithmetic checked, flagged for clerk verification.',
    mimeType: 'image/png',
  },
  {
    fileName: '03_missing_date_civic_it.pdf',
    title: '03. Missing Invoice Date (Civic IT Solutions)',
    scenario: 'Digital PDF invoice omitting Invoice Date and Due Date.',
    expectedOutcome: 'Critical Validation Failure (Red) for missing required invoice date.',
    mimeType: 'application/pdf',
  },
  {
    fileName: '04_duplicate_acme_roadworks.pdf',
    title: '04. Duplicate Invoice # (Acme Roadworks Limited)',
    scenario: 'Resubmitted invoice INV-2026-1042 with legal suffix variation ("Limited" vs "Ltd").',
    expectedOutcome: 'Exact Duplicate Flagged against #1; held as Potential Duplicate for clerk review.',
    mimeType: 'application/pdf',
  },
  {
    fileName: '05_math_error_harbour_electrical.pdf',
    title: '05. Line-Item Math Error (Harbour Electrical)',
    scenario: '4 units @ $125.00 billed as $550.00 instead of $500.00 ($50.00 overcharge).',
    expectedOutcome: 'Critical Validation Failure (Red) explaining $50.00 line-item variance.',
    mimeType: 'application/pdf',
  },
  {
    fileName: '06_same_amount_different_vendor_metro_water.pdf',
    title: '06. Same Amount, Different Vendor (Metro Water Lab)',
    scenario: 'Unrelated vendor Metro Water Testing Lab billing $3,190.00 (same total as Acme #1).',
    expectedOutcome: 'Passed Validation (Green), NOT falsely flagged or rejected as duplicate.',
    mimeType: 'application/pdf',
  },
];

async function createTextInvoicePdf(lines: Array<{ text: string; bold?: boolean; size?: number }>): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let y = 740;
  for (const line of lines) {
    const size = line.size ?? 10.5;
    const font = line.bold ? fontBold : fontRegular;
    page.drawText(line.text, {
      x: 50,
      y,
      size,
      font,
      color: rgb(0.08, 0.11, 0.16),
    });
    y -= size + 7;
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

async function createScannedBlurryPng(): Promise<Buffer> {
  const image = new Jimp({ width: 1200, height: 1450, color: 0xf9fafcff });
  const fontLarge = await loadFont(SANS_32_BLACK);
  const fontBody = await loadFont(SANS_16_BLACK);

  const lines: Array<{ y: number; x: number; text: string; large?: boolean }> = [
    { x: 60, y: 60, text: 'GreenValley Parks & Turf Co', large: true },
    { x: 60, y: 110, text: 'TAX INVOICE' },
    { x: 60, y: 145, text: 'Address: 18 Parkland Ave, North Ward' },
    { x: 60, y: 175, text: 'Email: accounts@greenvalleyparks.example' },
    { x: 60, y: 205, text: 'Tax ID: 91-4402819' },
    { x: 60, y: 265, text: 'Bill To: City Council Accounts Payable' },
    { x: 60, y: 315, text: 'Invoice Number: INV-GV-8819' },
    { x: 60, y: 345, text: 'Invoice Date: 2026-11-15' },
    { x: 60, y: 375, text: 'Due Date: 2026-12-15' },
    { x: 60, y: 405, text: 'Purchase Order: PO-CC-9012' },
    { x: 60, y: 435, text: 'Currency: USD' },
    { x: 60, y: 505, text: 'Description                          Qty    Unit Price    Line Total' },
    { x: 60, y: 535, text: '--------------------------------------------------------------------' },
    { x: 60, y: 565, text: 'Civic Reserve Mowing & Edging        10      95.00         950.00' },
    { x: 60, y: 600, text: 'Mulch Supply & Spreading              6      75.00         450.00' },
    { x: 60, y: 680, text: 'Subtotal: 1400.00' },
    { x: 60, y: 710, text: 'Tax (10%): 140.00' },
    { x: 60, y: 740, text: 'Grand Total: 1540.00' },
    { x: 60, y: 770, text: 'Amount Due: 1540.00' },
  ];

  for (const l of lines) {
    image.print({
      font: l.large ? fontLarge : fontBody,
      x: l.x,
      y: l.y,
      text: l.text,
    });
  }

  // Simulate slight scanner skew and optical softness
  image.rotate(0.4);
  image.blur(1);

  return await image.getBuffer('image/png');
}

export async function ensureSampleInvoicesExist(
  sampleDir: string = path.resolve(process.cwd(), 'data', 'sample_invoices')
): Promise<string> {
  const baseDir = path.resolve(sampleDir);
  fs.mkdirSync(baseDir, { recursive: true });

  const specs: Array<{ fileName: string; build: () => Promise<Buffer> }> = [
    {
      fileName: '01_clean_digital_acme_roadworks.pdf',
      build: () =>
        createTextInvoicePdf([
          { text: 'ACME ROADWORKS LTD', bold: true, size: 16 },
          { text: 'TAX INVOICE', bold: true, size: 12 },
          { text: 'Vendor: Acme Roadworks Ltd' },
          { text: 'Address: 42 Quarry Road, Metro Industrial Park' },
          { text: 'Email: billing@acmeroadworks.example' },
          { text: 'Tax ID: 48-123-456-789' },
          { text: 'Bill To: City Council Accounts Payable' },
          { text: 'Invoice Number: INV-2026-1042', bold: true },
          { text: 'Invoice Date: 2026-11-10' },
          { text: 'Due Date: 2026-12-10' },
          { text: 'Purchase Order: PO-CC-8821' },
          { text: 'Currency: USD' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Description                          Qty    Unit Price    Line Total', bold: true },
          { text: 'Asphalt Patching Crew (Zone 4)       12     $145.00       $1740.00' },
          { text: 'Bitumen Sealant Drum (200L)          4      $210.00       $840.00' },
          { text: 'Traffic Cone & Signage Hire          1      $320.00       $320.00' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Subtotal: $2900.00' },
          { text: 'Tax (10%): $290.00' },
          { text: 'Shipping Charges: $0.00' },
          { text: 'Discount: $0.00' },
          { text: 'Grand Total: $3190.00', bold: true },
          { text: 'Amount Due: $3190.00', bold: true },
        ]),
    },
    {
      fileName: '02_scanned_blurry_greenvalley_parks.png',
      build: () => createScannedBlurryPng(),
    },
    {
      fileName: '03_missing_date_civic_it.pdf',
      build: () =>
        createTextInvoicePdf([
          { text: 'CIVIC IT SOLUTIONS PTY LTD', bold: true, size: 16 },
          { text: 'TAX INVOICE', bold: true, size: 12 },
          { text: 'Vendor: Civic IT Solutions Pty Ltd' },
          { text: 'Address: Level 3, 100 Civic Plaza' },
          { text: 'Email: ar@civicit.example' },
          { text: 'Tax ID: 72-998-112-304' },
          { text: 'Bill To: City Council Accounts Payable' },
          { text: 'Invoice Number: INV-CIT-309', bold: true },
          { text: 'Purchase Order: PO-CC-9045' },
          { text: 'Currency: USD' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Description                          Qty    Unit Price    Line Total', bold: true },
          { text: 'Library Workstation Security Patch   8      $120.00       $960.00' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Subtotal: $960.00' },
          { text: 'Tax (10%): $96.00' },
          { text: 'Grand Total: $1056.00', bold: true },
          { text: 'Amount Due: $1056.00', bold: true },
        ]),
    },
    {
      fileName: '04_duplicate_acme_roadworks.pdf',
      build: () =>
        createTextInvoicePdf([
          { text: 'ACME ROADWORKS LIMITED', bold: true, size: 16 },
          { text: 'RE-ISSUED TAX INVOICE', bold: true, size: 12 },
          { text: 'Vendor: Acme Roadworks Limited' },
          { text: 'Address: 42 Quarry Road, Metro Industrial Park' },
          { text: 'Email: billing@acmeroadworks.example' },
          { text: 'Tax ID: 48-123-456-789' },
          { text: 'Bill To: City Council Accounts Payable' },
          { text: 'Invoice Number: INV-2026-1042', bold: true },
          { text: 'Invoice Date: 2026-11-10' },
          { text: 'Due Date: 2026-12-10' },
          { text: 'Purchase Order: PO-CC-8821' },
          { text: 'Currency: USD' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Description                          Qty    Unit Price    Line Total', bold: true },
          { text: 'Asphalt Patching Crew (Zone 4)       12     $145.00       $1740.00' },
          { text: 'Bitumen Sealant Drum (200L)          4      $210.00       $840.00' },
          { text: 'Traffic Cone & Signage Hire          1      $320.00       $320.00' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Subtotal: $2900.00' },
          { text: 'Tax (10%): $290.00' },
          { text: 'Grand Total: $3190.00', bold: true },
          { text: 'Amount Due: $3190.00', bold: true },
        ]),
    },
    {
      fileName: '05_math_error_harbour_electrical.pdf',
      build: () =>
        createTextInvoicePdf([
          { text: 'HARBOUR ELECTRICAL SERVICES', bold: true, size: 16 },
          { text: 'TAX INVOICE', bold: true, size: 12 },
          { text: 'Vendor: Harbour Electrical Services' },
          { text: 'Address: 7 Dockside Terrace, Harbour Ward' },
          { text: 'Email: finance@harbourelectrical.example' },
          { text: 'Tax ID: 33-8841200' },
          { text: 'Bill To: City Council Accounts Payable' },
          { text: 'Invoice Number: INV-HE-5520', bold: true },
          { text: 'Invoice Date: 2026-11-18' },
          { text: 'Due Date: 2026-12-18' },
          { text: 'Purchase Order: PO-CC-9100' },
          { text: 'Currency: USD' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Description                          Qty    Unit Price    Line Total', bold: true },
          { text: 'Streetlight LED Retrofit             4      $125.00       $550.00' },
          { text: 'Emergency Callout Diagnostic         2      $150.00       $300.00' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Subtotal: $850.00' },
          { text: 'Tax (10%): $85.00' },
          { text: 'Grand Total: $935.00', bold: true },
          { text: 'Amount Due: $935.00', bold: true },
        ]),
    },
    {
      fileName: '06_same_amount_different_vendor_metro_water.pdf',
      build: () =>
        createTextInvoicePdf([
          { text: 'METRO WATER TESTING LAB', bold: true, size: 16 },
          { text: 'TAX INVOICE', bold: true, size: 12 },
          { text: 'Vendor: Metro Water Testing Lab' },
          { text: 'Address: 205 Reservoir Rd, East Catchment' },
          { text: 'Email: invoices@metrowaterlab.example' },
          { text: 'Tax ID: 55-2049811' },
          { text: 'Bill To: City Council Accounts Payable' },
          { text: 'Invoice Number: INV-MW-7721', bold: true },
          { text: 'Invoice Date: 2026-11-22' },
          { text: 'Due Date: 2026-12-22' },
          { text: 'Purchase Order: PO-CC-9155' },
          { text: 'Currency: USD' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Description                          Qty    Unit Price    Line Total', bold: true },
          { text: 'Municipal Drinking Water Assay       10     $290.00       $2900.00' },
          { text: '------------------------------------------------------------------------------' },
          { text: 'Subtotal: $2900.00' },
          { text: 'Tax (10%): $290.00' },
          { text: 'Grand Total: $3190.00', bold: true },
          { text: 'Amount Due: $3190.00', bold: true },
        ]),
    },
  ];

  for (const spec of specs) {
    const target = path.resolve(baseDir, spec.fileName);
    if (!target.startsWith(baseDir + path.sep)) {
      throw new Error(`Invalid sample path: ${spec.fileName}`);
    }
    if (!fs.existsSync(target)) {
      const buf = await spec.build();
      fs.writeFileSync(target, buf);
    }
  }

  return baseDir;
}
