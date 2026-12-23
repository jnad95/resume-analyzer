import io

from fastapi.testclient import TestClient

from app.main import app
from app import extractor


client = TestClient(app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_index_serves_html():
    r = client.get("/")
    assert r.status_code == 200
    assert "Resume Analyzer" in r.text


def test_analyze_with_pasted_texts():
    resume = """
    Jane Doe jane@example.com 555-111-2222
    Skills: Python, FastAPI, SQL, Docker, AWS
    Experience: Software Engineer 2020-Present. Built APIs in Python and deployed on AWS using Docker. Improved latency by 30%.
    Education: B.S. Computer Science
    """
    jd = "Looking for a Python engineer with FastAPI, SQL, Docker, AWS experience. 3+ years. Bachelor's degree required."
    r = client.post("/api/analyze", data={"resume_text": resume, "jd_text": jd})
    assert r.status_code == 200
    data = r.json()
    assert "overall_score" in data
    assert data["overall_score"] >= 50
    assert data["input_meta"]["resume_source"] == "pasted_text"
    assert data["input_meta"]["jd_source"] == "pasted_text"


def test_analyze_with_resume_file_upload():
    resume = b"Jane Doe\njane@example.com\nSkills: Python, SQL\nExperience: Built data pipelines in Python. Reduced time by 20%.\nEducation: BS CS"
    jd = "Need Python developer with SQL and data pipeline experience."
    r = client.post(
        "/api/analyze",
        data={"jd_text": jd},
        files={"resume_file": ("resume.txt", io.BytesIO(resume), "text/plain")},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["input_meta"]["resume_source"].startswith("file:")
    assert data["overall_score"] >= 0


def test_analyze_missing_resume():
    r = client.post("/api/analyze", data={"jd_text": "Need a Python developer with 3 years experience."})
    assert r.status_code == 400
    assert "resume" in r.json()["detail"].lower()


def test_analyze_missing_jd():
    r = client.post("/api/analyze", data={"resume_text": "I am a Python developer with 5 years experience and many projects."})
    assert r.status_code == 400
    assert "job description" in r.json()["detail"].lower()


def test_analyze_with_jd_url(monkeypatch):
    def fake_fetch(url, timeout=12):
        return {
            "text": "We are hiring a Python developer. Requirements: Python, FastAPI, SQL, Docker, AWS. 3+ years experience. Build APIs.",
            "source_url": url,
            "content_type": "text/html",
            "truncated": False,
        }

    monkeypatch.setattr(extractor, "fetch_job_description_from_url", fake_fetch)
    # also patch the imported reference in main
    from app import main
    monkeypatch.setattr(main, "fetch_job_description_from_url", fake_fetch)

    resume = "Jane Doe\nSkills: Python, FastAPI, SQL, Docker\nExperience: 4 years building APIs in Python."
    r = client.post("/api/analyze", data={"resume_text": resume, "jd_url": "https://example.com/jobs/123"})
    assert r.status_code == 200
    data = r.json()
    assert data["input_meta"]["jd_source"] == "url"
    assert data["input_meta"]["jd_url"] == "https://example.com/jobs/123"
    assert data["overall_score"] >= 40


def test_extract_jd_endpoint(monkeypatch):
    def fake_fetch(url, timeout=12):
        return {
            "text": "Software Engineer role. Requirements: Python, React, SQL. Responsibilities: build web apps.",
            "source_url": url,
            "content_type": "text/html",
            "truncated": False,
        }

    from app import main
    monkeypatch.setattr(main, "fetch_job_description_from_url", fake_fetch)

    r = client.post("/api/extract-jd", json={"url": "https://example.com/job"})
    assert r.status_code == 200
    assert "Python" in r.json()["text"]


def test_extract_jd_bad_url():
    r = client.post("/api/extract-jd", json={"url": "not-a-url"})
    assert r.status_code == 400


def test_extract_jd_blocks_localhost():
    r = client.post("/api/extract-jd", json={"url": "http://127.0.0.1:8000/job"})
    assert r.status_code == 400
    assert "not allowed" in r.json()["detail"].lower()


def test_analyze_rejects_oversized_text():
    big = "A" * 130000
    r = client.post("/api/analyze", data={"resume_text": big, "jd_text": "Need python developer with enough text."})
    assert r.status_code == 400
    assert "too long" in r.json()["detail"].lower()
