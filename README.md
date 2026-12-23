# Resume Analyzer

A web app that analyzes a resume against a job description and produces a match score, skill gaps, and actionable suggestions.

- **v1 (local full-stack):** FastAPI backend + browser UI. Supports JD fetch/parsing on the server.
- **v2 (GitHub Pages):** fully client-side app in `docs/`. Runs entirely in the browser (no backend required).

## Live Demo (v2, GitHub Pages)
https://jnad95.github.io/resume-analyzer/

## Features
- **Two JD input modes:** paste job description text, or provide a job posting URL.
- **Two resume input modes:** upload PDF/DOCX/TXT, or paste resume text.
- **Analysis report:** overall match score, category breakdown (skills, experience relevance, keywords/ATS, education, formatting), matched/missing skills & keywords, strengths, gaps, and prioritized suggestions.
- **Resume Editor (v2):** edit extracted/pasted resume text, get a prioritized optimization plan with estimated score ceiling, click missing skills/keywords to add them, apply recommended fixes in one click, re-analyze the draft, copy text, reset to original, and download `resume-edited.txt`.
- **Resume Builder + Templates (v3/Phase 3):** build a resume from structured fields (or import/format existing text), choose from 10 professional templates, preview live, and export as PDF (print), HTML, or TXT.
- **Deterministic scoring:** keyword/skill coverage + text similarity + structure/quality heuristics (no API key/LLM).
- **Privacy:** v2 analyzes locally in your browser; v1 processes locally on your machine.

## v2 (GitHub Pages / static) — Recommended for quick use
**Path:** `docs/`

### Run locally
```bash
python3 -m http.server 8000 --directory docs
# open http://127.0.0.1:8000
```

### How it works
- PDF parsing: `pdf.js` (CDN)
- DOCX parsing: `mammoth.js` (CDN)
- Analysis: JavaScript port of the scoring heuristics
- JD URL fetch: tries direct browser fetch; if blocked by CORS, falls back to `r.jina.ai` reader for public pages. If a site blocks both, paste the JD text.

### v2 Resume Editor workflow
1. Analyze a resume against a JD.
2. Review the prioritized “Updates to reach highest possible match” plan and projected score.
3. Edit the draft directly, click missing skill/keyword chips, or click **Apply all recommended fixes**.
4. Click **Re-analyze draft** to refresh the score and recommendations.
5. **Download .txt** (or **Copy text**), then **Reset to original** if needed.

### Resume Builder / Formatter (Phase 3)
- **10 templates:** ATS Clean, Classic, Modern, Minimal, Executive, Compact, Two Column, Elegant, Tech, Professional.
- **Builder:** structured fields for basics, summary, skills, experience, education, projects, certifications; add/remove entries; autosaves locally in browser.
- **Formatter:** paste/import existing resume text and auto-fill builder fields (best-effort), then render in any template.
- **Exports:** Download PDF (browser print / Save as PDF), Download HTML, Download TXT, Copy text.
- **Analyzer integration:** “Send to analyzer” moves formatted text into the analyzer; “Import from analyzer draft” pulls analyzed/edited text into the builder.

### v2 limitations
- Some job posting URLs cannot be fetched from a browser due to CORS/login/paywalls; paste JD text in that case.
- URL fallback uses `r.jina.ai` (third-party reader) for CORS-blocked public pages; JD content is sent to that service only when fallback is used.
- PDF extraction depends on selectable text (scanned/image PDFs may not extract).
- The editor works with plain text and downloads `.txt`; rich DOCX/PDF export is not yet available.
- Applied fixes include placeholder contact/metric examples and additive skills/keywords; review and keep only truthful, accurate content. Projected scores are heuristic estimates, not guarantees.

## v1 (Local full-stack)
**Path:** `app/` + `static/`

### Setup & Run
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
# open http://127.0.0.1:8000
```

### API
- `GET /api/health` — health check
- `POST /api/extract-jd` — body: `{ "url": "https://..." }` -> extracted JD text
- `POST /api/analyze` — multipart form: `resume_file` (PDF/DOCX/TXT) or `resume_text`, plus `jd_text` or `jd_url`

## Run Tests (v1)
```bash
source .venv/bin/activate
pytest -q
```

## Project Structure
```text
app/                 # v1 FastAPI app, analyzer, extractors
static/              # v1 frontend (served by FastAPI)
docs/                # v2 static GitHub Pages app
tests/               # pytest tests (v1)
sample_data/         # sample resume/JD
.github/workflows/   # CI and Pages deploy
PRD.md               # product requirements (running doc)
```

## Deploy Notes
- **GitHub Pages:** hosts `docs/` (v2) via Actions workflow. No server needed.
- **v1 backend hosting:** use a Python host (Render/Fly/Railway). Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.

## Notes
- Scoring is heuristic guidance, not a hiring decision.
- Do not commit secrets; none are required.
