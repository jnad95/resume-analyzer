import io
import re
from typing import Optional

import requests
from bs4 import BeautifulSoup
from docx import Document
from pypdf import PdfReader


MAX_FETCH_BYTES = 2_000_000
MAX_TEXT_CHARS = 60_000
USER_AGENT = "ResumeAnalyzer/1.0 (+https://localhost)"


class ExtractionError(ValueError):
    pass


def _clean_text(text: str) -> str:
    if not text:
        return ""
    # normalize whitespace but keep paragraph breaks
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\t\f\v]+", " ", text)
    text = re.sub(r"\u00a0", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"[ ]{2,}", " ", text)
    lines = [ln.strip() for ln in text.split("\n")]
    # drop very noisy tiny lines that are often nav remnants but keep bullets
    cleaned = []
    for ln in lines:
        if not ln:
            cleaned.append("")
            continue
        if len(ln) <= 1 and ln not in {"-", "*"}:
            continue
        cleaned.append(ln)
    text = "\n".join(cleaned).strip()
    if len(text) > MAX_TEXT_CHARS:
        text = text[:MAX_TEXT_CHARS] + "\n\n[Text truncated due to length]"
    return text


def extract_text_from_pdf(data: bytes) -> str:
    if not data:
        raise ExtractionError("Empty PDF file.")
    try:
        reader = PdfReader(io.BytesIO(data))
    except Exception as e:
        raise ExtractionError(f"Could not read PDF: {e}") from e
    parts = []
    for page in reader.pages:
        try:
            parts.append(page.extract_text() or "")
        except Exception:
            parts.append("")
    text = _clean_text("\n".join(parts))
    if not text or len(text.strip()) < 30:
        raise ExtractionError(
            "No extractable text found in PDF. The file may be scanned/image-based."
        )
    return text


def extract_text_from_docx(data: bytes) -> str:
    if not data:
        raise ExtractionError("Empty DOCX file.")
    try:
        doc = Document(io.BytesIO(data))
    except Exception as e:
        raise ExtractionError(f"Could not read DOCX: {e}") from e
    parts = []
    for para in doc.paragraphs:
        if para.text:
            parts.append(para.text)
    # also grab table text (common in resumes)
    for table in doc.tables:
        for row in table.rows:
            row_text = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
            if row_text:
                # dedupe adjacent identical cells (python-docx repeats merged cells)
                deduped = []
                for t in row_text:
                    if not deduped or deduped[-1] != t:
                        deduped.append(t)
                parts.append(" | ".join(deduped))
    text = _clean_text("\n".join(parts))
    if not text or len(text.strip()) < 20:
        raise ExtractionError("No extractable text found in DOCX.")
    return text


def extract_text_from_txt(data: bytes) -> str:
    if not data:
        raise ExtractionError("Empty text file.")
    for enc in ("utf-8", "utf-16", "latin-1"):
        try:
            text = data.decode(enc)
            break
        except Exception:
            continue
    else:
        raise ExtractionError("Could not decode text file.")
    text = _clean_text(text)
    if not text or len(text.strip()) < 10:
        raise ExtractionError("Text file appears to be empty.")
    return text


def extract_text_from_upload(filename: str, data: bytes) -> str:
    name = (filename or "").lower().strip()
    if not name:
        raise ExtractionError("Uploaded file has no filename.")
    if name.endswith(".pdf"):
        return extract_text_from_pdf(data)
    if name.endswith(".docx"):
        return extract_text_from_docx(data)
    if name.endswith(".txt"):
        return extract_text_from_txt(data)
    raise ExtractionError("Unsupported file type. Please upload a PDF, DOCX, or TXT file.")


def extract_text_from_html(html: str, source_url: Optional[str] = None) -> str:
    if not html or not html.strip():
        raise ExtractionError("Empty HTML content.")
    soup = BeautifulSoup(html, "html.parser")

    for tag in soup(["script", "style", "noscript", "svg", "canvas", "header", "footer", "nav", "aside", "form", "iframe"]):
        tag.decompose()

    # Prefer common JD containers
    candidates = []
    selectors = [
        "main",
        "article",
        "[role='main']",
        ".job-description",
        "#job-description",
        ".jobDescription",
        "#jobDescription",
        ".description",
        ".posting-description",
        ".content",
    ]
    for sel in selectors:
        for el in soup.select(sel):
            txt = el.get_text("\n", strip=True)
            if len(txt) >= 200:
                candidates.append(txt)

    # Fallback: biggest text block among div/section/article
    if not candidates:
        for el in soup.find_all(["article", "main", "section", "div", "body"]):
            txt = el.get_text("\n", strip=True)
            if len(txt) >= 200:
                candidates.append(txt)

    if candidates:
        # pick the richest candidate (most text, mild preference for keyword density)
        def score(t: str) -> int:
            lower = t.lower()
            hints = ["responsibil", "requirement", "qualification", "experience", "skill", "about the role", "job description", "what you'll do"]
            bonus = sum(200 for h in hints if h in lower)
            return len(t) + bonus

        best = max(candidates, key=score)
        text = _clean_text(best)
    else:
        # last resort: whole page
        text = _clean_text(soup.get_text("\n", strip=True))

    if not text or len(text.strip()) < 80:
        raise ExtractionError(
            "Could not extract enough job description text from the page. "
            "The page may require login or be dynamically rendered. Try pasting the JD text instead."
        )

    if source_url:
        text = f"Source: {source_url}\n\n{text}"
    return text


def fetch_job_description_from_url(url: str, timeout: int = 12) -> dict:
    url = (url or "").strip()
    if not url:
        raise ExtractionError("URL is required.")
    if not re.match(r"^https?://", url, re.IGNORECASE):
        raise ExtractionError("URL must start with http:// or https://")

    try:
        resp = requests.get(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
            timeout=timeout,
            allow_redirects=True,
            stream=True,
        )
    except requests.exceptions.Timeout as e:
        raise ExtractionError("Timed out while fetching the URL.") from e
    except requests.exceptions.RequestException as e:
        raise ExtractionError(f"Could not fetch URL: {e}") from e

    try:
        if resp.status_code >= 400:
            raise ExtractionError(f"URL returned HTTP {resp.status_code}.")
        content_type = (resp.headers.get("content-type") or "").lower()
        # Read with cap
        chunks = []
        total = 0
        for chunk in resp.iter_content(chunk_size=65536):
            if not chunk:
                continue
            chunks.append(chunk)
            total += len(chunk)
            if total > MAX_FETCH_BYTES:
                break
        data = b"".join(chunks)
    finally:
        resp.close()

    if "application/pdf" in content_type or url.lower().endswith(".pdf"):
        text = extract_text_from_pdf(data)
        # remove the source prefix logic mismatch; keep clean
        text = _clean_text(text)
    elif "text/plain" in content_type:
        text = extract_text_from_txt(data)
    else:
        encoding = resp.encoding or "utf-8"
        try:
            html = data.decode(encoding, errors="replace")
        except Exception:
            html = data.decode("utf-8", errors="replace")
        text = extract_text_from_html(html)

    # Strip the "Source:" prefix if extract_text_from_html added it; we return structured data
    text = re.sub(r"^Source:\s+\S+\n\n", "", text).strip()
    if len(text) < 80:
        raise ExtractionError("Extracted job description is too short. Try pasting the JD text instead.")

    return {
        "text": text,
        "source_url": resp.url or url,
        "content_type": content_type.split(";")[0].strip(),
        "truncated": len(text) >= MAX_TEXT_CHARS - 50,
    }
