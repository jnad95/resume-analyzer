# PRD — Phase 3: Resume Builder, Templates & Formatter

## 1. Summary
Phase 3 turns Resume Analyzer from “analyze and tweak text” into a complete resume workflow: users can **build** a resume from structured inputs, **format** it using professional templates, **export** a polished PDF/text, and then **analyze** it against a JD to iterate.

**Status:** Planned → implemented in this phase (v2 static GitHub Pages app).  
**Owner:** Product/Engineering (solo).  
**Date:** 2026-12-24.

## 2. Problem
After Phase 2, users can see gaps and edit plain text, but they still struggle to:
- produce a clean, professional layout,
- restructure content into recruiter/ATS-friendly sections,
- maintain consistent formatting while iterating,
- export a ready-to-send resume.

## 3. Goals
- Let users build a resume from scratch with guided structured fields.
- Provide at least 10 best-in-class resume templates.
- Format any resume (built or imported) into a selected template with one click/preview.
- Export formatted resumes (PDF via print, HTML, TXT).
- Keep the workflow private, fast, and fully client-side (GitHub Pages compatible).

## 4. Non-Goals (this phase)
- User accounts/cloud sync (localStorage only).
- Server-side rendering or DOCX/PDF generation libraries requiring backend.
- AI writing that fabricates experience (user controls content; formatter only restructures/styles).
- Multi-page pagination engine with pixel-perfect PDF (browser print is used; templates are print-optimized).

## 5. Target Users / JTBD
- **Job seeker:** “I need a professional resume quickly.”
- **Career switcher:** “I need a template that highlights skills/projects.”
- **Experienced professional:** “I need an executive/compact layout that fits 1-2 pages.”
- **ATS-conscious applicant:** “I need a clean template that parses well.”

## 6. Assumptions (best-effort)
- Users have modern browsers (Chrome/Edge/Safari/Firefox latest).
- PDF export via browser Print > Save as PDF is acceptable (standard for static apps).
- “Best templates” means widely accepted, recruiter-friendly layouts: ATS Clean, Classic, Modern, Minimal, Executive, Compact, Two-Column, Elegant, Tech, Professional.
- Resume parsing from plain text is heuristic; users can correct fields before formatting.
- Data stays local (localStorage) unless user exports.

## 7. Product Requirements

### 7.1 Resume Builder (structured)
Fields (all editable, optional except name):
- **Basics:** full name, target title, email, phone, location, LinkedIn, website/portfolio.
- **Summary:** professional summary (textarea).
- **Skills:** comma/newline tags.
- **Experience:** repeating entries — role, company, location, start/end, bullets (one per line).
- **Education:** repeating entries — degree, field, school, location, start/end, details.
- **Projects:** repeating entries — name, link, bullets.
- **Certifications:** repeating entries — name, issuer, year.

UX:
- Add/remove/reorder-lite entries (add/remove; top-to-bottom order).
- Live preview updates on change.
- “Load sample” for demo.
- “Import from editor/text” parses plain text into fields (best-effort).
- “Clear builder” with confirmation.
- Autosave to localStorage; restore on load.

### 7.2 Templates (10)
| ID | Name | Best for | Style notes |
|---|---|---|---|
| ats | ATS Clean | ATS submissions | Single column, plain headings, no icons, high parseability |
| classic | Classic | Conservative roles | Serif headings, centered header, traditional rules |
| modern | Modern | General/professional | Sans, teal accent, clean spacing |
| minimal | Minimal | Design-conscious/simple | Lots of whitespace, thin rules, understated |
| executive | Executive | Senior/leadership | Strong header, serif, achievement-forward |
| compact | Compact | 1-page dense | Tighter spacing, efficient layout |
| twocolumn | Two Column | Skills-heavy roles | Sidebar for contact/skills/education |
| elegant | Elegant | Premium/professional | Refined typography, warm accent |
| tech | Tech | Engineering/product | Monospace labels, projects prominent |
| professional | Professional | Recruiter-friendly | Balanced blue accent, clear sections |

Template requirements:
- Render the same structured data.
- Responsive preview.
- Print-optimized CSS (`@media print`) for PDF export.
- Safe handling of empty sections (hide empty).

### 7.3 Resume Formatter
- Selecting a template formats the current builder data instantly (preview).
- “Format imported text”: parse pasted/uploaded resume text into structured fields, then render in chosen template.
- Section ordering defaults per template (e.g., Tech: Summary, Skills, Experience, Projects, Education).
- Normalization: trims whitespace, preserves bullet lines, formats dates as entered, joins contact items with separators appropriate to template.

### 7.4 Export
- **Download PDF:** opens print dialog for the formatted resume (Save as PDF). Print CSS isolates resume.
- **Download HTML:** standalone HTML with embedded template CSS.
- **Download TXT:** plain-text formatted resume.
- **Copy text:** copies plain-text version.
- Filename uses candidate name slug.

### 7.5 Integration with Analyzer
- “Send to Analyzer” copies formatted plain text into the analyzer resume textarea and scrolls to analyzer.
- “Import from Analyzer draft” pulls current editor/resume text into builder parser.
- After build, user can run existing JD analysis on generated text.

### 7.6 Quality/Accessibility
- Keyboard-accessible controls, labels, semantic headings.
- No fabricated content; placeholders clearly marked.
- Works offline after load (except CDN libs already used; templates require no new CDN).
- Mobile usable (stacked layout).

## 8. Success Metrics (heuristic)
- User can create a resume from scratch and export PDF in < 5 minutes.
- All 10 templates render without broken layout for sample and empty-field cases.
- Imported text populates >= contact/skills/experience sections for typical resumes.
- No console errors; analyzer still works.

## 9. Rollout / Risks
- **Risk:** Text-to-structure parsing imperfect. **Mitigation:** editable fields + preview; user confirms.
- **Risk:** Print/PDF varies by browser. **Mitigation:** print CSS, tested in Chrome; instructions.
- **Risk:** Large DOM/complex UI. **Mitigation:** simple vanilla JS, no framework.

## 10. Acceptance Criteria
- [ ] Builder form with all required sections and add/remove entries.
- [ ] 10 templates selectable with live preview.
- [ ] Formatter renders builder/imported data per template.
- [ ] Import from plain text populates builder best-effort.
- [ ] Export PDF (print), HTML, TXT, copy works.
- [ ] Send to Analyzer / Import from Analyzer works.
- [ ] Autosave/restore works.
- [ ] Responsive, no console errors, analyzer unaffected.
- [ ] Deployed on GitHub Pages.
