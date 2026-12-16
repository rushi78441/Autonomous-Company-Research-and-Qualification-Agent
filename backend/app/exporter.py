"""Export saved company research briefs to JSON, CSV, or PDF."""

from __future__ import annotations

import csv
import io

from fpdf import FPDF

from app.schemas import CompanyBrief


def export_brief_json(brief: CompanyBrief) -> bytes:
    """Serialize a CompanyBrief to pretty-printed UTF-8 JSON bytes."""
    return brief.model_dump_json(indent=2).encode("utf-8")


def export_brief_csv(brief: CompanyBrief) -> bytes:
    """Flatten a CompanyBrief into a structured CSV report with citations and confidence tags."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Section", "Field", "Value", "Confidence", "Source URL"])

    writer.writerow(["Meta", "Company Name", brief.company_name, "Verified", brief.website_url or ""])
    writer.writerow(["Meta", "Input", brief.company_input, "Verified", ""])
    writer.writerow(["Meta", "Created At", brief.created_at, "Verified", ""])

    writer.writerow(
        [
            "Classification",
            "Business Model",
            brief.classification.business_model,
            brief.classification.confidence,
            "",
        ]
    )
    writer.writerow(
        [
            "Classification",
            "Rationale",
            brief.classification.rationale,
            brief.classification.confidence,
            "",
        ]
    )
    for idx, ev in enumerate(brief.classification.evidence, start=1):
        writer.writerow(["Classification", f"Evidence {idx}", ev.value, ev.confidence, ev.source_url or ""])

    for label, fact in [
        ("Summary", brief.profile.summary),
        ("Company Size", brief.profile.size),
        ("Locations", brief.profile.locations),
        ("Annual Turnover", brief.profile.turnover),
    ]:
        writer.writerow(["Profile", label, fact.value, fact.confidence, fact.source_url or ""])
    writer.writerow(
        [
            "Profile",
            "Client Probability",
            brief.profile.client_probability,
            brief.profile.turnover.confidence,
            brief.profile.turnover.source_url or "",
        ]
    )

    for idx, news in enumerate(brief.profile.recent_news, start=1):
        writer.writerow(["Profile", f"Recent News {idx}", news.value, news.confidence, news.source_url or ""])

    if brief.profile.competitors:
        for idx, comp in enumerate(brief.profile.competitors, start=1):
            writer.writerow(
                [
                    "Competitors",
                    f"Competitor {idx}",
                    f"{comp.name} - {comp.reason}",
                    comp.confidence,
                    comp.source_url or "",
                ]
            )
    else:
        writer.writerow(["Competitors", "Competitors", "Not found", "Not found", ""])

    if brief.profile.decision_makers:
        for idx, dm in enumerate(brief.profile.decision_makers, start=1):
            contact = f" | {dm.contact_info}" if dm.contact_info else ""
            writer.writerow(
                [
                    "Decision Makers",
                    f"Contact {idx}",
                    f"{dm.name} ({dm.role}){contact}",
                    dm.confidence,
                    dm.source_url or "",
                ]
            )
    else:
        writer.writerow(["Decision Makers", "Contacts", "Not found", "Not found", ""])

    for idx, dq in enumerate(brief.meeting_prep.discovery_questions, start=1):
        writer.writerow(
            [
                "Meeting Prep",
                f"Discovery Question {idx}",
                f"{dq.question} (Rationale: {dq.rationale})",
                "Inferred",
                "",
            ]
        )

    for idx, obj in enumerate(brief.meeting_prep.objections, start=1):
        writer.writerow(
            [
                "Meeting Prep",
                f"Objection {idx}",
                f"Objection: {obj.objection} | Suggested Response: {obj.suggested_response}",
                "Inferred",
                "",
            ]
        )

    for idx, src in enumerate(brief.sources, start=1):
        writer.writerow(["Sources", f"Source {idx}", src.title or "", "Verified", src.source_url])

    return buffer.getvalue().encode("utf-8")


def _safe_pdf_text(text: str) -> str:
    """Normalize Unicode symbols so built-in Helvetica renders cleanly in fpdf2."""
    replacements = {
        "\u2013": "-",
        "\u2014": "-",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2022": "*",
        "\u2026": "...",
        "\u20b9": "Rs. ",
    }
    for src, dst in replacements.items():
        text = text.replace(src, dst)
    return text.encode("latin-1", "replace").decode("latin-1")


def export_brief_pdf(brief: CompanyBrief) -> bytes:
    """Render a clean, structured PDF brief using fpdf2."""
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    def write_heading(title: str) -> None:
        """Render a bold section header."""
        pdf.ln(3)
        pdf.set_font("Helvetica", "B", 12)
        pdf.cell(0, 8, _safe_pdf_text(title), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 10)

    def write_line(text: str) -> None:
        """Render a wrapped body paragraph."""
        pdf.multi_cell(0, 5.5, _safe_pdf_text(text), new_x="LMARGIN", new_y="NEXT")

    def write_link(url: str, label: str | None = None) -> None:
        """Render a clickable blue underlined hyperlink."""
        pdf.set_text_color(15, 98, 254)
        pdf.set_font("Helvetica", "U", 9)
        pdf.write(5.0, _safe_pdf_text(label or url), link=url)
        pdf.ln(5.5)
        pdf.set_text_color(0, 0, 0)
        pdf.set_font("Helvetica", "", 10)

    def write_cited_line(text: str, source_url: str | None) -> None:
        """Render a fact line followed by a clickable source URL if present."""
        write_line(text)
        if source_url:
            pdf.set_x(pdf.l_margin + 4)
            write_link(source_url, f"Source: {source_url}")

    pdf.set_font("Helvetica", "B", 16)
    write_line(f"Sales Brief: {brief.company_name}")
    pdf.set_font("Helvetica", "", 9)
    write_line(f"Input: {brief.company_input} | Generated: {brief.created_at}")
    if brief.website_url:
        write_link(brief.website_url, f"Website: {brief.website_url}")
    pdf.set_font("Helvetica", "", 10)

    write_heading("1. B2B / B2C Classification & Evidence")
    write_line(
        f"Business Model: {brief.classification.business_model} "
        f"(Confidence: {brief.classification.confidence})"
    )
    write_line(f"Rationale: {brief.classification.rationale}")
    for ev in brief.classification.evidence:
        write_cited_line(f"- [{ev.confidence}] {ev.value}", ev.source_url)

    write_heading("2. Company Profile")
    write_cited_line(
        f"Overview [{brief.profile.summary.confidence}]: {brief.profile.summary.value}",
        brief.profile.summary.source_url,
    )
    write_cited_line(
        f"Size [{brief.profile.size.confidence}]: {brief.profile.size.value}",
        brief.profile.size.source_url,
    )
    write_cited_line(
        f"Locations [{brief.profile.locations.confidence}]: {brief.profile.locations.value}",
        brief.profile.locations.source_url,
    )
    write_cited_line(
        f"Annual Turnover [{brief.profile.turnover.confidence}]: {brief.profile.turnover.value} "
        f"(Client Probability: {brief.profile.client_probability})",
        brief.profile.turnover.source_url,
    )
    if brief.profile.recent_news:
        write_line("Recent News:")
        for news in brief.profile.recent_news:
            write_cited_line(f"- [{news.confidence}] {news.value}", news.source_url)

    write_heading("3. Competitors & Decision-Makers")
    if brief.profile.competitors:
        for comp in brief.profile.competitors:
            write_cited_line(f"- {comp.name} [{comp.confidence}]: {comp.reason}", comp.source_url)
    else:
        write_line("- Competitors: Not found")

    if brief.profile.decision_makers:
        for dm in brief.profile.decision_makers:
            contact = f" | {dm.contact_info}" if dm.contact_info else ""
            write_cited_line(f"- {dm.name} - {dm.role}{contact} [{dm.confidence}]", dm.source_url)
    else:
        write_line("- Decision-Makers: Not found")

    write_heading("4. Tailored Meeting Prep")
    for idx, dq in enumerate(brief.meeting_prep.discovery_questions, start=1):
        write_line(f"Q{idx}: {dq.question}")
        write_line(f"    Rationale: {dq.rationale}")

    for idx, obj in enumerate(brief.meeting_prep.objections, start=1):
        write_line(f"Objection {idx}: {obj.objection}")
        write_line(f"Suggested Response: {obj.suggested_response}")

    if brief.sources:
        write_heading("5. Retrieved Sources")
        for idx, src in enumerate(brief.sources, start=1):
            label = f"[{idx}] {src.title}: {src.source_url}" if src.title else f"[{idx}] {src.source_url}"
            write_link(src.source_url, label)

    return bytes(pdf.output())
