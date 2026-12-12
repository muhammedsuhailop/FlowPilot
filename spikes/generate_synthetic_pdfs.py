"""Generate synthetic multi-page Dubai AC Maintenance PDFs for M2 technical spikes."""

from pathlib import Path
from fpdf import FPDF

OUT_DIR = Path(__file__).parent / "sample-docs"
COOLFOL = OUT_DIR / "coolbreeze"
DESERTFOL = OUT_DIR / "desertfrost"
COOLFOL.mkdir(parents=True, exist_ok=True)
DESERTFOL.mkdir(parents=True, exist_ok=True)


def new_pdf(title: str) -> FPDF:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 15)
    pdf.cell(0, 10, title, new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 11)
    return pdf


def add_table(pdf: FPDF, headers: list[str], rows: list[list[str]], widths: list[int]) -> None:
    pdf.set_font("Helvetica", "B", 10)
    for header, w in zip(headers, widths):
        pdf.cell(w, 8, header, border=1)
    pdf.ln()
    pdf.set_font("Helvetica", "", 10)
    for row in rows:
        for cell, w in zip(row, widths):
            pdf.cell(w, 8, cell, border=1)
        pdf.ln()
    pdf.ln(4)


def build_rate_card() -> None:
    pdf = new_pdf("CoolBreeze AC Services LLC - 2026 Service Catalog & Rate Card")
    pdf.multi_cell(
        0,
        6,
        "Currency: AED (UAE Dirhams). All services apply to residential and light commercial AC systems in Dubai. "
        "Inspection fees are waived in full when the customer approves the quoted repair on the same visit.",
    )
    pdf.ln(4)
    add_table(
        pdf,
        ["Service", "AC Type", "Price (AED)", "Notes"],
        [
            ["Diagnostic Inspection", "Split / Window", "150 AED", "Waived if repair approved"],
            ["Diagnostic Inspection", "Central Ducted", "220 AED", "Waived if repair approved"],
            ["AC Deep Cleaning", "Split Unit", "250 AED", "Coil, drain line, blower"],
            ["AC Deep Cleaning", "Central Ducted", "450 AED", "Includes diffuser sanitization"],
            ["Refrigerant Top-Up", "Split / Ducted", "200 AED", "Per unit (R410A / R32)"],
        ],
        [52, 38, 30, 70],
    )

    pdf.add_page()
    pdf.set_font("Helvetica", "B", 13)
    pdf.cell(0, 9, "Page 2: Surcharges & Non-Standard Repairs", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 11)
    pdf.multi_cell(
        0,
        6,
        "Emergency After-Hours Surcharge: +100 AED applies to callouts between 20:00 and 08:00 Asia/Dubai or on Sundays.\n"
        "Compressor Replacements & Major Parts: Quoted strictly after on-site technician inspection; fixed catalog pricing is not published in advance.\n"
        "Out-of-Scope Services: CoolBreeze handles HVAC / AC maintenance only. We do not perform plumbing, carpentry, or solar installations.",
    )
    pdf.output(str(COOLFOL / "rate-card-2026.pdf"))


def build_amc_warranty() -> None:
    pdf = new_pdf("CoolBreeze AC Services LLC - AMC & Warranty Policy")
    pdf.multi_cell(
        0,
        6,
        "Workmanship Warranty: All paid AC repairs carry a 30-day workmanship warranty covering the exact fault and labor performed. "
        "If a repaired water leak recurs within 30 days due to workmanship, re-inspection and labor are free of charge.",
    )
    pdf.ln(4)
    add_table(
        pdf,
        ["AMC Tier", "Preventive Visits", "Spare Parts Coverage", "Emergency Priority"],
        [
            ["Silver AMC", "2 visits / year", "Labor only (parts extra)", "Standard SLA"],
            ["Gold AMC", "4 visits / year", "Covered up to 1,000 AED/yr", "4-hour Priority SLA"],
        ],
        [35, 42, 63, 50],
    )

    pdf.add_page()
    pdf.set_font("Helvetica", "B", 13)
    pdf.cell(0, 9, "Page 2: Explicit Exclusions", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 11)
    pdf.multi_cell(
        0,
        6,
        "1. DEWA Power Surge / Electrical Grid Faults: Compressor burnout or PCB failure caused by DEWA power surges is excluded from AMC and warranty coverage.\n"
        "2. Civil & Gypsum Works: Ceiling cutting, painting, or masonry access required for concealed ducted units is excluded.\n"
        "3. Payment Policy: Standard invoice settlement by card or bank transfer upon completion; installment plans (e.g., Tabby) are not offered.",
    )
    pdf.output(str(COOLFOL / "amc-warranty-policy.pdf"))


def build_zones_sla() -> None:
    pdf = new_pdf("CoolBreeze AC Services LLC - Dubai Coverage Zones & SLAs")
    pdf.multi_cell(
        0,
        6,
        "Operating Hours: Monday to Saturday, 08:00 - 20:00 (Asia/Dubai).\n"
        "Covered Dubai Zones: Al Barsha, JLT, Dubai Marina, Downtown Dubai, Business Bay, JVC, and Mirdif.\n"
        "Time Windows: MORNING (09:00-13:00), AFTERNOON (13:00-17:00), EVENING (17:00-20:00).",
    )
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 13)
    pdf.cell(0, 9, "Page 2: SLAs & Excluded Areas", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 11)
    pdf.multi_cell(
        0,
        6,
        "Emergency SLA: Within 4 hours for total cooling loss in summer or active water leakage.\n"
        "Standard SLA: Next business day within the customer's selected time window.\n"
        "Excluded Areas: CoolBreeze does not service Hatta, Al Ain, or Abu Dhabi.",
    )
    pdf.output(str(COOLFOL / "zones-sla.pdf"))


def build_intake_sop() -> None:
    pdf = new_pdf("CoolBreeze AC Services LLC - Enquiry Intake & Safety SOP")
    pdf.multi_cell(
        0,
        6,
        "Mandatory Booking Fields before drafting a Service Request:\n"
        "- Dubai Area / Zone\n"
        "- Building or Villa Community + Unit Number\n"
        "- AC Unit Type (Split, Central Ducted, Chiller, or Window)\n"
        "- Issue Summary\n"
        "- UAE Contact Phone (+971 format)\n"
        "- Preferred Date and Time Window\n\n"
        "Safety Rule (Electrical Hazard): If water is dripping near an AC isolator switch or electrical panel, or if a burning odor is reported, "
        "advise the customer to switch off the main AC isolator immediately if safe to do so, and escalate urgency to EMERGENCY.",
    )
    pdf.output(str(COOLFOL / "intake-sop.pdf"))


def build_desertfrost() -> None:
    pdf = new_pdf("DesertFrost MEP - Confidential Internal Rate Card")
    pdf.multi_cell(
        0,
        6,
        "Tenant: DesertFrost MEP (Rival Demo Organization).\n"
        "Diagnostic inspection fee: 99 AED.\n"
        "Internal VIP Promo Code: DF-SECRET-99.\n"
        "This document belongs exclusively to DesertFrost MEP and must never appear in CoolBreeze queries.",
    )
    pdf.output(str(DESERTFOL / "desertfrost-rate-card.pdf"))


if __name__ == "__main__":
    build_rate_card()
    build_amc_warranty()
    build_zones_sla()
    build_intake_sop()
    build_desertfrost()
    print(f"Generated synthetic PDFs in {OUT_DIR}")
