import re
from collections import Counter
from typing import Dict, List, Tuple

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


# Curated skill/keyword dictionary (lowercase). Covers common tech + business terms.
SKILL_KEYWORDS = {
    # Programming languages
    "python", "java", "javascript", "typescript", "c++", "c#", "go", "golang", "ruby", "php", "swift", "kotlin",
    "scala", "rust", "sql", "r", "matlab", "shell", "bash",
    # Web / frameworks
    "react", "react.js", "next.js", "node", "node.js", "express", "django", "flask", "fastapi", "spring", "spring boot",
    "angular", "vue", "svelte", "html", "css", "sass", "tailwind", "rest", "restful", "graphql", "grpc",
    "microservices", "api", "apis",
    # Data / ML
    "machine learning", "deep learning", "nlp", "computer vision", "data analysis", "data science", "data engineering",
    "pandas", "numpy", "scikit-learn", "sklearn", "tensorflow", "pytorch", "keras", "spark", "hadoop", "airflow",
    "etl", "data pipeline", "data warehousing", "snowflake", "bigquery", "redshift", "dbt", "tableau", "power bi",
    "statistics", "a/b testing", "experimentation",
    # Cloud / DevOps
    "aws", "azure", "gcp", "google cloud", "docker", "kubernetes", "k8s", "terraform", "ansible", "ci/cd", "cicd",
    "jenkins", "github actions", "gitlab ci", "linux", "monitoring", "prometheus", "grafana",
    # Databases
    "postgresql", "postgres", "mysql", "mongodb", "redis", "elasticsearch", "dynamodb", "oracle", "sqlite",
    # Mobile / other
    "android", "ios", "react native", "flutter",
    # Product / business / general
    "product management", "project management", "agile", "scrum", "kanban", "jira", "confluence",
    "stakeholder management", "roadmap", "strategy", "user research", "ux", "ui", "figma",
    "prd", "go-to-market", "gtm", "analytics", "kpis", "okrs",
    "leadership", "mentoring",
    # Security / QA
    "security", "oauth", "authentication", "authorization", "testing", "unit testing", "integration testing",
    "tdd", "automation", "selenium", "cypress", "playwright",
    # Other common
    "git", "distributed systems", "system design", "performance", "scalability", "debugging",
}

# Multi-word skills need special matching
MULTI_WORD_SKILLS = sorted([s for s in SKILL_KEYWORDS if " " in s or "." in s or "+" in s or "#" in s], key=len, reverse=True)
SINGLE_WORD_SKILLS = {s for s in SKILL_KEYWORDS if s not in set(MULTI_WORD_SKILLS)}

STOPWORDS = {
    "a","an","the","and","or","but","if","then","else","when","at","by","for","with","about","against","between",
    "into","through","during","before","after","above","below","to","from","up","down","in","out","on","off","over",
    "under","again","further","then","once","here","there","why","how","all","each","few","more","most","other",
    "some","such","no","nor","not","only","own","same","so","than","too","very","can","will","just","should","now",
    "is","are","was","were","be","been","being","have","has","had","do","does","did","doing","would","could","might",
    "must","shall","may","you","your","yours","we","our","ours","they","them","their","i","me","my","he","she","it",
    "its","this","that","these","those","as","of","per","etc","eg","ie","within","across","via","using","use","used",
    "work","working","works","role","job","position","candidate","ability","strong","good","excellent","including",
    "include","includes","required","preferred","plus","nice","responsibilities","requirements","qualifications",
    "experience","years","year","team","teams","company","business","environment","knowledge","skills","skill",
    "looking","seeking","join","help","make","ensure","support","build","building","develop","development",
}

SECTION_PATTERNS = {
    "experience": r"\b(work experience|professional experience|experience|employment history|work history)\b",
    "education": r"\b(education|academic background|academics|qualifications)\b",
    "skills": r"\b(skills|technical skills|core competencies|competencies|technologies|tools)\b",
    "summary": r"\b(summary|professional summary|profile|objective|about me)\b",
    "projects": r"\b(projects|personal projects|project experience)\b",
    "certifications": r"\b(certifications|certificates|licenses)\b",
}

ACTION_VERBS = {
    "led","built","developed","designed","implemented","created","launched","managed","owned","delivered",
    "improved","increased","reduced","optimized","automated","analyzed","drove","collaborated","mentored",
    "architected","scaled","migrated","deployed","integrated","established","streamlined",
}


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").lower()).strip()


def _tokenize(text: str) -> List[str]:
    # keep tokens like c++, c#, node.js, ci/cd
    return re.findall(r"[a-zA-Z][a-zA-Z0-9\+\#\.\-/]{1,}", (text or "").lower())


def extract_skills(text: str) -> List[str]:
    norm = " " + _normalize(text) + " "
    found = set()

    # multi-word / special skills
    for skill in MULTI_WORD_SKILLS:
        pattern = r"(?<![a-z0-9])" + re.escape(skill.lower()) + r"(?![a-z0-9])"
        if re.search(pattern, norm):
            found.add(_canonical_skill(skill))

    tokens = set(_tokenize(text))
    # handle some common aliases
    alias_map = {
        "js": "javascript", "ts": "typescript", "py": "python", "golang": "go",
        "postgres": "postgresql", "k8s": "kubernetes", "sklearn": "scikit-learn",
        "nodejs": "node.js", "reactjs": "react", "nextjs": "next.js",
        "gcp": "google cloud",
    }
    for t in tokens:
        t_clean = t.strip(".")
        canonical = alias_map.get(t_clean, t_clean)
        if canonical in SINGLE_WORD_SKILLS:
            found.add(_canonical_skill(canonical))
        # also check original token form (e.g. c++)
        if t in SINGLE_WORD_SKILLS:
            found.add(_canonical_skill(t))

    # special cases for tokens that regex tokenization may split oddly
    if re.search(r"(?<![a-z])c\+\+(?![a-z])", norm):
        found.add("C++")
    if re.search(r"(?<![a-z])c#(?![a-z])", norm):
        found.add("C#")
    if re.search(r"\bci\s*/\s*cd\b|\bcicd\b", norm):
        found.add("CI/CD")
    if re.search(r"\bnode\.js\b", norm):
        found.add("Node.js")
    if re.search(r"\breact\.js\b", norm):
        found.add("React")
    if re.search(r"\bnext\.js\b", norm):
        found.add("Next.js")

    return sorted(found, key=lambda s: s.lower())


def _canonical_skill(skill: str) -> str:
    special = {
        "python":"Python","java":"Java","javascript":"JavaScript","typescript":"TypeScript","c++":"C++","c#":"C#",
        "go":"Go","golang":"Go","ruby":"Ruby","php":"PHP","swift":"Swift","kotlin":"Kotlin","scala":"Scala","rust":"Rust",
        "sql":"SQL","r":"R","html":"HTML","css":"CSS","aws":"AWS","gcp":"GCP","google cloud":"GCP","azure":"Azure",
        "api":"APIs","apis":"APIs","rest":"REST","restful":"REST","graphql":"GraphQL","grpc":"gRPC","ci/cd":"CI/CD","cicd":"CI/CD",
        "node":"Node.js","node.js":"Node.js","react":"React","react.js":"React","next.js":"Next.js","vue":"Vue",
        "angular":"Angular","django":"Django","flask":"Flask","fastapi":"FastAPI","spring boot":"Spring Boot",
        "postgresql":"PostgreSQL","postgres":"PostgreSQL","mysql":"MySQL","mongodb":"MongoDB","redis":"Redis",
        "elasticsearch":"Elasticsearch","dynamodb":"DynamoDB","docker":"Docker","kubernetes":"Kubernetes","k8s":"Kubernetes",
        "terraform":"Terraform","pandas":"Pandas","numpy":"NumPy","scikit-learn":"scikit-learn","sklearn":"scikit-learn",
        "tensorflow":"TensorFlow","pytorch":"PyTorch","machine learning":"Machine Learning","deep learning":"Deep Learning",
        "nlp":"NLP","a/b testing":"A/B Testing","power bi":"Power BI","nodejs":"Node.js","react native":"React Native",
        "git":"Git","jira":"Jira","figma":"Figma","kpis":"KPIs","okrs":"OKRs","prd":"PRD","ui":"UI","ux":"UX",
        "tdd":"TDD","ios":"iOS",
    }
    return special.get(skill.lower(), skill.upper() if len(skill) <= 3 else skill.title())


def extract_keywords(text: str, top_n: int = 30) -> List[str]:
    """Extract important keywords/phrases from JD or resume (beyond known skills)."""
    tokens = _tokenize(text)
    # unigrams
    words = [t.strip(".-") for t in tokens if len(t) > 2 and t.strip(".-") not in STOPWORDS and not t.isdigit()]
    counts = Counter(words)
    # bigrams
    bigrams = []
    for i in range(len(words) - 1):
        a, b = words[i], words[i+1]
        if a in STOPWORDS or b in STOPWORDS:
            continue
        bigrams.append(f"{a} {b}")
    bi_counts = Counter(bigrams)

    scored = {}
    for w, c in counts.items():
        scored[w] = c
    for bg, c in bi_counts.items():
        if c >= 2:
            scored[bg] = c * 2  # prefer meaningful repeated phrases
    # filter out skill-like tokens already captured separately? keep them; useful
    ranked = sorted(scored.items(), key=lambda x: (-x[1], -len(x[0]), x[0]))
    result = []
    seen = set()
    for k, _ in ranked:
        k_norm = k.lower()
        if k_norm in seen:
            continue
        # skip if it's a substring of an already selected longer phrase
        if any(k_norm in s and k_norm != s for s in seen):
            continue
        seen.add(k_norm)
        result.append(k_norm)
        if len(result) >= top_n:
            break
    return result


def detect_sections(text: str) -> Dict[str, bool]:
    lower = (text or "").lower()
    return {name: bool(re.search(pat, lower)) for name, pat in SECTION_PATTERNS.items()}


def extract_contact_info(text: str) -> Dict[str, bool]:
    t = text or ""
    email = bool(re.search(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", t))
    phone = bool(re.search(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}\b", t))
    linkedin = bool(re.search(r"linkedin\.com/in/", t.lower()))
    return {"email": email, "phone": phone, "linkedin": linkedin}


def estimate_years_experience(text: str) -> float:
    """Rough heuristic: look for explicit 'X years' or date ranges."""
    t = (text or "").lower()
    # explicit mentions
    explicit = re.findall(r"(\d{1,2})\+?\s*(?:\+)?\s*(?:years|yrs)", t)
    years = [int(x) for x in explicit if 0 < int(x) < 50]
    if years:
        # pick a plausible one (max but not absurd)
        return float(max(years))

    # date ranges like 2019 - 2023, 2019-present
    current_year = 2026
    ranges = []
    for m in re.finditer(r"\b(20\d{2}|19\d{2})\s*(?:-|–|to)\s*(20\d{2}|19\d{2}|present|current|now)\b", t):
        start = int(m.group(1))
        end_raw = m.group(2)
        end = current_year if end_raw in ("present", "current", "now") else int(end_raw)
        if 1980 <= start <= end <= current_year + 1:
            ranges.append((start, end))
    if not ranges:
        return 0.0
    # merge overlapping ranges
    ranges.sort()
    merged = []
    for s, e in ranges:
        if not merged or s > merged[-1][1]:
            merged.append([s, e])
        else:
            merged[-1][1] = max(merged[-1][1], e)
    total = sum(e - s for s, e in merged)
    return float(min(total, 40))


def compute_similarity(resume_text: str, jd_text: str) -> float:
    docs = [resume_text or "", jd_text or ""]
    if not any(docs):
        return 0.0
    try:
        vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=5000)
        tfidf = vectorizer.fit_transform(docs)
        sim = cosine_similarity(tfidf[0:1], tfidf[1:2])[0][0]
        return float(max(0.0, min(1.0, sim)))
    except Exception:
        return 0.0


def detect_seniority(jd_text: str) -> str:
    t = (jd_text or "").lower()
    if re.search(r"\b(principal|staff|lead|head|director|vp|vice president)\b", t):
        return "senior/lead"
    if re.search(r"\b(senior|sr\.?|iii)\b", t):
        return "senior"
    if re.search(r"\b(mid-level|mid level|ii|2-5 years|3-5 years)\b", t):
        return "mid-level"
    if re.search(r"\b(junior|jr\.?|entry.level|graduate|intern|0-2 years|1-2 years)\b", t):
        return "junior/entry"
    return "unspecified"


def _clamp(n: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, n))


def _score_label(score: int) -> str:
    if score >= 75:
        return "Strong Match"
    if score >= 50:
        return "Moderate Match"
    return "Weak Match"


def analyze_resume(resume_text: str, jd_text: str) -> dict:
    resume_text = (resume_text or "").strip()
    jd_text = (jd_text or "").strip()
    if not resume_text:
        raise ValueError("Resume text is empty.")
    if not jd_text:
        raise ValueError("Job description text is empty.")

    resume_skills = extract_skills(resume_text)
    jd_skills = extract_skills(jd_text)

    resume_skills_lower = {s.lower() for s in resume_skills}
    jd_skills_lower = {s.lower() for s in jd_skills}

    matched_skills = [s for s in jd_skills if s.lower() in resume_skills_lower]
    missing_skills = [s for s in jd_skills if s.lower() not in resume_skills_lower]
    extra_skills = [s for s in resume_skills if s.lower() not in jd_skills_lower]

    # keyword coverage (broader than skills)
    jd_keywords = extract_keywords(jd_text, top_n=35)
    resume_norm = _normalize(resume_text)
    resume_tokens = set(_tokenize(resume_text))
    matched_keywords = []
    missing_keywords = []
    for kw in jd_keywords:
        if " " in kw:
            present = kw in resume_norm
        else:
            present = kw in resume_tokens or kw in resume_norm
        if present:
            matched_keywords.append(kw)
        else:
            missing_keywords.append(kw)

    # If JD yielded no explicit skills, fall back to keywords as requirements
    if jd_skills:
        skill_coverage = len(matched_skills) / max(len(jd_skills), 1)
    else:
        skill_coverage = len(matched_keywords) / max(len(jd_keywords), 1) if jd_keywords else 0.5

    keyword_coverage = len(matched_keywords) / max(len(jd_keywords), 1) if jd_keywords else 0.5

    similarity = compute_similarity(resume_text, jd_text)  # 0-1
    sections = detect_sections(resume_text)
    contact = extract_contact_info(resume_text)
    years = estimate_years_experience(resume_text)
    seniority = detect_seniority(jd_text)

    # Quality signals
    word_count = len(re.findall(r"\S+", resume_text))
    has_metrics = bool(re.search(r"\b\d+(\.\d+)?%|\$\d|\b\d+\+?\s*(users|customers|clients|projects|teams|engineers|people)\b", resume_text.lower()))
    action_verb_count = sum(1 for v in ACTION_VERBS if re.search(rf"\b{re.escape(v)}\b", resume_text.lower()))

    section_score = (sum(1 for k in ["experience", "education", "skills"] if sections.get(k)) / 3) * 100
    contact_score = ((1 if contact["email"] else 0) + (1 if contact["phone"] else 0)) * 50
    length_score = 100.0
    if word_count < 120:
        length_score = 35.0
    elif word_count < 250:
        length_score = 65.0
    elif word_count > 2000:
        length_score = 75.0

    # Category scores
    skills_score = _clamp(skill_coverage * 100)
    keywords_score = _clamp((0.7 * keyword_coverage + 0.3 * similarity) * 100)
    experience_score = _clamp((0.55 * similarity + 0.25 * (1.0 if sections.get("experience") else 0.0) + 0.20 * min(action_verb_count / 6, 1.0)) * 100)
    education_score = 100.0 if sections.get("education") else 40.0
    if re.search(r"\b(bachelor|master|phd|b\.s\.|m\.s\.|mba|btech|mtech|degree)\b", resume_text.lower()):
        education_score = max(education_score, 80.0)
    ats_score = _clamp(0.4 * section_score + 0.2 * contact_score + 0.2 * length_score + 0.2 * (100 if has_metrics else 50))

    overall = _clamp(
        0.35 * skills_score +
        0.25 * keywords_score +
        0.20 * experience_score +
        0.10 * education_score +
        0.10 * ats_score
    )
    overall_int = int(round(overall))

    # Strengths / gaps / suggestions
    strengths = []
    gaps = []
    suggestions = []

    if skill_coverage >= 0.7 and jd_skills:
        strengths.append(f"Strong skill coverage: {len(matched_skills)}/{len(jd_skills)} JD skills found.")
    elif jd_skills:
        gaps.append(f"Missing {len(missing_skills)} key JD skills (e.g., {', '.join(missing_skills[:5])}).")
        suggestions.append({
            "priority": "high",
            "suggestion": f"Add or highlight missing JD-relevant skills where truthful: {', '.join(missing_skills[:8])}.",
        })

    if similarity >= 0.45:
        strengths.append("Resume content is well-aligned with the job description language.")
    else:
        gaps.append("Overall wording/experience alignment with the JD is limited.")
        suggestions.append({
            "priority": "high",
            "suggestion": "Mirror the JD's terminology in your experience bullets (where accurate) to improve relevance and ATS match.",
        })

    if sections.get("experience"):
        strengths.append("Experience section detected.")
    else:
        gaps.append("No clear Experience section detected.")
        suggestions.append({"priority": "high", "suggestion": "Add a clearly labeled 'Experience' section with role, company, dates, and impact bullets."})

    if sections.get("skills"):
        strengths.append("Skills section detected.")
    else:
        gaps.append("No clear Skills section detected.")
        suggestions.append({"priority": "medium", "suggestion": "Add a dedicated 'Skills' section listing relevant tools and technologies for quick scanning/ATS."})

    if sections.get("education"):
        strengths.append("Education section detected.")
    else:
        suggestions.append({"priority": "low", "suggestion": "Include an 'Education' section if applicable (degree, institution, year)."})

    if has_metrics:
        strengths.append("Resume includes quantified impact (metrics/percentages/numbers).")
    else:
        gaps.append("Few or no quantified achievements found.")
        suggestions.append({"priority": "high", "suggestion": "Quantify achievements (e.g., 'reduced latency by 30%', 'served 50k users') to demonstrate impact."})

    if contact["email"] and contact["phone"]:
        strengths.append("Contact information (email and phone) detected.")
    else:
        missing_contact = [k for k in ["email", "phone"] if not contact[k]]
        gaps.append(f"Missing contact info: {', '.join(missing_contact)}.")
        suggestions.append({"priority": "medium", "suggestion": f"Ensure your resume includes {' and '.join(missing_contact)} so recruiters can reach you."})

    if word_count < 120:
        suggestions.append({"priority": "high", "suggestion": "Resume appears very short; add detail on responsibilities, projects, and measurable outcomes."})
    elif word_count > 2000:
        suggestions.append({"priority": "low", "suggestion": "Resume is quite long; consider tightening to the most relevant 1-2 pages."})

    if missing_keywords:
        # Suggest top missing non-skill keywords that look meaningful
        missing_skill_lower = {s.lower() for s in missing_skills}
        important_missing = [k for k in missing_keywords if k not in missing_skill_lower][:8]
        if important_missing:
            suggestions.append({
                "priority": "medium",
                "suggestion": f"Consider weaving these JD keywords into your resume where relevant: {', '.join(important_missing)}.",
            })

    if not strengths:
        strengths.append("Resume was parsed successfully and can be improved with the suggestions below.")
    if not gaps:
        gaps.append("No major gaps detected based on the automated checks.")

    # de-dup suggestions by text
    seen_s = set()
    deduped = []
    for s in suggestions:
        key = s["suggestion"]
        if key in seen_s:
            continue
        seen_s.add(key)
        deduped.append(s)
    # sort by priority
    prio_order = {"high": 0, "medium": 1, "low": 2}
    deduped.sort(key=lambda x: prio_order.get(x.get("priority", "low"), 9))
    suggestions = deduped[:10]

    confidence = "high"
    notes = []
    if word_count < 120:
        confidence = "low"
        notes.append("Resume text is very short; results may be less reliable.")
    if len(jd_text.split()) < 60:
        confidence = "low" if confidence != "low" else confidence
        notes.append("Job description is very short; results may be less reliable.")
    if not jd_skills and not jd_keywords:
        confidence = "low"
        notes.append("Could not extract clear keywords from the job description.")
    if not notes:
        notes.append("Analysis based on keyword/skill coverage, text similarity, and resume structure heuristics.")

    return {
        "overall_score": overall_int,
        "match_label": _score_label(overall_int),
        "confidence": confidence,
        "notes": notes,
        "category_scores": {
            "skills_match": int(round(skills_score)),
            "experience_relevance": int(round(experience_score)),
            "education": int(round(education_score)),
            "keywords_ats": int(round(keywords_score)),
            "formatting_quality": int(round(ats_score)),
        },
        "skills": {
            "matched": matched_skills,
            "missing": missing_skills,
            "extra": extra_skills[:20],
            "jd_skill_count": len(jd_skills),
            "resume_skill_count": len(resume_skills),
        },
        "keywords": {
            "matched": matched_keywords[:25],
            "missing": missing_keywords[:25],
            "jd_top_keywords": jd_keywords[:25],
        },
        "resume_insights": {
            "word_count": word_count,
            "detected_sections": sections,
            "contact": contact,
            "estimated_years_experience": years,
            "has_quantified_metrics": has_metrics,
        },
        "jd_insights": {
            "word_count": len(re.findall(r"\S+", jd_text)),
            "detected_seniority": seniority,
            "top_skills": jd_skills[:25],
        },
        "strengths": strengths[:8],
        "gaps": gaps[:8],
        "suggestions": suggestions,
        "similarity_score": round(similarity * 100, 1),
    }
