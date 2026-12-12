"""POC 1: Verify PDF text & table extraction with 1-based pageNumber preservation."""

from pathlib import Path
import fitz  # PyMuPDF
import pdfplumber

SAMPLE_DIR = Path(__file__).parent / "sample-docs" / "coolbreeze"


def extract_with_pymupdf(pdf_path: Path) -> list[dict]:
    pages = []
    with fitz.open(pdf_path) as doc:
        for idx, page in enumerate(doc, start=1):
            pages.append({"pageNumber": idx, "text": page.get_text("text").strip()})
    return pages


def extract_with_pdfplumber(pdf_path: Path) -> list[dict]:
    pages = []
    with pdfplumber.open(pdf_path) as pdf:
        for idx, page in enumerate(pdf.pages, start=1):
            text = (page.extract_text() or "").strip()
            tables = page.extract_tables() or []
            table_lines = []
            for table in tables:
                for row in table:
                    clean_row = [cell.strip() if cell else "" for cell in row]
                    if any(clean_row):
                        table_lines.append(" | ".join(clean_row))
            combined = text
            if table_lines:
                combined += "\n[TABLES]\n" + "\n".join(table_lines)
            pages.append({"pageNumber": idx, "text": combined, "tableCount": len(tables)})
    return pages


def main() -> None:
    targets = ["rate-card-2026.pdf", "amc-warranty-policy.pdf", "zones-sla.pdf", "intake-sop.pdf"]
    for name in targets:
        path = SAMPLE_DIR / name
        mupdf_pages = extract_with_pymupdf(path)
        plumber_pages = extract_with_pdfplumber(path)
        print(f"=== {name} ===")
        print(f"PyMuPDF pages: {[p['pageNumber'] for p in mupdf_pages]}")
        print(f"pdfplumber pages: {[p['pageNumber'] for p in plumber_pages]}, tables/page: {[p['tableCount'] for p in plumber_pages]}")

    rate_plumber = extract_with_pdfplumber(SAMPLE_DIR / "rate-card-2026.pdf")
    assert len(rate_plumber) == 2, "Expected 2 pages in rate-card-2026.pdf"
    assert "150 AED" in rate_plumber[0]["text"] and "450 AED" in rate_plumber[0]["text"]
    assert "Split Unit | 250 AED" in rate_plumber[0]["text"], "Expected structured table row"
    assert "+100 AED" in rate_plumber[1]["text"], "Expected page 2 surcharge text"

    amc_plumber = extract_with_pdfplumber(SAMPLE_DIR / "amc-warranty-policy.pdf")
    assert "30-day workmanship warranty" in amc_plumber[0]["text"]
    assert "DEWA Power Surge" in amc_plumber[1]["text"]

    print("\nPOC 1 PASSED: 1-based pageNumber and table rows preserved cleanly.")


if __name__ == "__main__":
    main()
