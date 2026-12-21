"""Pure-ish document helpers used by the HTTP layer in ``main.py``.

Everything here works on paths inside a per-request temp directory and raises
``ToolError`` (status code + phone-friendly message) for anything the user can
fix. ``main.py`` turns those into JSON ``{"detail": ...}`` responses.
"""

from __future__ import annotations

import io
import logging
import os
import re
import shutil
import subprocess
import textwrap
import zipfile
from pathlib import Path

import pymupdf

logger = logging.getLogger("polyfile")

CONVERSION_TIMEOUT_S = int(os.getenv("CONVERSION_TIMEOUT_S", "120"))
PNG_DPI = int(os.getenv("PNG_DPI", "150"))
JPG_QUALITY = int(os.getenv("JPG_QUALITY", "90"))


class ToolError(Exception):
    """A failure with an HTTP status code and a short, human-readable message."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


# --------------------------------------------------------------------------- #
# Page ranges
# --------------------------------------------------------------------------- #

_RANGE_RE = re.compile(r"^(\d+)\s*-\s*(\d+)$")
_DASHES = str.maketrans({"\u2013": "-", "\u2014": "-", "\u2212": "-", "\u2010": "-", "\u2011": "-"})


def _pages_word(n: int) -> str:
    return f"{n} page" if n == 1 else f"{n} pages"


def parse_page_ranges(spec: str, page_count: int) -> list[tuple[int, int]]:
    """Parse ``"1-3, 5"`` into ``[(1, 3), (5, 5)]`` (1-based, inclusive).

    Raises ``ToolError(422)`` for malformed, backwards or out-of-range input.
    Duplicates are kept in the order given. Typographic dashes are accepted.
    """
    text = (spec or "").translate(_DASHES).strip()
    tokens = [t.strip() for t in text.split(",") if t.strip()]
    if not tokens:
        raise ToolError(422, "Enter the pages you want, for example 1-3, 5.")

    ranges: list[tuple[int, int]] = []
    for token in tokens:
        if token.isdigit():
            start = end = int(token)
        elif m := _RANGE_RE.match(token):
            start, end = int(m.group(1)), int(m.group(2))
        else:
            raise ToolError(422, f'"{token}" isn\'t a valid page or range. Use something like 1-3, 5.')
        for p in (start, end):
            if p < 1:
                raise ToolError(422, "Page numbers start at 1.")
            if p > page_count:
                raise ToolError(
                    422, f"Page {p} is out of range \u2014 this PDF has {_pages_word(page_count)}."
                )
        if start > end:
            raise ToolError(422, f"The range {start}-{end} is backwards \u2014 try {end}-{start}.")
        ranges.append((start, end))
    return ranges


def expand_ranges(ranges: list[tuple[int, int]]) -> list[int]:
    """``[(1, 3), (5, 5)]`` -> ``[1, 2, 3, 5]`` (1-based)."""
    return [p for start, end in ranges for p in range(start, end + 1)]


def ranges_label(ranges: list[tuple[int, int]], max_len: int = 40) -> str:
    """Filename-safe label, e.g. ``1-3_5``."""
    label = "_".join(str(s) if s == e else f"{s}-{e}" for s, e in ranges)
    return label if len(label) <= max_len else "selection"


# --------------------------------------------------------------------------- #
# PDF basics
# --------------------------------------------------------------------------- #


def pdf_page_count(src: Path) -> int:
    """Validate that ``src`` is a readable, unencrypted PDF and return its page count."""
    try:
        with pymupdf.open(src, filetype="pdf") as doc:
            if doc.needs_pass:
                raise ToolError(400, "This PDF is password-protected. Remove the password and try again.")
            count = doc.page_count
    except ToolError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ToolError(400, f"{src.name} couldn't be opened as a PDF. It may be damaged.") from exc
    if count == 0:
        raise ToolError(400, "This PDF has no pages.")
    return count


def _pypdf_reader(src: Path):
    from pypdf import PdfReader

    reader = PdfReader(str(src))
    if reader.is_encrypted:
        # Some PDFs are "encrypted" with an empty user password (owner restrictions only).
        try:
            if not reader.decrypt(""):
                raise ToolError(400, "This PDF is password-protected. Remove the password and try again.")
        except ToolError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise ToolError(400, "This PDF is password-protected. Remove the password and try again.") from exc
    return reader


def merge_pdfs(sources: list[Path], out: Path) -> Path:
    from pypdf import PdfWriter

    writer = PdfWriter()
    for src in sources:  # exact upload order
        writer.append(_pypdf_reader(src))
    with out.open("wb") as fh:
        writer.write(fh)
    writer.close()
    return out


def extract_pages(src: Path, pages: list[int], out: Path) -> Path:
    """Write the given 1-based pages (in order, duplicates allowed) to ``out``."""
    from pypdf import PdfWriter

    reader = _pypdf_reader(src)
    writer = PdfWriter()
    for p in pages:
        writer.add_page(reader.pages[p - 1])
    with out.open("wb") as fh:
        writer.write(fh)
    writer.close()
    return out


def split_to_zip(src: Path, pages: list[int], stem: str, out: Path) -> Path:
    """One PDF per page, zipped as ``<stem>_page_01.pdf`` ..."""
    from pypdf import PdfWriter

    reader = _pypdf_reader(src)
    width = max(2, len(str(len(reader.pages))))
    seen: dict[int, int] = {}
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in pages:
            seen[p] = seen.get(p, 0) + 1
            dup = f"_{seen[p]}" if seen[p] > 1 else ""
            writer = PdfWriter()
            writer.add_page(reader.pages[p - 1])
            buf = io.BytesIO()
            writer.write(buf)
            writer.close()
            zf.writestr(f"{stem}_page_{p:0{width}d}{dup}.pdf", buf.getvalue())
    return out


def remove_pages(src: Path, pages_to_remove: list[int], page_count: int, out: Path) -> Path:
    """Write every page except ``pages_to_remove`` (1-based) to ``out``."""
    drop = set(pages_to_remove)
    keep = [p for p in range(1, page_count + 1) if p not in drop]
    if not keep:
        raise ToolError(422, "You can't remove every page \u2014 at least one page has to stay.")
    return extract_pages(src, keep, out)


def rotate_pdf(src: Path, angle: int, pages: list[int] | None, out: Path) -> Path:
    from pypdf import PdfWriter

    reader = _pypdf_reader(src)
    writer = PdfWriter(clone_from=reader)
    targets = set(pages) if pages else set(range(1, len(writer.pages) + 1))
    for index, page in enumerate(writer.pages, start=1):
        if index in targets:
            page.rotate(angle)
    with out.open("wb") as fh:
        writer.write(fh)
    writer.close()
    return out


# --------------------------------------------------------------------------- #
# External tools
# --------------------------------------------------------------------------- #


def soffice_binary() -> str | None:
    return shutil.which("soffice") or shutil.which("libreoffice")


def ghostscript_binary() -> str | None:
    return shutil.which("gs")


def _run(cmd: list[str], tool: str) -> None:
    try:
        subprocess.run(cmd, check=True, capture_output=True, timeout=CONVERSION_TIMEOUT_S)
    except subprocess.TimeoutExpired as exc:
        raise ToolError(504, f"{tool} took too long on this file. Try a smaller file.") from exc
    except subprocess.CalledProcessError as exc:
        logger.error("%s failed: %s", tool, (exc.stderr or b"").decode(errors="ignore")[-2000:])
        raise ToolError(500, f"{tool} could not process this file.") from exc


def libreoffice_to_pdf(src: Path, out_dir: Path) -> Path:
    binary = soffice_binary()
    if not binary:
        raise ToolError(503, "Office conversion isn't available on the server right now (LibreOffice missing).")

    # A private profile per request lets several conversions run in parallel.
    profile = out_dir / "lo-profile"
    _run(
        [
            binary,
            f"-env:UserInstallation={profile.as_uri()}",
            "--headless",
            "--norestore",
            "--convert-to",
            "pdf",
            "--outdir",
            str(out_dir),
            str(src),
        ],
        "LibreOffice",
    )
    out = out_dir / f"{src.stem}.pdf"
    if not out.exists():
        raise ToolError(500, "LibreOffice couldn't convert this file. It may be damaged or unsupported.")
    return out


GS_LEVELS = {
    # level: (PDFSETTINGS, colour/grey dpi, mono dpi, force JPEG for colour/grey images)
    "low": ("/printer", 300, 600, False),
    "balanced": ("/ebook", 150, 300, True),
    "strong": ("/screen", 72, 300, True),
}


def _gs_base(binary: str, out: Path) -> list[str]:
    return [binary, "-q", "-dNOPAUSE", "-dBATCH", "-dSAFER", "-sDEVICE=pdfwrite", f"-sOutputFile={out}"]


def ghostscript_compress(src: Path, level: str, out: Path) -> Path:
    binary = ghostscript_binary()
    if not binary:
        raise ToolError(503, "Ghostscript is not installed on the server.")
    settings, dpi, mono_dpi, force_jpeg = GS_LEVELS[level]
    cmd = _gs_base(binary, out) + [
        "-dCompatibilityLevel=1.6",
        f"-dPDFSETTINGS={settings}",
        "-dDetectDuplicateImages=true",
        "-dCompressFonts=true",
        "-dSubsetFonts=true",
        "-dDownsampleColorImages=true",
        "-dDownsampleGrayImages=true",
        "-dDownsampleMonoImages=true",
        "-dColorImageDownsampleType=/Bicubic",
        "-dGrayImageDownsampleType=/Bicubic",
        "-dMonoImageDownsampleType=/Subsample",
        f"-dColorImageResolution={dpi}",
        f"-dGrayImageResolution={dpi}",
        f"-dMonoImageResolution={mono_dpi}",
        "-dColorImageDownsampleThreshold=1.5",
        "-dGrayImageDownsampleThreshold=1.5",
        "-dMonoImageDownsampleThreshold=1.5",
    ]
    if force_jpeg:
        # Ghostscript's auto filter keeps "noisy" photos lossless (Flate), which can make
        # stronger levels come out larger; JPEG-encode colour/grey images instead.
        cmd += [
            "-dAutoFilterColorImages=false",
            "-dAutoFilterGrayImages=false",
            "-dColorImageFilter=/DCTEncode",
            "-dGrayImageFilter=/DCTEncode",
        ]
    cmd.append(str(src))
    _run(cmd, "Ghostscript")
    return out


def pymupdf_optimize(src: Path, out: Path) -> Path:
    """Lossless clean-up: drop unused objects, merge duplicates, deflate streams."""
    with pymupdf.open(src) as doc:
        doc.save(str(out), garbage=4, deflate=True, deflate_images=True, deflate_fonts=True, clean=True)
    return out


def compress_pdf(src: Path, level: str, out: Path) -> tuple[Path, str]:
    """Return ``(path, engine)``. Falls back to lossless PyMuPDF if Ghostscript is absent/fails.

    If nothing got smaller the original bytes are copied to ``out``.
    """
    candidate = out.with_name(out.stem + ".tmp.pdf")
    engine = "ghostscript"
    try:
        if ghostscript_binary():
            ghostscript_compress(src, level, candidate)
        else:
            raise ToolError(503, "no gs")
    except ToolError:
        engine = "pymupdf"
        pymupdf_optimize(src, candidate)

    if candidate.exists() and candidate.stat().st_size < src.stat().st_size and _is_valid_pdf(candidate):
        candidate.replace(out)
    else:
        engine = "original"
        candidate.unlink(missing_ok=True)
        shutil.copyfile(src, out)
    return out, engine


def _is_valid_pdf(path: Path) -> bool:
    try:
        with pymupdf.open(path, filetype="pdf") as doc:
            return doc.page_count > 0
    except Exception:  # noqa: BLE001
        return False


def _pdfa_def(work: Path) -> tuple[Path, Path] | None:
    """Ghostscript needs an ICC OutputIntent for PDF/A; write a PDFA_def.ps pointing at sRGB."""
    candidates = [
        Path("/usr/share/color/icc/ghostscript/srgb.icc"),
        *sorted(Path("/usr/share/ghostscript").glob("*/iccprofiles/srgb.icc")),
    ]
    icc = next((c for c in candidates if c.exists()), None)
    if icc is None:
        return None
    ps = work / "PDFA_def.ps"
    ps.write_text(
        textwrap.dedent(
            f"""\
            %!
            /ICCProfile ({icc}) def
            [/Title (Converted document) /DOCINFO pdfmark
            [/_objdef {{icc_PDFA}} /type /stream /OBJ pdfmark
            [{{icc_PDFA}} << /N 3 >> /PUT pdfmark
            [{{icc_PDFA}} ICCProfile (r) file /PUT pdfmark
            [/_objdef {{OutputIntent_PDFA}} /type /dict /OBJ pdfmark
            [{{OutputIntent_PDFA}} <<
              /Type /OutputIntent
              /S /GTS_PDFA1
              /DestOutputProfile {{icc_PDFA}}
              /OutputConditionIdentifier (sRGB)
            >> /PUT pdfmark
            [{{Catalog}} << /OutputIntents [ {{OutputIntent_PDFA}} ] >> /PUT pdfmark
            """
        ),
        encoding="ascii",
    )
    return ps, icc


def pdf_to_pdfa(src: Path, out: Path) -> Path:
    binary = ghostscript_binary()
    if not binary:
        raise ToolError(503, "PDF/A conversion isn't available on the server right now (Ghostscript missing).")
    cmd = _gs_base(binary, out) + [
        "-dPDFA=2",
        "-dPDFACompatibilityPolicy=1",
        "-sColorConversionStrategy=RGB",
        "-sProcessColorModel=DeviceRGB",
    ]
    pdfa_def = _pdfa_def(out.parent)
    if pdfa_def is not None:
        definition, icc = pdfa_def
        # The definition file reads the ICC profile, which -dSAFER must be told to allow.
        cmd += [f"--permit-file-read={icc}", str(definition)]
    cmd.append(str(src))
    _run(cmd, "Ghostscript")
    if not _is_valid_pdf(out):
        raise ToolError(500, "Ghostscript couldn't create a PDF/A version of this file.")
    return out

# --------------------------------------------------------------------------- #
# Edit & secure: unlock, page numbers, crop, sign
# --------------------------------------------------------------------------- #


def _open_pdf(src: Path) -> pymupdf.Document:
    try:
        return pymupdf.open(src, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ToolError(400, f"{src.name} couldn't be opened as a PDF. It may be damaged.") from exc


def unlock_pdf(src: Path, password: str, out: Path) -> Path:
    """Remove the open password and/or owner restrictions from a PDF."""
    with _open_pdf(src) as doc:
        protected = doc.needs_pass or doc.is_encrypted or bool((doc.metadata or {}).get("encryption"))
        if not protected:
            raise ToolError(400, "This PDF isn't password-protected \u2014 there's nothing to unlock.")
        if doc.needs_pass:
            if not password:
                raise ToolError(422, "This PDF needs its password to open. Enter it and try again.")
            if not doc.authenticate(password):
                raise ToolError(422, "That password is incorrect. Check it and try again.")
        if doc.page_count == 0:
            raise ToolError(400, "This PDF has no pages.")
        doc.save(str(out), encryption=pymupdf.PDF_ENCRYPT_NONE, garbage=3, deflate=True)
    with _open_pdf(out) as check:
        if check.needs_pass or check.is_encrypted:
            raise ToolError(500, "The password couldn't be removed from this PDF.")
    return out


NUMBER_POSITIONS = {"bottom-center", "bottom-right", "bottom-left", "top-center", "top-right", "top-left"}
NUMBER_FORMATS = {
    "n": "{n}",
    "page-n": "Page {n}",
    "n-of-total": "{n} / {total}",
    "page-n-of-total": "Page {n} of {total}",
}


def _anchor_x(rect: pymupdf.Rect, horizontal: str, width: float, margin: float) -> float:
    if horizontal == "left":
        return rect.x0 + margin
    if horizontal == "right":
        return rect.x1 - margin - width
    return rect.x0 + (rect.width - width) / 2


def _insert_upright_text(page: pymupdf.Page, point: pymupdf.Point, text: str, **kwargs) -> None:
    """Insert text at a point given in the page's *visible* coordinates, upright on screen."""
    page.insert_text(point * page.derotation_matrix, text, rotate=page.rotation, **kwargs)


def add_page_numbers(src: Path, position: str, fmt: str, out: Path) -> Path:
    vertical, horizontal = position.split("-")
    template = NUMBER_FORMATS[fmt]
    with _open_pdf(src) as doc:
        total = doc.page_count
        for index, page in enumerate(doc, start=1):
            rect = page.rect  # visible (rotated) page area
            short = min(rect.width, rect.height)
            size = max(8.0, min(14.0, short * 0.018))
            margin = max(18.0, short * 0.045)
            text = template.format(n=index, total=total)
            width = pymupdf.get_text_length(text, fontname="helv", fontsize=size)
            x = _anchor_x(rect, horizontal, width, margin)
            y = rect.y1 - margin if vertical == "bottom" else rect.y0 + margin + size * 0.8
            _insert_upright_text(
                page, pymupdf.Point(x, y), text, fontname="helv", fontsize=size, color=(0.25, 0.25, 0.25)
            )
        doc.save(str(out), garbage=3, deflate=True)
    return out


# Visible edge (top, right, bottom, left) -> native edge for each /Rotate value.
_EDGE_MAP = {
    0: ("top", "right", "bottom", "left"),
    90: ("left", "top", "right", "bottom"),
    180: ("bottom", "left", "top", "right"),
    270: ("right", "bottom", "left", "top"),
}


def _crop_page(page, margins: tuple[float, float, float, float]) -> bool:
    """Trim fractions (top, right, bottom, left) of the *visible* page. Returns True if changed."""
    from pypdf.generic import RectangleObject

    rotation = int(page.rotation or 0) % 360
    native = dict(zip(_EDGE_MAP.get(rotation, _EDGE_MAP[0]), margins, strict=True))
    box = page.cropbox
    left, bottom, right, top = float(box.left), float(box.bottom), float(box.right), float(box.top)
    width, height = right - left, top - bottom
    new = RectangleObject(
        [
            left + width * native["left"],
            bottom + height * native["bottom"],
            right - width * native["right"],
            top - height * native["top"],
        ]
    )
    if max(margins) < 0.002:
        return False
    for name in ("mediabox", "cropbox", "trimbox", "bleedbox", "artbox"):
        setattr(page, name, new)
    return True


_CONTENT_KINDS = {"fill-text", "stroke-text", "fill-path", "stroke-path", "fill-image", "fill-shade"}


def _content_margins(page: pymupdf.Page) -> tuple[float, float, float, float] | None:
    """Blank-margin fractions (top, right, bottom, left) of the visible page, or None if blank."""
    rect = page.rect
    area = rect.width * rect.height
    to_visible = page.rotation_matrix  # bboxlog is in unrotated coordinates; page.rect is visible
    content = pymupdf.Rect()
    for kind, bbox in page.get_bboxlog():
        if kind not in _CONTENT_KINDS:
            continue
        r = (pymupdf.Rect(bbox) * to_visible) & rect
        if r.is_empty:
            continue
        if kind.endswith("path") and r.width * r.height > 0.9 * area:
            continue  # page-sized background fills
        content |= r
    if content.is_empty:
        return None
    pad = min(rect.width, rect.height) * 0.02
    return (
        max(0.0, (content.y0 - rect.y0 - pad) / rect.height),
        max(0.0, (rect.x1 - content.x1 - pad) / rect.width),
        max(0.0, (rect.y1 - content.y1 - pad) / rect.height),
        max(0.0, (content.x0 - rect.x0 - pad) / rect.width),
    )


def crop_pdf(src: Path, mode: str, margins: tuple[float, float, float, float], out: Path) -> Path:
    """``mode="auto"`` trims blank margins per page; ``"margins"`` trims fixed fractions from every page."""
    from pypdf import PdfWriter

    if mode == "auto":
        with _open_pdf(src) as doc:
            per_page = [_content_margins(page) for page in doc]
    else:
        per_page = None

    writer = PdfWriter(clone_from=_pypdf_reader(src))
    changed = False
    for index, page in enumerate(writer.pages):
        page_margins = margins if per_page is None else per_page[index]
        if page_margins is not None and _crop_page(page, page_margins):
            changed = True
    if not changed:
        raise ToolError(422, "There are no blank margins to trim in this PDF.")
    with out.open("wb") as fh:
        writer.write(fh)
    writer.close()
    return out


SIGN_POSITIONS = {"bottom-right", "bottom-center", "bottom-left"}
SIGN_COLORS = {"black": (0.07, 0.07, 0.1), "blue": (0.05, 0.2, 0.62)}
MAX_SIGNATURE_POINTS = 20_000
_UNICODE_FONT = Path("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf")


def parse_signature_strokes(raw: str) -> list[list[tuple[float, float]]]:
    import json

    try:
        data = json.loads(raw)
    except ValueError as exc:
        raise ToolError(400, "The signature couldn't be read. Please draw it again.") from exc
    if not isinstance(data, list):
        raise ToolError(400, "The signature couldn't be read. Please draw it again.")
    strokes: list[list[tuple[float, float]]] = []
    total = 0
    for stroke in data:
        if not isinstance(stroke, list):
            raise ToolError(400, "The signature couldn't be read. Please draw it again.")
        points: list[tuple[float, float]] = []
        for point in stroke:
            if (
                not isinstance(point, list)
                or len(point) != 2
                or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in point)
            ):
                raise ToolError(400, "The signature couldn't be read. Please draw it again.")
            points.append((float(point[0]), float(point[1])))
        total += len(points)
        if points:
            strokes.append(points)
    if total == 0:
        raise ToolError(422, "Draw your signature first.")
    if total > MAX_SIGNATURE_POINTS:
        raise ToolError(422, "That signature is too detailed. Please clear it and draw it again.")
    return strokes


def resolve_sign_pages(spec: str, page_count: int) -> list[int]:
    key = (spec or "last").strip().lower()
    if key == "last":
        return [page_count]
    if key == "first":
        return [1]
    if key == "all":
        return list(range(1, page_count + 1))
    if key.isdigit():
        page = int(key)
        if page < 1 or page > page_count:
            raise ToolError(422, f"Page {page} is out of range \u2014 this PDF has {_pages_word(page_count)}.")
        return [page]
    raise ToolError(400, 'Pages must be "first", "last", "all" or a page number.')


SIGN_SIZE_DEFAULT = 0.32
SIGN_SIZE_MIN, SIGN_SIZE_MAX = 0.08, 0.9
# Preset boxes are 2.5x wider than tall (0.32 of an A4 page's width = 9% of its height).
_PRESET_BOX_RATIO = 2.5


def _signature_box(rect: pymupdf.Rect, position: str, size: float = SIGN_SIZE_DEFAULT) -> pymupdf.Rect:
    """Preset box in visible page coordinates; ``size`` is its width as a fraction of the page width."""
    short = min(rect.width, rect.height)
    margin = short * 0.06
    width = min(rect.width * size, rect.width - 2 * margin)
    height = min(width / _PRESET_BOX_RATIO, rect.height * 0.3)
    horizontal = position.split("-")[1]
    x0 = _anchor_x(rect, horizontal, width, margin)
    y1 = rect.y1 - margin
    return pymupdf.Rect(x0, y1 - height, x0 + width, y1)


# Signature width in px (= PDF points, 72 per inch); boxes are still shrunk to fit the page.
SIGN_WIDTH_MIN, SIGN_WIDTH_MAX = 10.0, 5000.0


def check_sign_width(width) -> float:
    import math

    if isinstance(width, bool) or not isinstance(width, (int, float)) or not math.isfinite(width):
        raise ToolError(400, "The signature width couldn't be read. Enter it in px.")
    if not (SIGN_WIDTH_MIN <= width <= SIGN_WIDTH_MAX):
        raise ToolError(422, f"Signature width must be {SIGN_WIDTH_MIN:g} to {SIGN_WIDTH_MAX:g} px.")
    return float(width)


def _fitted_preset_box(rect: pymupdf.Rect, position: str, width: float, aspect: float) -> pymupdf.Rect:
    """Corner box exactly ``width`` points wide in the signature's own shape, shrunk to fit inside the margins."""
    margin = min(rect.width, rect.height) * 0.06
    w = min(width, rect.width - 2 * margin)
    h = w / aspect
    if h > rect.height - 2 * margin:
        h = rect.height - 2 * margin
        w = h * aspect
    x0 = _anchor_x(rect, position.split("-")[1], w, margin)
    y1 = rect.y1 - margin
    return pymupdf.Rect(x0, y1 - h, x0 + w, y1)


def _custom_box(rect: pymupdf.Rect, center: tuple[float, float], size: float, aspect: float) -> pymupdf.Rect:
    """Box the signature's own shape (``aspect`` = width / height), centred where the user placed it.

    ``center`` is a fraction of the visible page (0..1 from the top-left); the box is
    shrunk to fit and nudged inside the page if it would hang off an edge.
    """
    width = rect.width * size
    height = width / aspect
    if height > rect.height * 0.9:
        height = rect.height * 0.9
        width = height * aspect
    width = min(width, rect.width)
    cx, cy = rect.x0 + center[0] * rect.width, rect.y0 + center[1] * rect.height
    x0 = min(max(cx - width / 2, rect.x0), rect.x1 - width)
    y0 = min(max(cy - height / 2, rect.y0), rect.y1 - height)
    return pymupdf.Rect(x0, y0, x0 + width, y0 + height)


def _strokes_extent(strokes) -> tuple[float, float, float, float]:
    xs = [x for stroke in strokes for x, _ in stroke]
    ys = [y for stroke in strokes for _, y in stroke]
    min_x, min_y = min(xs), min(ys)
    return min_x, min_y, max(max(xs) - min_x, 1.0), max(max(ys) - min_y, 1.0)


def _typed_font(text: str):
    if all(ord(c) < 256 for c in text):
        return {"fontname": "tiit"}, pymupdf.Font("tiit")  # Times Italic
    if _UNICODE_FONT.exists():
        return {"fontname": "polysign", "fontfile": str(_UNICODE_FONT)}, pymupdf.Font(fontfile=str(_UNICODE_FONT))
    raise ToolError(422, "Typed signatures support Latin letters only \u2014 try drawing it instead.")


def _typed_extent(measure, text: str) -> tuple[float, float]:
    """(width, height) of ``text`` at font size 1, height from descender to ascender."""
    return measure.text_length(text, fontsize=1) or 1.0, max(measure.ascender - measure.descender, 0.5)


def signature_aspect(strokes=None, text: str | None = None) -> float:
    if strokes:
        _, _, span_x, span_y = _strokes_extent(strokes)
        return span_x / span_y
    _, measure = _typed_font(text or "")
    width, height = _typed_extent(measure, text or "")
    return width / height


def _draw_strokes(page, box, strokes, color, horizontal: str, vertical: str = "bottom") -> None:
    min_x, min_y, span_x, span_y = _strokes_extent(strokes)
    scale = min(box.width / span_x, box.height / span_y)
    drawn_w, drawn_h = span_x * scale, span_y * scale
    if horizontal == "left":
        ox = box.x0
    elif horizontal == "right":
        ox = box.x1 - drawn_w
    else:
        ox = box.x0 + (box.width - drawn_w) / 2
    # Presets sit on the bottom edge of their box; a placed signature fills its box.
    oy = box.y1 - drawn_h if vertical == "bottom" else box.y0 + (box.height - drawn_h) / 2
    ink = max(1.0, min(box.width, box.height) * 0.022)
    derotate = page.derotation_matrix

    def to_page(x: float, y: float) -> pymupdf.Point:
        return pymupdf.Point(ox + (x - min_x) * scale, oy + (y - min_y) * scale) * derotate

    shape = page.new_shape()
    for stroke in strokes:
        points = [to_page(x, y) for x, y in stroke]
        if len(points) == 1:
            shape.draw_circle(points[0], ink / 2)
            shape.finish(color=color, fill=color, width=0)
        else:
            shape.draw_polyline(points)
            shape.finish(color=color, width=ink, closePath=False, lineCap=1, lineJoin=1)
    shape.commit()


def _draw_typed(page, box, text: str, color, horizontal: str, placed: bool = False) -> None:
    font_kwargs, measure = _typed_font(text)
    unit, line = _typed_extent(measure, text)
    if placed:
        # Fill the box the user placed: as large as fits, centred, ascender to descender.
        size = max(4.0, min(box.width / unit, box.height / line))
        width = unit * size
        x = box.x0 + (box.width - width) / 2
        y = box.y0 + (box.height - size * line) / 2 + size * measure.ascender
    else:
        size = max(8.0, min(box.height * 0.7, 34.0 * box.width / (595 * SIGN_SIZE_DEFAULT), box.width / unit))
        width = unit * size
        if horizontal == "left":
            x = box.x0
        elif horizontal == "right":
            x = box.x1 - width
        else:
            x = box.x0 + (box.width - width) / 2
        y = box.y1 - size * 0.3
    _insert_upright_text(page, pymupdf.Point(x, y), text, fontsize=size, color=color, **font_kwargs)


MAX_SIGN_PLACEMENTS = 200


Placement = tuple[int, float, float, float, float | None]


def parse_sign_placements(raw: str, page_count: int) -> list[Placement]:
    """``[{"page": 1, "x": 0.5, "y": 0.8, "width": 190}, ...]`` -> [(page, x, y, size, width)].

    x/y are the signature's centre as fractions of the visible page. Its width is
    either ``width`` in px (PDF points) or ``size``, a fraction of the page width;
    ``width`` wins when both are given. A page may appear more than once.
    """
    import json
    import math

    bad = ToolError(400, "The signature positions couldn't be read. Please place your signature again.")
    try:
        data = json.loads(raw)
    except ValueError as exc:
        raise bad from exc
    if not isinstance(data, list):
        raise bad
    if not data:
        raise ToolError(422, "Place your signature on at least one page.")
    if len(data) > MAX_SIGN_PLACEMENTS:
        raise ToolError(422, f"You can place up to {MAX_SIGN_PLACEMENTS} signatures at once.")
    out: list[Placement] = []
    for item in data:
        if not isinstance(item, dict):
            raise bad
        page, x, y = item.get("page"), item.get("x"), item.get("y")
        width = check_sign_width(item["width"]) if item.get("width") is not None else None
        size = item.get("size", SIGN_SIZE_DEFAULT) if width is None else SIGN_SIZE_DEFAULT
        if not isinstance(page, int) or isinstance(page, bool):
            raise bad
        nums = (x, y, size)
        if not all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in nums):
            raise bad
        if page < 1 or page > page_count:
            raise ToolError(422, f"Page {page} is out of range \u2014 this PDF has {_pages_word(page_count)}.")
        if not (0 <= x <= 1 and 0 <= y <= 1):
            raise ToolError(422, "The signature position must be on the page.")
        if not (SIGN_SIZE_MIN <= size <= SIGN_SIZE_MAX):
            raise ToolError(
                422, f"Signature size must be {SIGN_SIZE_MIN:g} to {SIGN_SIZE_MAX:g} of the page width."
            )
        out.append((page, float(x), float(y), float(size), width))
    return out


def sign_pdf(
    src: Path,
    out: Path,
    *,
    pages: list[int],
    position: str,
    color: str,
    strokes: list[list[tuple[float, float]]] | None = None,
    text: str | None = None,
    size: float = SIGN_SIZE_DEFAULT,
    width: float | None = None,
    center: tuple[float, float] | None = None,
    placements: list[Placement] | None = None,
) -> Path:
    """Sign the PDF.

    * preset ``position`` ("bottom-right" ...): the same corner of every page in ``pages``;
    * "custom" with ``placements``: each (page, x, y, size, width) gets its own signature;
    * "custom" with ``center``: that spot on every page in ``pages``.

    ``width`` (px = PDF points) sizes the signature exactly, in its own proportions;
    otherwise ``size`` is a fraction of each page's width.
    """
    rgb = SIGN_COLORS[color]
    placed = position == "custom"
    if placed and placements is None:
        if center is None:
            raise ToolError(422, "Choose where to place your signature on the page.")
        placements = [(n, center[0], center[1], size, width) for n in pages]
    # Boxes in the signature's own shape are filled edge to edge.
    fitted = placed or width is not None
    aspect = signature_aspect(strokes, text) if fitted else 1.0
    horizontal = "center" if placed else position.split("-")[1]

    def draw(page, box) -> None:
        if strokes:
            _draw_strokes(page, box, strokes, rgb, horizontal, "center" if placed else "bottom")
        else:
            _draw_typed(page, box, text or "", rgb, horizontal, fitted)

    with _open_pdf(src) as doc:
        if placed:
            for number, x, y, spot_size, spot_width in placements:
                page = doc[number - 1]
                fraction = spot_width / page.rect.width if spot_width is not None else spot_size
                draw(page, _custom_box(page.rect, (x, y), fraction, aspect))
        else:
            for number in pages:
                page = doc[number - 1]
                box = (
                    _fitted_preset_box(page.rect, position, width, aspect)
                    if width is not None
                    else _signature_box(page.rect, position, size)
                )
                draw(page, box)
        doc.save(str(out), garbage=3, deflate=True)
    return out


PREVIEW_LONG_SIDE_PX = 1100


def render_page_preview(src: Path, page_number: int) -> tuple[bytes, float, float]:
    """PNG of one page as it is displayed (rotation and crop applied), plus its size in points."""
    with _open_pdf(src) as doc:
        page = doc[page_number - 1]
        rect = page.rect
        zoom = PREVIEW_LONG_SIDE_PX / max(rect.width, rect.height)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        return pix.tobytes("png"), rect.width, rect.height


# --------------------------------------------------------------------------- #
# PDF -> other formats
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


def pdf_to_txt(src: Path, out_dir: Path) -> Path:
    out = out_dir / f"{src.stem}.txt"
    try:
        with pymupdf.open(src) as doc:
            text = "\n\f".join(page.get_text("text") for page in doc)
    except Exception:  # noqa: BLE001 - fall back to pypdf for odd PDFs
        logger.warning("PyMuPDF text extraction failed, falling back to pypdf", exc_info=True)
        reader = _pypdf_reader(src)
        text = "\n\f".join((page.extract_text() or "") for page in reader.pages)
    out.write_text(text, encoding="utf-8", newline="\n")
    return out


def _render(page: pymupdf.Page, fmt: str) -> bytes:
    pix = page.get_pixmap(dpi=PNG_DPI, alpha=False)
    if fmt == "jpg":
        return pix.tobytes("jpg", jpg_quality=JPG_QUALITY)
    return pix.tobytes("png")


def pdf_to_image(src: Path, out_dir: Path, page: int, fmt: str) -> Path:
    with pymupdf.open(src) as doc:
        if page < 1 or page > doc.page_count:
            raise ToolError(
                422, f"Page {page} is out of range \u2014 this PDF has {_pages_word(doc.page_count)}."
            )
        suffix = f"_p{page}" if doc.page_count > 1 else ""
        out = out_dir / f"{src.stem}{suffix}.{fmt}"
        out.write_bytes(_render(doc[page - 1], fmt))
    return out


def pdf_to_images_zip(src: Path, out_dir: Path, fmt: str) -> Path:
    out = out_dir / f"{src.stem}_pages.zip"
    with pymupdf.open(src) as doc, zipfile.ZipFile(out, "w", compression=zipfile.ZIP_STORED) as zf:
        width = max(2, len(str(doc.page_count)))
        for i, page in enumerate(doc, start=1):
            zf.writestr(f"{src.stem}_page_{i:0{width}d}.{fmt}", _render(page, fmt))
    return out


# python-pptx limits: 1in .. 56in per side.
_EMU_PER_PT = 12700
_MIN_EMU, _MAX_EMU = 914400, 51206400


def _slide_size(width_pt: float, height_pt: float) -> tuple[int, int]:
    w, h = width_pt * _EMU_PER_PT, height_pt * _EMU_PER_PT
    scale = 1.0
    if max(w, h) > _MAX_EMU:
        scale = _MAX_EMU / max(w, h)
    elif min(w, h) < _MIN_EMU:
        scale = _MIN_EMU / min(w, h)
    return int(w * scale), int(h * scale)


def pdf_to_pptx(src: Path, out_dir: Path) -> Path:
    from pptx import Presentation

    out = out_dir / f"{src.stem}.pptx"
    prs = Presentation()
    blank = prs.slide_layouts[6]
    with pymupdf.open(src) as doc:
        first = doc[0].rect
        prs.slide_width, prs.slide_height = _slide_size(first.width, first.height)
        sw, sh = prs.slide_width, prs.slide_height
        for page in doc:
            slide = prs.slides.add_slide(blank)
            # Fit (letterbox) pages whose aspect ratio differs from the first page.
            r = page.rect
            scale = min(sw / r.width, sh / r.height)
            w, h = int(r.width * scale), int(r.height * scale)
            slide.shapes.add_picture(
                io.BytesIO(_render(page, "png")), (sw - w) // 2, (sh - h) // 2, width=w, height=h
            )
            text = page.get_text("text").strip()
            if text:  # keep the page text searchable/editable in the speaker notes
                slide.notes_slide.notes_text_frame.text = _xml_safe(text)
    prs.save(str(out))
    return out


_ILLEGAL_XML = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
_NUMBER = re.compile(r"^-?(?:0|[1-9]\d{0,14})(?:\.\d+)?$")


def _xml_safe(value: str) -> str:
    return _ILLEGAL_XML.sub("", value)


def _cell_value(value: object) -> object:
    if value is None:
        return None
    text = _xml_safe(str(value)).strip()
    if _NUMBER.match(text.replace(",", "")) and not text.startswith(","):
        cleaned = text.replace(",", "")
        return float(cleaned) if "." in cleaned else int(cleaned)
    return text


def pdf_to_xlsx(src: Path, out_dir: Path) -> Path:
    import pdfplumber
    from openpyxl import Workbook
    from openpyxl.utils import get_column_letter

    out = out_dir / f"{src.stem}.xlsx"
    wb = Workbook()
    wb.remove(wb.active)
    with pdfplumber.open(str(src)) as pdf:
        for n, page in enumerate(pdf.pages, start=1):
            ws = wb.create_sheet(title=f"Page {n}")
            rows: list[list[object]] = []
            tables = [t for t in (page.extract_tables() or []) if t]
            for t_index, table in enumerate(tables):
                if t_index:
                    rows.append([])  # blank row between tables
                rows.extend([_cell_value(c) for c in row] for row in table)
            if not rows:
                lines = (page.extract_text() or "").splitlines()
                rows = [[_xml_safe(line)] for line in lines if line.strip()]
            if not rows:
                rows = [["(No text found on this page)"]]
            for row in rows:
                ws.append(row)
            # Rough column widths so the sheet is readable on open.
            widths: dict[int, int] = {}
            for row in rows:
                for i, v in enumerate(row, start=1):
                    widths[i] = max(widths.get(i, 0), len(str(v)) if v is not None else 0)
            for i, w in widths.items():
                ws.column_dimensions[get_column_letter(i)].width = min(max(w + 2, 8), 60)
            page.flush_cache()
    wb.save(str(out))
    return out


# --------------------------------------------------------------------------- #
# Text / images -> PDF
# --------------------------------------------------------------------------- #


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


IMAGE_PAGE_LONG_SIDE_PT = 842  # A4 long side; pages keep the image's aspect ratio


def _image_stream(path: Path) -> tuple[bytes, int, int]:
    """Return encoded image bytes (EXIF orientation applied) plus pixel size."""
    from PIL import Image, ImageOps

    Image.MAX_IMAGE_PIXELS = 250_000_000
    try:
        with Image.open(path) as im:
            fmt = (im.format or "").upper()
            im.load()
            orientation = im.getexif().get(0x0112, 1)  # EXIF Orientation
            if fmt in {"JPEG", "PNG"} and orientation in (None, 1):
                return path.read_bytes(), im.width, im.height  # embed untouched
            img = ImageOps.exif_transpose(im)
            buf = io.BytesIO()
            has_alpha = img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info)
            if has_alpha or fmt == "PNG":
                img.save(buf, format="PNG")
            else:
                if img.mode not in ("RGB", "L", "CMYK"):
                    img = img.convert("RGB")
                img.save(buf, format="JPEG", quality=92)
            return buf.getvalue(), img.width, img.height
    except Image.DecompressionBombError as exc:
        raise ToolError(400, f"{path.name} is too large (too many pixels) to convert.") from exc
    except ToolError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ToolError(400, f"{path.name} couldn't be read as an image. It may be damaged.") from exc


def images_to_pdf(sources: list[Path], out: Path) -> Path:
    with pymupdf.open() as doc:
        for src in sources:  # upload order
            data, w, h = _image_stream(src)
            scale = IMAGE_PAGE_LONG_SIDE_PT / max(w, h)
            page = doc.new_page(width=w * scale, height=h * scale)
            page.insert_image(page.rect, stream=data)
        doc.save(str(out), garbage=3, deflate=True)
    return out
