import { NextResponse } from "next/server";
import { getDocumentProxy } from "unpdf";
import { PDFDocument } from "pdf-lib";

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const MAX_TABS = 100;
const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46]; // %PDF

// Page sizes in PDF points (1 point = 1/72 inch)
const PAGE_SIZES: Record<string, { width: number; height: number }> = {
  a3: { width: 841.89, height: 1190.55 },
  a4: { width: 595.28, height: 841.89 },
  a5: { width: 419.53, height: 595.28 },
  letter: { width: 612, height: 792 },
  legal: { width: 612, height: 1008 },
  long: { width: 612, height: 936 },
  tabloid: { width: 792, height: 1224 },
  executive: { width: 522, height: 756 },
  b4: { width: 708.66, height: 1000.63 },
  b5: { width: 498.9, height: 708.66 },
};

const SUSPICIOUS_PATTERNS = [
  /\/JavaScript\s/i,
  /\/JS\s/i,
  /\/Launch\s/i,
  /\/OpenAction\s/i,
  /\/AA\s/i,
  /\/RichMedia\s/i,
  /\/EmbeddedFile\s/i,
];

function isPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  return PDF_MAGIC_BYTES.every((b, i) => bytes[i] === b);
}

function hasSuspiciousContent(bytes: Uint8Array): boolean {
  const text = new TextDecoder("latin1").decode(bytes);
  return SUSPICIOUS_PATTERNS.some((pattern) => pattern.test(text));
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("pdf") as File | null;
    const tabsJson = formData.get("tabs") as string | null;
    const pageSize = (formData.get("pageSize") as string) || "original";

    if (!file || !tabsJson) {
      return NextResponse.json(
        { error: "PDF file and tab texts are required." },
        { status: 400 }
      );
    }

    // Validate MIME type
    if (file.type !== "application/pdf") {
      return NextResponse.json(
        { error: "Only PDF files are allowed." },
        { status: 400 }
      );
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File size exceeds 50MB limit." },
        { status: 400 }
      );
    }

    let tabs: string[];
    try {
      tabs = JSON.parse(tabsJson);
      if (!Array.isArray(tabs) || !tabs.every((t) => typeof t === "string")) {
        throw new Error();
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid tab texts format." },
        { status: 400 }
      );
    }

    if (tabs.length > MAX_TABS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_TABS} tab texts allowed.` },
        { status: 400 }
      );
    }

    const trimmedTabs = tabs
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length > 0);

    if (trimmedTabs.length === 0) {
      return NextResponse.json(
        { error: "At least one tab text is required." },
        { status: 400 }
      );
    }

    const originalBuffer = await file.arrayBuffer();
    const uint8Array = new Uint8Array(originalBuffer);

    // Validate PDF magic bytes (%PDF)
    if (!isPdfMagicBytes(uint8Array)) {
      return NextResponse.json(
        { error: "File is not a valid PDF." },
        { status: 400 }
      );
    }

    // Scan for suspicious/malicious content
    if (hasSuspiciousContent(uint8Array)) {
      return NextResponse.json(
        {
          error:
            "PDF contains potentially unsafe content (JavaScript, embedded files, or auto-actions). Upload rejected.",
        },
        { status: 400 }
      );
    }

    // Extract text from each page using unpdf
    const pdf = await getDocumentProxy(new Uint8Array(uint8Array));

    const pagesToRemove = new Set<number>();

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .filter((item): item is Extract<typeof item, { str: string }> => "str" in item)
        .map((item) => item.str)
        .join("")
        .trim()
        .toLowerCase();

      if (pageText.length === 0) continue;

      for (const tab of trimmedTabs) {
        if (pageText === tab) {
          pagesToRemove.add(i - 1); // 0-indexed for pdf-lib
          break;
        }
      }
    }

    // Build new PDF without removed pages
    const sourcePdf = await PDFDocument.load(originalBuffer);

    if (pagesToRemove.size === 0 && pageSize === "original") {
      return new NextResponse(Buffer.from(uint8Array), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="cleaned.pdf"`,
          "X-Pages-Removed": "0",
          "X-Pages-Total": String(sourcePdf.getPageCount()),
        },
      });
    }
    const newPdf = await PDFDocument.create();
    const totalPages = sourcePdf.getPageCount();

    const pagesToKeep: number[] = [];
    for (let i = 0; i < totalPages; i++) {
      if (!pagesToRemove.has(i)) {
        pagesToKeep.push(i);
      }
    }

    if (pagesToKeep.length === 0) {
      return NextResponse.json(
        { error: "All pages matched tab texts. No pages remaining." },
        { status: 400 }
      );
    }

    const copiedPages = await newPdf.copyPages(sourcePdf, pagesToKeep);
    const targetSize = pageSize !== "original" ? PAGE_SIZES[pageSize] : null;

    for (const page of copiedPages) {
      if (targetSize) {
        const { width: origW, height: origH } = page.getSize();
        const scale = Math.min(targetSize.width / origW, targetSize.height / origH);
        page.scaleContent(scale, scale);
        page.setSize(targetSize.width, targetSize.height);
        const offsetX = (targetSize.width - origW * scale) / 2;
        const offsetY = (targetSize.height - origH * scale) / 2;
        page.translateContent(offsetX, offsetY);
      }
      newPdf.addPage(page);
    }

    const pdfBytes = await newPdf.save();

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="cleaned.pdf"`,
        "X-Pages-Removed": String(pagesToRemove.size),
        "X-Pages-Total": String(totalPages),
      },
    });
  } catch (error) {
    console.error("PDF processing error:", error);
    return NextResponse.json(
      { error: "Failed to process the PDF file." },
      { status: 500 }
    );
  }
}
