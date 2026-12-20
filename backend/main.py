"""PolyFile document-conversion API.

Endpoints
---------
GET  /health   -> service status and available engines
POST /convert  -> multipart form: file=<upload>, target_format=<pdf|docx|txt|png>[, page=<n>]

Every request works inside its own temporary directory, which is removed after
the response has been sent (or immediately if the conversion fails).
"""

from __future__ import annotations

import logging
import os
import shutil
import subprocess
import tempfile
import textwrap
from pathlib import Path

import pymupdf
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pypdf import PdfReader
from starlette.background import BackgroundTask

logger = logging.getLogger("polyfile")
logging.basicConfig(level=logging.INFO)

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_MB", "50")) * 1024 * 1024
CONVERSION_TIMEOUT_S = int(os.getenv("CONVERSION_TIMEOUT_S", "120"))
PNG_DPI = int(os.getenv("PNG_DPI", "150"))

MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain; charset=utf-8",
    "png": "image/png",
}

CONTENT_TYPE_TO_EXT = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
}

# source -> allowed targets
SUPPORTED = {
    "pdf": {"docx", "txt", "png"},
    "docx": {"pdf"},
    "txt": {"pdf"},
}

app = FastAPI(title="PolyFile Conversion API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def soffice_binary() -> str | None:
    return shutil.which("soffice") or shutil.which("libreoffice")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "libreoffice": soffice_binary() is not None,
        "conversions": {src: sorted(targets) for src, targets in SUPPORTED.items()},
    }


# --------------------------------------------------------------------------- #
# Conversion engines
# --------------------------------------------------------------------------- #


def pdf_to_docx(src: Path, out_dir: Path) -> Path:
    from pdf2docx import Converter

    out = out_dir / f"{src.stem}.docx"
    converter = Converter(str(src))
    try:
        converter.convert(str(out))
    finally:
        converter.close()
    return out


def libreoffice_to_pdf(src: Path, out_dir: Path) -> Path:
    binary = soffice_binary()
    if not binary:
        raise HTTPException(status_code=503, detail="LibreOffice is not installed on the server.")

    # A private profile per request lets several conversions run in parallel.
    profile = out_dir / "lo-profile"
    cmd = [
        binary,
        f"-env:UserInstallation={profile.as_uri()}",
        "--headless",
        "--norestore",
        "--convert-to",
        "pdf",
        "--outdir",
        str(out_dir),
        str(src),
    ]
    try:
        subprocess.run(cmd, check=True, capture_output=True, timeout=CONVERSION_TIMEOUT_S)
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(status_code=504, detail="LibreOffice conversion timed out.") from exc
    except subprocess.CalledProcessError as exc:
        logger.error("LibreOffice failed: %s", exc.stderr.decode(errors="ignore"))
        raise HTTPException(status_code=500, detail="LibreOffice could not convert this file.") from exc

    out = out_dir / f"{src.stem}.pdf"
    if not out.exists():
        raise HTTPException(status_code=500, detail="LibreOffice produced no output.")
    return out


def pdf_to_txt(src: Path, out_dir: Path) -> Path:
    out = out_dir / f"{src.stem}.txt"
    try:
        with pymupdf.open(src) as doc:
            text = "\n\f".join(page.get_text("text") for page in doc)
    except Exception:  # noqa: BLE001 - fall back to pypdf for odd PDFs
        logger.warning("PyMuPDF text extraction failed, falling back to pypdf", exc_info=True)
        reader = PdfReader(str(src))
        text = "\n\f".join((page.extract_text() or "") for page in reader.pages)
    out.write_text(text, encoding="utf-8", newline="\n")
    return out


def pdf_to_png(src: Path, out_dir: Path, page: int) -> Path:
    with pymupdf.open(src) as doc:
        if doc.page_count == 0:
            raise HTTPException(status_code=422, detail="The PDF has no pages.")
        if page < 1 or page > doc.page_count:
            raise HTTPException(
                status_code=422, detail=f"Page {page} is out of range (1-{doc.page_count})."
            )
        pix = doc[page - 1].get_pixmap(dpi=PNG_DPI)
        suffix = f"_p{page}" if doc.page_count > 1 else ""
        out = out_dir / f"{src.stem}{suffix}.png"
        pix.save(str(out))
    return out


def txt_to_pdf_fallback(src: Path, out_dir: Path) -> Path:
    """Plain-text PDF writer used when LibreOffice is unavailable."""
    out = out_dir / f"{src.stem}.pdf"
    text = src.read_text(encoding="utf-8", errors="replace")
    width, height, margin, font_size = 595, 842, 50, 10.5  # A4 in points
    line_height = font_size * 1.4
    max_chars = 95
    lines: list[str] = []
    for raw in text.splitlines() or [""]:
        lines.extend(textwrap.wrap(raw.expandtabs(4), max_chars, replace_whitespace=False) or [""])

    lines_per_page = int((height - 2 * margin) // line_height)
    with pymupdf.open() as doc:
        for start in range(0, max(len(lines), 1), lines_per_page):
            page = doc.new_page(width=width, height=height)
            y = margin + font_size
            for line in lines[start : start + lines_per_page]:
                page.insert_text((margin, y), line, fontname="cour", fontsize=font_size)
                y += line_height
        doc.save(str(out))
    return out


def txt_to_pdf(src: Path, out_dir: Path) -> Path:
    if soffice_binary():
        return libreoffice_to_pdf(src, out_dir)
    return txt_to_pdf_fallback(src, out_dir)


def run_conversion(src: Path, source_ext: str, target: str, out_dir: Path, page: int) -> Path:
    if source_ext == "pdf" and target == "docx":
        return pdf_to_docx(src, out_dir)
    if source_ext == "pdf" and target == "txt":
        return pdf_to_txt(src, out_dir)
    if source_ext == "pdf" and target == "png":
        return pdf_to_png(src, out_dir, page)
    if source_ext == "docx" and target == "pdf":
        return libreoffice_to_pdf(src, out_dir)
    if source_ext == "txt" and target == "pdf":
        return txt_to_pdf(src, out_dir)
    raise HTTPException(status_code=400, detail=f"Unsupported conversion: {source_ext} -> {target}")


# --------------------------------------------------------------------------- #
# HTTP layer
# --------------------------------------------------------------------------- #


def detect_extension(upload: UploadFile) -> str:
    name = upload.filename or ""
    ext = Path(name).suffix.lower().lstrip(".")
    if ext in SUPPORTED:
        return ext
    content_type = (upload.content_type or "").split(";")[0].strip()
    return CONTENT_TYPE_TO_EXT.get(content_type, ext)


def safe_stem(name: str | None) -> str:
    stem = Path(name or "upload").stem
    cleaned = "".join(c if c.isalnum() or c in "-_." else "_" for c in stem).strip("._")
    return cleaned or "upload"


async def save_upload(upload: UploadFile, dest: Path) -> None:
    written = 0
    with dest.open("wb") as fh:
        while chunk := await upload.read(1024 * 1024):
            written += len(chunk)
            if written > MAX_UPLOAD_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail=f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit.",
                )
            fh.write(chunk)
    if written == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")


@app.post("/convert")
async def convert(
    file: UploadFile = File(...),
    target_format: str = Form(...),
    page: int = Form(1),
) -> FileResponse:
    target = target_format.lower().strip().lstrip(".")
    source_ext = detect_extension(file)

    if source_ext not in SUPPORTED:
        raise HTTPException(status_code=400, detail=f"Unsupported source format: {source_ext or 'unknown'}")
    if target not in SUPPORTED[source_ext]:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot convert {source_ext} to {target}. Supported: {sorted(SUPPORTED[source_ext])}",
        )

    work_dir = Path(tempfile.mkdtemp(prefix="polyfile-"))
    try:
        in_dir = work_dir / "in"
        out_dir = work_dir / "out"
        in_dir.mkdir()
        out_dir.mkdir()

        src = in_dir / f"{safe_stem(file.filename)}.{source_ext}"
        await save_upload(file, src)

        result = await run_in_threadpool(run_conversion, src, source_ext, target, out_dir, page)
    except HTTPException:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise
    except Exception as exc:  # noqa: BLE001
        shutil.rmtree(work_dir, ignore_errors=True)
        logger.exception("Conversion %s -> %s failed", source_ext, target)
        raise HTTPException(status_code=500, detail=f"Conversion failed: {exc}") from exc
    finally:
        await file.close()

    # Temp directory is deleted once the response body has been streamed.
    return FileResponse(
        path=result,
        media_type=MEDIA_TYPES[target],
        filename=result.name,
        background=BackgroundTask(shutil.rmtree, work_dir, ignore_errors=True),
    )
