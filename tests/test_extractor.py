import io

import pytest
from docx import Document

from app.extractor import (
    ExtractionError,
    extract_text_from_docx,
    extract_text_from_html,
    extract_text_from_txt,
    extract_text_from_upload,
)


def make_docx(texts):
    doc = Document()
    for t in texts:
        doc.add_paragraph(t)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_extract_text_from_txt_utf8():
    text = extract_text_from_txt("Hello résumé\n\nSkills: Python, SQL".encode("utf-8"))
    assert "Hello résumé" in text
    assert "Python" in text


def test_extract_text_from_txt_empty():
    with pytest.raises(ExtractionError):
        extract_text_from_txt(b"   ")


def test_extract_text_from_docx():
    data = make_docx(["Jane Doe", "Experience", "Built APIs in Python and FastAPI."])
    text = extract_text_from_docx(data)
    assert "Jane Doe" in text
    assert "FastAPI" in text


def test_extract_text_from_upload_unsupported():
    with pytest.raises(ExtractionError):
        extract_text_from_upload("resume.png", b"123")


def test_extract_text_from_upload_txt():
    text = extract_text_from_upload("resume.txt", b"This is my resume with enough content.")
    assert "my resume" in text


def test_extract_text_from_html_prefers_job_description_container():
    html = """
    <html><head><style>.x{color:red}</style><script>var a=1</script></head>
    <body>
      <nav>Home Jobs About Login</nav>
      <div class="job-description">
        <h1>Software Engineer</h1>
        <p>Responsibilities</p>
        <ul><li>Build APIs in Python</li><li>Work with AWS and Docker</li></ul>
        <p>Requirements</p>
        <ul><li>5+ years of experience</li><li>Knowledge of SQL</li></ul>
      </div>
      <footer>Copyright 2026</footer>
    </body></html>
    """
    text = extract_text_from_html(html)
    assert "Software Engineer" in text
    assert "Build APIs in Python" in text
    assert "5+ years of experience" in text
    assert "var a=1" not in text
    assert "Copyright 2026" not in text


def test_extract_text_from_html_too_little_content():
    html = "<html><body><nav>Login</nav><div>Hello</div></body></html>"
    with pytest.raises(ExtractionError):
        extract_text_from_html(html)
