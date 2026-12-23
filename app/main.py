import os
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .analyzer import analyze_resume
from .extractor import (
    ExtractionError,
    extract_text_from_upload,
    fetch_job_description_from_url,
)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC_DIR = os.path.join(BASE_DIR, "static")

app = FastAPI(title="Resume Analyzer", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_TEXT_INPUT_CHARS = 120_000


class JDUrlRequest(BaseModel):
    url: str


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/extract-jd")
def extract_jd(payload: JDUrlRequest):
    try:
        result = fetch_job_description_from_url(payload.url)
        return result
    except ExtractionError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Unexpected error: {e}")


def _read_resume(resume_file: Optional[UploadFile], resume_text: Optional[str]) -> tuple[str, str]:
    resume_text = (resume_text or "").strip()
    if resume_file and resume_file.filename:
        data = resume_file.file.read()
        if len(data) > MAX_UPLOAD_BYTES:
            raise ExtractionError("Resume file is too large. Maximum size is 5MB.")
        text = extract_text_from_upload(resume_file.filename, data)
        return text, f"file:{resume_file.filename}"
    if resume_text:
        if len(resume_text) > MAX_TEXT_INPUT_CHARS:
            raise ExtractionError("Pasted resume text is too long. Please shorten it and try again.")
        if len(resume_text) < 30:
            raise ExtractionError("Pasted resume text is too short. Please provide more detail.")
        return resume_text, "pasted_text"
    raise ExtractionError("Please provide a resume (upload a file or paste resume text).")


def _read_jd(jd_url: Optional[str], jd_text: Optional[str]) -> tuple[str, dict]:
    jd_text = (jd_text or "").strip()
    jd_url = (jd_url or "").strip()
    meta = {"source": None}
    if jd_text:
        if len(jd_text) > MAX_TEXT_INPUT_CHARS:
            raise ExtractionError("Job description text is too long. Please shorten it and try again.")
        if len(jd_text) < 30:
            raise ExtractionError("Job description text is too short. Please provide more detail.")
        meta["source"] = "pasted_text"
        return jd_text, meta
    if jd_url:
        result = fetch_job_description_from_url(jd_url)
        meta["source"] = "url"
        meta["url"] = result.get("source_url", jd_url)
        meta["content_type"] = result.get("content_type")
        meta["truncated"] = result.get("truncated", False)
        return result["text"], meta
    raise ExtractionError("Please provide a job description (paste text or provide a URL).")


@app.post("/api/analyze")
async def analyze(
    request: Request,
    resume_file: Optional[UploadFile] = File(default=None),
    resume_text: Optional[str] = Form(default=None),
    jd_text: Optional[str] = Form(default=None),
    jd_url: Optional[str] = Form(default=None),
):
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > MAX_UPLOAD_BYTES + 200_000:
        raise HTTPException(status_code=413, detail="Request is too large.")
    try:
        resolved_resume_text, resume_source = _read_resume(resume_file, resume_text)
        resolved_jd_text, jd_meta = _read_jd(jd_url, jd_text)

        report = analyze_resume(resolved_resume_text, resolved_jd_text)
        report["input_meta"] = {
            "resume_source": resume_source,
            "jd_source": jd_meta.get("source"),
            "jd_url": jd_meta.get("url"),
            "jd_truncated": jd_meta.get("truncated", False),
        }
        return JSONResponse(content=report)
    except ExtractionError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Unexpected error: {e}")


# Static frontend
if os.path.isdir(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index():
    index_path = os.path.join(STATIC_DIR, "index.html")
    if not os.path.exists(index_path):
        return {"message": "Resume Analyzer API is running. Frontend not found."}
    return FileResponse(index_path)
