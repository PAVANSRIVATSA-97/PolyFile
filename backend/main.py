"""PolyFile document-conversion API.

Endpoints (all POSTs take multipart/form-data and return the result as an attachment)
-----------------------------------------------------------------------------------
GET  /health        -> service status, available engines, supported conversions & tools
POST /convert       -> file | files[], target_format[, page][, all_pages]
POST /pdf/merge     -> files[] (2+ PDFs, merged in upload order)
POST /pdf/split     -> file, ranges ("1-3, 5"), mode ("range" | "all")
POST /pdf/compress  -> file, level ("low" | "balanced" | "strong")
POST /pdf/rotate    -> file, angle (90 | 180 | 270)[, pages]
POST /pdf/remove-pages -> file, pages ("2, 5-7")
POST /pdf/unlock    -> file[, password]
POST /pdf/page-numbers -> file, position ("bottom-center" ...), format ("n" | "page-n" | "n-of-total" | "page-n-of-total")
POST /pdf/crop      -> file, mode ("auto" | "margins")[, top, right, bottom, left (percent of the page)]
POST /pdf/sign      -> file, mode ("draw" | "type"), strokes (JSON [[[x, y], ...], ...]) | text,
                       pages ("last" | "first" | "all" | <n>), position ("bottom-right" ... | "custom"),
                       color ("black" | "blue")[, width (px = PDF points, 10-5000; the signature keeps its
                       own shape, shrunk to fit the page) | size (0.08-0.9 of the page width)]
                       [, x, y (custom: centre, 0-1)]
                       [, placements (custom: JSON [{"page": n, "x": 0-1, "y": 0-1, "width": px | "size": 0.08-0.9}, ...];
                       replaces pages/x/y, one signature per entry, pages may repeat)]
POST /pdf/preview   -> file, page (<n> | "first" | "last" | "all") -> PNG; X-Page-Number/-Count/-Width/-Height headers

Errors are JSON ``{"detail": "<message>"}``: 400 bad input, 413 too large,
422 bad page range / page number, 503 missing system tool.

Every request works inside its own ``polyfile-*`` temporary directory, which is
removed after the response has been sent (or immediately if the request fails).
"""

from __future__ import annotations

import logging
import os
import shutil
import tempfile
import unicodedata
from collections.abc import Awaitable, Callable
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.background import BackgroundTask

import pdf_tools as tools
from pdf_tools import ToolError

logger = logging.getLogger("polyfile")
logging.basicConfig(level=logging.INFO)

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "50"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
MAX_FILES = int(os.getenv("MAX_FILES", "100"))

MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "txt": "text/plain; charset=utf-8",
    "png": "image/png",
    "jpg": "image/jpeg",
    "zip": "application/zip",
}

CONTENT_TYPE_TO_EXT = {
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.ms-powerpoint": "ppt",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
    "application/vnd.ms-excel": "xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "text/html": "html",
    "text/plain": "txt",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}

IMAGE_EXTS = {"jpg", "jpeg", "png", "webp"}
OFFICE_EXTS = {"doc", "docx", "ppt", "pptx", "xls", "xlsx", "html", "htm"}
PDF_TARGETS = {"docx", "txt", "png", "jpg", "pptx", "xlsx", "pdfa"}

# source -> allowed targets
SUPPORTED: dict[str, set[str]] = {
    "pdf": PDF_TARGETS,
    **{ext: {"pdf"} for ext in sorted(OFFICE_EXTS | {"txt"} | IMAGE_EXTS)},
}

TARGET_ALIASES = {"jpeg": "jpg", "pdf/a": "pdfa", "pdf-a": "pdfa", "pdf_a": "pdfa"}

TOOLS = {
    "merge": "/pdf/merge",
    "split": "/pdf/split",
    "compress": "/pdf/compress",
    "rotate": "/pdf/rotate",
    "remove-pages": "/pdf/remove-pages",
    "unlock": "/pdf/unlock",
    "page-numbers": "/pdf/page-numbers",
    "crop": "/pdf/crop",
    "sign": "/pdf/sign",
}

app = FastAPI(title="PolyFile Conversion API", version="2.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# --------------------------------------------------------------------------- #
# Error handling: always {"detail": "<string>"}
# --------------------------------------------------------------------------- #


@app.exception_handler(ToolError)
async def tool_error_handler(_: Request, exc: ToolError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    first = errors[0] if errors else {}
    field = str((first.get("loc") or ["", "input"])[-1])
    if first.get("type") == "missing":
        message = "Please attach a file." if field in {"file", "files"} else f"Missing required field '{field}'."
    else:
        message = f"Invalid value for '{field}'."
    return JSONResponse(status_code=400, content={"detail": message})


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "libreoffice": tools.soffice_binary() is not None,
        "ghostscript": tools.ghostscript_binary() is not None,
        "conversions": {src: sorted(targets) for src, targets in SUPPORTED.items()},
        "tools": TOOLS,
        "max_upload_mb": MAX_UPLOAD_MB,
    }


# --------------------------------------------------------------------------- #
# Upload / response helpers
# --------------------------------------------------------------------------- #


def detect_extension(upload: UploadFile) -> str:
    ext = Path(upload.filename or "").suffix.lower().lstrip(".")
    if ext in SUPPORTED:
        return ext
    content_type = (upload.content_type or "").split(";")[0].strip().lower()
    return CONTENT_TYPE_TO_EXT.get(content_type, ext)


def safe_stem(name: str | None) -> str:
    stem = Path(name or "upload").stem
    cleaned = "".join(c if c.isalnum() or c in "-_." else "_" for c in stem).strip("._")
    return cleaned[:120] or "upload"


def content_disposition(filename: str) -> str:
    """``attachment; filename="ascii"`` plus an RFC 5987 UTF-8 variant for non-ASCII names."""
    ascii_name = unicodedata.normalize("NFKD", filename).encode("ascii", "ignore").decode()
    ascii_name = "".join(c if c.isalnum() or c in "-_." else "_" for c in ascii_name) or "download"
    if not Path(ascii_name).stem.strip("._"):
        ascii_name = "download" + Path(filename).suffix
    header = f'attachment; filename="{ascii_name}"'
    if ascii_name != filename:
        header += f"; filename*=UTF-8''{quote(filename)}"
    return header


async def save_upload(upload: UploadFile, dest: Path) -> None:
    written = 0
    with dest.open("wb") as fh:
        while chunk := await upload.read(1024 * 1024):
            written += len(chunk)
            if written > MAX_UPLOAD_BYTES:
                raise ToolError(413, f"{upload.filename or 'The file'} is larger than the {MAX_UPLOAD_MB} MB limit.")
            fh.write(chunk)
    if written == 0:
        raise ToolError(400, f"{upload.filename or 'The uploaded file'} is empty.")


async def save_uploads(uploads: list[UploadFile], in_dir: Path, exts: list[str]) -> list[Path]:
    paths: list[Path] = []
    for index, (upload, ext) in enumerate(zip(uploads, exts, strict=True)):
        # Index prefix keeps duplicate names apart and preserves order.
        dest = in_dir / f"{index:03d}" / f"{safe_stem(upload.filename)}.{ext}"
        dest.parent.mkdir()
        await save_upload(upload, dest)
        paths.append(dest)
    return paths


Result = Path | tuple[Path, dict[str, str]]


async def run_job(uploads: list[UploadFile], job: Callable[[Path], Awaitable[Result]], what: str) -> FileResponse:
    """Run ``job(work_dir)`` in a fresh temp dir and stream back the file it returns.

    The temp dir is deleted after the response is sent, or immediately on error.
    """
    work_dir = Path(tempfile.mkdtemp(prefix="polyfile-"))
    try:
        result = await job(work_dir)
    except (ToolError, HTTPException):
        shutil.rmtree(work_dir, ignore_errors=True)
        raise
    except Exception as exc:  # noqa: BLE001
        shutil.rmtree(work_dir, ignore_errors=True)
        logger.exception("%s failed", what)
        raise ToolError(500, f"Something went wrong while processing this file ({what}).") from exc
    finally:
        for upload in uploads:
            await upload.close()

    path, extra_headers = result if isinstance(result, tuple) else (result, {})
    ext = path.suffix.lower().lstrip(".")
    return FileResponse(
        path=path,
        media_type=MEDIA_TYPES.get(ext, "application/octet-stream"),
        headers={"Content-Disposition": content_disposition(path.name), **extra_headers},
        background=BackgroundTask(shutil.rmtree, work_dir, ignore_errors=True),
    )


def make_dirs(work_dir: Path) -> tuple[Path, Path]:
    in_dir, out_dir = work_dir / "in", work_dir / "out"
    in_dir.mkdir()
    out_dir.mkdir()
    return in_dir, out_dir


def require_pdf(upload: UploadFile | None) -> UploadFile:
    if upload is None:
        raise ToolError(400, "Please attach a PDF file.")
    if detect_extension(upload) != "pdf":
        raise ToolError(400, f"{upload.filename or 'This file'} isn't a PDF. Please choose a PDF file.")
    return upload


def page_list(spec: str | None, count: int) -> list[int] | None:
    """Parse an optional range string; ``None``/blank means "all pages"."""
    if spec is None or not spec.strip():
        return None
    return tools.expand_ranges(tools.parse_page_ranges(spec, count))


def _bool_flag(value: str | bool | None) -> bool:
    if isinstance(value, bool):
        return value
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


def _label(ext: str) -> str:
    return ext.upper()


# --------------------------------------------------------------------------- #
# /convert
# --------------------------------------------------------------------------- #


def run_conversion(src: Path, source_ext: str, target: str, out_dir: Path, page: int, all_pages: bool) -> Path:
    if source_ext == "pdf":
        tools.pdf_page_count(src)  # validates: readable, not encrypted, has pages
        if target == "docx":
            return tools.pdf_to_docx(src, out_dir)
        if target == "txt":
            return tools.pdf_to_txt(src, out_dir)
        if target in {"png", "jpg"}:
            if all_pages:
                return tools.pdf_to_images_zip(src, out_dir, target)
            return tools.pdf_to_image(src, out_dir, page, target)
        if target == "pptx":
            return tools.pdf_to_pptx(src, out_dir)
        if target == "xlsx":
            return tools.pdf_to_xlsx(src, out_dir)
        if target == "pdfa":
            return tools.pdf_to_pdfa(src, out_dir / f"{src.stem}_pdfa.pdf")
    if source_ext == "txt" and target == "pdf":
        return tools.txt_to_pdf(src, out_dir)
    if source_ext in OFFICE_EXTS and target == "pdf":
        return tools.libreoffice_to_pdf(src, out_dir)
    raise ToolError(400, f"Cannot convert {_label(source_ext)} to {_label(target)}.")


@app.post("/convert")
async def convert(
    file: UploadFile | None = File(None),
    files: list[UploadFile] | None = File(None),
    target_format: str = Form(...),
    page: int = Form(1),
    all_pages: str = Form("false"),
) -> FileResponse:
    uploads = ([file] if file is not None else []) + list(files or [])
    target = target_format.lower().strip().lstrip(".")
    target = TARGET_ALIASES.get(target, target)

    async def job(work_dir: Path) -> Path:
        if not uploads:
            raise ToolError(400, "Please attach a file.")
        if len(uploads) > MAX_FILES:
            raise ToolError(400, f"Too many files \u2014 the limit is {MAX_FILES}.")
        exts = [detect_extension(u) for u in uploads]

        source_ext = exts[0]
        if source_ext not in SUPPORTED:
            raise ToolError(400, f"{_label(source_ext) if source_ext else 'This file type'} isn't supported.")
        if target not in SUPPORTED[source_ext]:
            src_label = _label(source_ext)
            options = ", ".join(_label(t) for t in sorted(SUPPORTED[source_ext]))
            raise ToolError(
                400, f"Cannot convert {src_label} to {_label(target)}. {src_label} can be converted to: {options}."
            )

        in_dir, out_dir = make_dirs(work_dir)

        if source_ext in IMAGE_EXTS:
            if any(e not in IMAGE_EXTS for e in exts):
                raise ToolError(400, "All files must be images (JPG, PNG or WebP) to combine them into one PDF.")
            paths = await save_uploads(uploads, in_dir, exts)
            out = out_dir / f"{paths[0].stem}.pdf"
            return await run_in_threadpool(tools.images_to_pdf, paths, out)

        if len(uploads) > 1:
            raise ToolError(400, f"Please send one {_label(source_ext)} file at a time for this conversion.")
        (src,) = await save_uploads(uploads, in_dir, exts)
        return await run_in_threadpool(
            run_conversion, src, source_ext, target, out_dir, page, _bool_flag(all_pages)
        )

    return await run_job(uploads, job, f"convert {target}")


# --------------------------------------------------------------------------- #
# /pdf/* tools
# --------------------------------------------------------------------------- #


@app.post("/pdf/merge")
async def pdf_merge(files: list[UploadFile] | None = File(None)) -> FileResponse:
    uploads = list(files or [])

    async def job(work_dir: Path) -> Path:
        if len(uploads) < 2:
            raise ToolError(400, "Choose at least 2 PDF files to merge.")
        if len(uploads) > MAX_FILES:
            raise ToolError(400, f"Too many files \u2014 the limit is {MAX_FILES}.")
        for upload in uploads:
            require_pdf(upload)
        in_dir, out_dir = make_dirs(work_dir)
        paths = await save_uploads(uploads, in_dir, ["pdf"] * len(uploads))
        for p in paths:
            await run_in_threadpool(tools.pdf_page_count, p)
        out = out_dir / f"{paths[0].stem}_merged.pdf"
        return await run_in_threadpool(tools.merge_pdfs, paths, out)

    return await run_job(uploads, job, "merge")


@app.post("/pdf/split")
async def pdf_split(
    file: UploadFile | None = File(None),
    ranges: str | None = Form(None),
    mode: str = Form("range"),
) -> FileResponse:
    uploads = [file] if file is not None else []
    mode_key = (mode or "range").strip().lower()

    async def job(work_dir: Path) -> Path:
        upload = require_pdf(file)
        if mode_key not in {"range", "all"}:
            raise ToolError(400, 'Split mode must be "range" or "all".')
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        count = await run_in_threadpool(tools.pdf_page_count, src)

        if mode_key == "all":
            pages = page_list(ranges, count) or list(range(1, count + 1))
            out = out_dir / f"{src.stem}_pages.zip"
            return await run_in_threadpool(tools.split_to_zip, src, pages, src.stem, out)

        if ranges is None or not ranges.strip():
            raise ToolError(422, "Enter the pages you want, for example 1-3, 5.")
        parsed = tools.parse_page_ranges(ranges, count)
        out = out_dir / f"{src.stem}_pages_{tools.ranges_label(parsed)}.pdf"
        return await run_in_threadpool(tools.extract_pages, src, tools.expand_ranges(parsed), out)

    return await run_job(uploads, job, "split")


@app.post("/pdf/compress")
async def pdf_compress(file: UploadFile | None = File(None), level: str = Form("balanced")) -> FileResponse:
    uploads = [file] if file is not None else []
    level_key = (level or "balanced").strip().lower()

    async def job(work_dir: Path) -> Result:
        upload = require_pdf(file)
        if level_key not in tools.GS_LEVELS:
            raise ToolError(400, 'Compression level must be "low", "balanced" or "strong".')
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        await run_in_threadpool(tools.pdf_page_count, src)
        out, engine = await run_in_threadpool(
            tools.compress_pdf, src, level_key, out_dir / f"{src.stem}_compressed.pdf"
        )
        return out, {
            "X-Original-Size": str(src.stat().st_size),
            "X-Compressed-Size": str(out.stat().st_size),
            "X-Compression-Engine": engine,
        }

    return await run_job(uploads, job, "compress")


@app.post("/pdf/rotate")
async def pdf_rotate(
    file: UploadFile | None = File(None),
    angle: int = Form(...),
    pages: str | None = Form(None),
) -> FileResponse:
    uploads = [file] if file is not None else []

    async def job(work_dir: Path) -> Path:
        upload = require_pdf(file)
        if angle not in {90, 180, 270}:
            raise ToolError(400, "Rotation angle must be 90, 180 or 270 degrees.")
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        count = await run_in_threadpool(tools.pdf_page_count, src)
        selected = page_list(pages, count)
        out = out_dir / f"{src.stem}_rotated.pdf"
        return await run_in_threadpool(tools.rotate_pdf, src, angle, selected, out)

    return await run_job(uploads, job, "rotate")


@app.post("/pdf/remove-pages")
async def pdf_remove_pages(file: UploadFile | None = File(None), pages: str | None = Form(None)) -> FileResponse:
    uploads = [file] if file is not None else []

    async def job(work_dir: Path) -> Path:
        upload = require_pdf(file)
        if pages is None or not pages.strip():
            raise ToolError(422, "Enter the pages to remove, for example 2, 5-7.")
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        count = await run_in_threadpool(tools.pdf_page_count, src)
        selected = tools.expand_ranges(tools.parse_page_ranges(pages, count))
        out = out_dir / f"{src.stem}_pages_removed.pdf"
        return await run_in_threadpool(tools.remove_pages, src, selected, count, out)

    return await run_job(uploads, job, "remove pages")


@app.post("/pdf/unlock")
async def pdf_unlock(file: UploadFile | None = File(None), password: str = Form("")) -> FileResponse:
    uploads = [file] if file is not None else []

    async def job(work_dir: Path) -> Path:
        upload = require_pdf(file)
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        # No pdf_page_count() here: it rejects password-protected files, which is the whole point.
        out = out_dir / f"{src.stem}_unlocked.pdf"
        return await run_in_threadpool(tools.unlock_pdf, src, password or "", out)

    return await run_job(uploads, job, "unlock")


@app.post("/pdf/page-numbers")
async def pdf_page_numbers(
    file: UploadFile | None = File(None),
    position: str = Form("bottom-center"),
    format: str = Form("n"),  # noqa: A002 - public form field name
) -> FileResponse:
    uploads = [file] if file is not None else []
    position_key = (position or "").strip().lower()
    format_key = (format or "").strip().lower()

    async def job(work_dir: Path) -> Path:
        upload = require_pdf(file)
        if position_key not in tools.NUMBER_POSITIONS:
            raise ToolError(400, "Position must be top or bottom, and left, center or right.")
        if format_key not in tools.NUMBER_FORMATS:
            raise ToolError(400, 'Format must be "n", "page-n", "n-of-total" or "page-n-of-total".')
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        await run_in_threadpool(tools.pdf_page_count, src)
        out = out_dir / f"{src.stem}_numbered.pdf"
        return await run_in_threadpool(tools.add_page_numbers, src, position_key, format_key, out)

    return await run_job(uploads, job, "page numbers")


MAX_CROP_PERCENT = 45.0


@app.post("/pdf/crop")
async def pdf_crop(
    file: UploadFile | None = File(None),
    mode: str = Form("auto"),
    top: float = Form(0),
    right: float = Form(0),
    bottom: float = Form(0),
    left: float = Form(0),
) -> FileResponse:
    uploads = [file] if file is not None else []
    mode_key = (mode or "auto").strip().lower()

    async def job(work_dir: Path) -> Path:
        upload = require_pdf(file)
        if mode_key not in {"auto", "margins"}:
            raise ToolError(400, 'Crop mode must be "auto" or "margins".')
        edges = (top, right, bottom, left)
        if mode_key == "margins":
            if any(not (0 <= e <= MAX_CROP_PERCENT) for e in edges):
                raise ToolError(422, f"Each edge can be trimmed by 0 to {MAX_CROP_PERCENT:g}% of the page.")
            if all(e == 0 for e in edges):
                raise ToolError(422, "Enter how much to trim from at least one edge.")
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        await run_in_threadpool(tools.pdf_page_count, src)
        out = out_dir / f"{src.stem}_cropped.pdf"
        fractions = tuple(e / 100 for e in edges)
        return await run_in_threadpool(tools.crop_pdf, src, mode_key, fractions, out)

    return await run_job(uploads, job, "crop")


MAX_SIGNATURE_TEXT = 60


@app.post("/pdf/sign")
async def pdf_sign(
    file: UploadFile | None = File(None),
    mode: str = Form("draw"),
    strokes: str | None = Form(None),
    text: str | None = Form(None),
    pages: str = Form("last"),
    position: str = Form("bottom-right"),
    color: str = Form("black"),
    size: float = Form(tools.SIGN_SIZE_DEFAULT),
    width: float | None = Form(None),
    x: float | None = Form(None),
    y: float | None = Form(None),
    placements: str | None = Form(None),
) -> FileResponse:
    uploads = [file] if file is not None else []
    mode_key = (mode or "draw").strip().lower()
    position_key = (position or "").strip().lower()
    color_key = (color or "").strip().lower()

    async def job(work_dir: Path) -> Path:
        upload = require_pdf(file)
        if mode_key not in {"draw", "type"}:
            raise ToolError(400, 'Signature mode must be "draw" or "type".')
        if position_key not in tools.SIGN_POSITIONS and position_key != "custom":
            raise ToolError(400, 'Position must be bottom-left, bottom-center, bottom-right or "custom".')
        if color_key not in tools.SIGN_COLORS:
            raise ToolError(400, 'Colour must be "black" or "blue".')
        if not (tools.SIGN_SIZE_MIN <= size <= tools.SIGN_SIZE_MAX):
            raise ToolError(
                422,
                f"Signature size must be {tools.SIGN_SIZE_MIN:g} to {tools.SIGN_SIZE_MAX:g} of the page width.",
            )
        if width is not None:
            tools.check_sign_width(width)
        center = None
        many = position_key == "custom" and placements is not None and placements.strip() != ""
        if position_key == "custom" and not many:
            if x is None or y is None:
                raise ToolError(422, "Choose where to place your signature on the page.")
            if not (0 <= x <= 1 and 0 <= y <= 1):
                raise ToolError(422, "The signature position must be on the page.")
            center = (x, y)
        parsed_strokes = None
        typed = None
        if mode_key == "draw":
            if not strokes:
                raise ToolError(422, "Draw your signature first.")
            parsed_strokes = tools.parse_signature_strokes(strokes)
        else:
            typed = " ".join((text or "").split())
            if not typed:
                raise ToolError(422, "Type your name to sign with.")
            if len(typed) > MAX_SIGNATURE_TEXT:
                raise ToolError(422, f"Keep the typed signature under {MAX_SIGNATURE_TEXT} characters.")
        in_dir, out_dir = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        count = await run_in_threadpool(tools.pdf_page_count, src)
        spots = tools.parse_sign_placements(placements, count) if many else None
        selected = [] if many else tools.resolve_sign_pages(pages, count)
        out = out_dir / f"{src.stem}_signed.pdf"
        return await run_in_threadpool(
            lambda: tools.sign_pdf(
                src,
                out,
                pages=selected,
                position=position_key,
                color=color_key,
                strokes=parsed_strokes,
                text=typed,
                size=size,
                width=width,
                center=center,
                placements=spots,
            )
        )

    return await run_job(uploads, job, "sign")


@app.post("/pdf/preview")
async def pdf_preview(file: UploadFile | None = File(None), page: str = Form("1")) -> Response:
    """PNG of one page (for placing a signature). ``page`` is a number, "first", "last" or "all" (= first)."""
    work_dir = Path(tempfile.mkdtemp(prefix="polyfile-"))
    try:
        upload = require_pdf(file)
        in_dir, _ = make_dirs(work_dir)
        (src,) = await save_uploads([upload], in_dir, ["pdf"])
        count = await run_in_threadpool(tools.pdf_page_count, src)
        spec = (page or "1").strip().lower()
        number = 1 if spec == "all" else tools.resolve_sign_pages(spec, count)[0]
        png, width, height = await run_in_threadpool(tools.render_page_preview, src, number)
    except (ToolError, HTTPException):
        raise
    except Exception as exc:  # noqa: BLE001
        logger.exception("preview failed")
        raise ToolError(500, "Something went wrong while showing this page.") from exc
    finally:
        if file is not None:
            await file.close()
        shutil.rmtree(work_dir, ignore_errors=True)
    return Response(
        content=png,
        media_type="image/png",
        headers={
            "X-Page-Number": str(number),
            "X-Page-Count": str(count),
            "X-Page-Width": f"{width:.2f}",
            "X-Page-Height": f"{height:.2f}",
            "Cache-Control": "no-store",
        },
    )
