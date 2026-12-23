# Resume Analyzer — Product Requirements Document (PRD)

## 1. Overview
**Product:** Resume Analyzer  
**Owner:** Product/Engineering (solo build)  
**Status:** v1.0 implemented (running document)  
**Date:** 2026-12-22

Resume Analyzer is a web application that evaluates a candidate's resume against a target job description (JD). It helps candidates understand fit, identify gaps, and get actionable improvement suggestions.

## 2. Problem Statement
Candidates often apply to roles without understanding how well their resume matches the job requirements. Manual comparison is time-consuming and error-prone. Recruiters also benefit from a quick signal of fit.

## 3. Goals
- Allow users to analyze a resume against a job description quickly.
- Support JD input as **pasted text** or as a **URL** (fetch and extract JD automatically).
- Support resume input as **uploaded file** (PDF/DOCX/TXT) or **pasted text**.
- Provide a clear, actionable analysis report with a match score and recommendations.
- Work end-to-end locally with no mandatory external API keys.

## 4. Non-Goals (v1)
- User accounts/authentication.
- Persistent database/storage of resumes.
- LLM-powered rewriting (optional future enhancement).
- Multi-language deep NLP (basic English-focused heuristics).

## 5. Target Users & Use Cases

### Primary user: Job seeker
1. **Paste JD + upload resume PDF** → get match score and gaps.
2. **Paste JD URL + paste resume text** → app fetches JD and analyzes.
3. **Upload DOCX resume + JD URL** → works across formats.
4. **Iterate**: tweak resume based on suggestions and re-run analysis.

### Secondary user: Recruiter / career coach
5. Quickly screen a resume against a role's requirements.
6. Export/copy the analysis summary (via on-screen report).

### Edge/robustness cases
7. Invalid or unreachable URL → clear error message.
8. URL points to a page with little text → warning + best-effort extraction.
9. Unsupported/empty resume file → clear validation error.
10. Very short JD or resume → analysis still runs with low-confidence note.
11. Scanned/image PDF with no extractable text → informative error.
12. Large inputs → truncated safely with notice.

## 6. Functional Requirements

### 6.1 Inputs
- **Resume (one required):**
  - File upload: `.pdf`, `.docx`, `.txt` (max 5MB)
  - OR pasted plain text
- **Job Description (one required):**
  - Pasted plain text
  - OR URL (`http/https`) from which JD text is extracted

### 6.2 JD Extraction from URL
- Fetch page HTML with timeout and sane user-agent.
- Extract main textual content (strip nav/script/style).
- Return extracted text length and source URL; surface errors gracefully.

### 6.3 Analysis Engine
Produce a structured report containing:
- **Overall Match Score (0-100)** with label (Strong / Moderate / Weak).
- **Keyword & Skills Match:** matched keywords/skills found in both; missing important JD keywords.
- **Category Breakdown:** scores for Skills, Experience/Relevance, Education, Keywords/ATS.
- **Resume Insights:** detected sections, word count, contact info presence (email/phone), years-of-experience estimate.
- **JD Insights:** top required skills/keywords extracted, role seniority hints.
- **Strengths & Gaps:** bullet lists.
- **Actionable Suggestions:** prioritized recommendations (e.g., add missing skills, quantify impact, include keywords).
- **ATS Tips:** formatting/keyword hygiene reminders.

Scoring approach (deterministic, no external API):
- Extract keywords/skills via curated skill dictionary + noun/phrase heuristics.
- Compute keyword coverage (JD keywords present in resume).
- Compute text similarity (TF-IDF cosine similarity) between resume and JD.
- Section/quality signals (presence of experience/education/skills sections, measurable metrics, length).
- Weighted aggregate into overall score + category scores.

### 6.4 UI/UX
- Single-page web UI.
- Two input panels: Resume (upload or paste) and Job Description (paste or URL).
- "Analyze" button with loading state.
- Results dashboard: score ring/badge, category bars, matched/missing chips, suggestions list.
- Clear error/validation messages inline.
- Responsive layout (desktop/mobile).

### 6.5 API
- `POST /api/analyze` (multipart/form-data): accepts resume file/text + jd_text/jd_url. Returns JSON report.
- `POST /api/extract-jd` (JSON): `{ "url": "..." }` → `{ "text": "...", "source_url": "..." }`.
- `GET /api/health` health check.
- `GET /` serves the web UI.

## 7. Non-Functional Requirements
- Runs locally with `pip install -r requirements.txt` and a single start command.
- No secrets required.
- Analysis completes in < 5 seconds for typical inputs.
- Safe handling of untrusted input (file type/size checks, URL scheme validation, request timeouts).

## 8. Tech Stack
- **Backend:** Python 3, FastAPI, Uvicorn
- **Parsing:** pypdf (PDF), python-docx (DOCX)
- **Fetching/extraction:** requests, beautifulsoup4
- **Analysis:** scikit-learn (TF-IDF/cosine), regex/heuristics
- **Frontend:** Vanilla HTML/CSS/JS served as static files

## 9. Project Structure
```
resume-analyzer/
  PRD.md
  README.md
  requirements.txt
  app/
    main.py            # FastAPI app + endpoints
    analyzer.py        # analysis/scoring logic
    extractor.py       # resume/JD extraction utilities
  static/
    index.html
    styles.css
    app.js
  tests/
    test_analyzer.py
    test_extractor.py
    test_api.py
  sample_data/
    sample_resume.txt
    sample_jd.txt
```

## 10. Success Metrics (manual for v1)
- All 12 listed use cases pass.
- App starts and serves UI.
- API returns structured report for valid inputs and clear errors for invalid ones.
- Automated tests pass.

## 11. Release / Status Log
- [x] PRD created
- [x] Backend + analysis engine implemented
- [x] Frontend implemented
- [x] Tests added and passing
- [x] End-to-end manual verification completed
- [x] v2 static GitHub Pages deployment live (`https://jnad95.github.io/resume-analyzer/`)
- [x] v2 Resume Editor implemented (edit, prioritized fixes, click-to-add skills/keywords, re-analyze, copy, download `.txt`, reset)
- [ ] Future: rich PDF/DOCX export, draft autosave, diff view, LLM-powered suggestions, multi-resume comparison, auth/history
