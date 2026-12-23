# Resume Analyzer

A local web app that analyzes a resume against a job description and produces a match score, skill gaps, and actionable suggestions.

## Features
- **Two JD input modes:** paste job description text or provide a job posting URL (the app fetches and extracts the JD).
- **Two resume input modes:** upload a PDF/DOCX/TXT file or paste resume text.
- **Analysis report:** overall match score, category breakdown (skills, experience relevance, keywords/ATS, education, formatting), matched/missing skills & keywords, strengths, gaps, and prioritized suggestions.
- **Deterministic & local:** no API keys required; uses heuristic + TF-IDF similarity scoring.
- **Robust handling:** file type/size validation, URL validation, fetch timeouts, graceful errors.

## Tech Stack
- Backend: Python, FastAPI, Uvicorn
- Parsing: pypdf, python-docx, BeautifulSoup
- Scoring: scikit-learn (TF-IDF cosine similarity) + heuristics
- Frontend: Vanilla HTML/CSS/JS

## Project Structure
```
app/            # FastAPI app, analyzer, extractors
static/         # frontend (index.html, styles.css, app.js)
tests/          # pytest tests
sample_data/    # sample resume/JD for quick try
PRD.md          # product requirements (running doc)
```

## Setup & Run
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```
Open http://127.0.0.1:8000

## Run Tests
```bash
source .venv/bin/activate
pytest -q
```

## API
- `GET /api/health` — health check
- `POST /api/extract-jd` — body: `{ "url": "https://..." }` -> extracted JD text
- `POST /api/analyze` — multipart form:
  - `resume_file` (optional, PDF/DOCX/TXT) or `resume_text`
  - `jd_text` or `jd_url`

## Notes
- Scoring is heuristic-based (keyword/skill coverage + text similarity + structure signals). Treat it as guidance, not a hiring decision.
- No resume data is stored by the app.
- See `PRD.md` for requirements, use cases, and status.
