from app.analyzer import analyze_resume, extract_skills, detect_sections, estimate_years_experience


def test_extract_skills_basic():
    text = "Experience with Python, React, Node.js, AWS, Docker, SQL and CI/CD. Built REST APIs."
    skills = [s.lower() for s in extract_skills(text)]
    assert "python" in skills
    assert "react" in skills
    assert "node.js" in skills
    assert "aws" in skills
    assert "docker" in skills
    assert "sql" in skills
    assert "ci/cd" in skills
    assert "rest" in skills or "apis" in skills


def test_detect_sections():
    text = "Summary\n...\nExperience\nWorked...\nEducation\nBS...\nSkills\nPython"
    sections = detect_sections(text)
    assert sections["summary"] is True
    assert sections["experience"] is True
    assert sections["education"] is True
    assert sections["skills"] is True


def test_estimate_years_experience():
    assert estimate_years_experience("Over 5 years of experience building software") == 5.0
    text = "Software Engineer 2019 - 2022\nSenior Engineer 2022 - Present"
    years = estimate_years_experience(text)
    assert 4 <= years <= 8


def test_analyze_resume_strong_match():
    resume = """
    Jane Doe
    jane@example.com | 555-111-2222
    Summary: Software engineer with 5 years of experience.
    Skills: Python, FastAPI, React, TypeScript, PostgreSQL, AWS, Docker, Kubernetes, CI/CD, REST APIs
    Experience:
    Senior Engineer 2021-Present
    - Built web applications using React and TypeScript serving 100k users.
    - Developed backend services in Python FastAPI and PostgreSQL.
    - Deployed on AWS with Docker and Kubernetes, reducing downtime by 30%.
    Education: B.S. Computer Science
    """
    jd = """
    Senior Full Stack Engineer
    Responsibilities:
    - Build web apps with React and TypeScript.
    - Develop backend services in Python (FastAPI) and Node.js.
    - Design REST APIs and work with PostgreSQL.
    - Deploy on AWS using Docker and Kubernetes.
    Requirements:
    - 5+ years of experience.
    - Python, TypeScript, React, PostgreSQL, AWS, Docker, Kubernetes.
    - Bachelor's degree in Computer Science.
    """
    report = analyze_resume(resume, jd)
    assert 0 <= report["overall_score"] <= 100
    assert report["overall_score"] >= 65
    assert report["match_label"] in {"Strong Match", "Moderate Match"}
    assert "Python" in report["skills"]["matched"]
    assert "React" in report["skills"]["matched"]
    assert report["resume_insights"]["contact"]["email"] is True
    assert report["category_scores"]["skills_match"] >= 60
    assert isinstance(report["suggestions"], list)


def test_analyze_resume_weak_match():
    resume = """
    John Smith
    john@example.com
    Experience: Cashier at grocery store 2020-2022. Handled customers and cash register.
    Education: High school diploma
    """
    jd = """
    Machine Learning Engineer
    Requirements: Python, TensorFlow, PyTorch, NLP, AWS, Docker, 3+ years ML experience, MSc in Computer Science.
    """
    report = analyze_resume(resume, jd)
    assert report["overall_score"] < 60
    assert len(report["skills"]["missing"]) > 0
    assert len(report["suggestions"]) > 0


def test_analyze_resume_empty_inputs():
    try:
        analyze_resume("", "some jd")
        assert False, "should have raised"
    except ValueError:
        pass
    try:
        analyze_resume("some resume", "")
        assert False, "should have raised"
    except ValueError:
        pass
