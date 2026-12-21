# PolyFile

A minimalist mobile file converter built with **Expo (React Native + TypeScript, Expo Router)** and a **Python FastAPI** document-conversion backend.

| Conversion | Engine |
| --- | --- |
| PNG ⇄ JPG / JPEG ⇄ WebP (with quality) | On-device (`expo-image-manipulator`) |
| One or many images → PDF | On-device (`expo-print`) |
| PDF → DOCX | Server (`pdf2docx`) |
| DOCX → PDF, TXT → PDF | Server (LibreOffice headless) |
| PDF → TXT | Server (PyMuPDF, `pypdf` fallback) |
| PDF → PNG | Server (PyMuPDF, page 1 by default) |

## Project layout

```
src/
  app/                 Expo Router screens
    _layout.tsx        Theme + navigation stack
    index.tsx          Home dashboard (quick actions, folder cards, server status)
    folder/[kind].tsx  Requested / Output file lists (convert, preview, share, delete, merge→PDF)
    camera.tsx         In-app camera (expo-camera)
  components/          FolderCard, FileRow, QuickAction, ConvertSheet
  services/
    storage.ts         documentDirectory/requested/ and documentDirectory/output/
    localConverter.ts  On-device image & image→PDF conversion
    apiConverter.ts    Remote client for EXPO_PUBLIC_API_URL/convert
    converter.ts       Routes conversions, preview & share helpers
    pickers.ts         Gallery / document pickers
    permissions.ts     Runtime permission + "Open Settings" prompts
  theme/ThemeContext.tsx  Light/Dark mode persisted in AsyncStorage
backend/               FastAPI service + Dockerfile
.github/workflows/build-apk.yml  Builds an APK on v* tags
```

## Mobile app

Requires Node 22+ (Expo SDK 58).

```bash
npm install
cp .env.example .env        # set EXPO_PUBLIC_API_URL
npx expo run:android        # development build (camera & file modules need native code)
npx tsc --noEmit            # typecheck
```

`EXPO_PUBLIC_API_URL` examples: `http://10.0.2.2:8000` (Android emulator → host), `http://<LAN-IP>:8000` (physical device), or your Render URL. On-device conversions work without a server.

## Backend

```bash
cd backend
docker build -t polyfile-backend .
docker run --rm -p 8000:8000 polyfile-backend
curl http://localhost:8000/health
curl -F file=@sample.pdf -F target_format=docx http://localhost:8000/convert -o sample.docx
```

All `POST` endpoints take `multipart/form-data` and return the result file as an attachment (`Content-Disposition: attachment; filename="..."`, named after the input, e.g. `Report_merged.pdf`).

| Endpoint | Fields | Result |
| --- | --- | --- |
| `GET /health` | – | `{"status","libreoffice","ghostscript","conversions":{src:[targets]},"tools":{...},"max_upload_mb"}` |
| `POST /convert` | `file` **or** `files` (several images), `target_format`, `page` (default 1), `all_pages` (default false) | converted file (see below) |
| `POST /pdf/merge` | `files` (2+ PDFs, merged in upload order) | `<first>_merged.pdf` |
| `POST /pdf/split` | `file`, `ranges` (e.g. `1-3, 5`), `mode` = `range` (default) \| `all` | `range`: `<stem>_pages_1-3_5.pdf`; `all`: `<stem>_pages.zip` of `<stem>_page_01.pdf`… (honours `ranges` if given) |
| `POST /pdf/compress` | `file`, `level` = `low` \| `balanced` (default) \| `strong` | `<stem>_compressed.pdf` (original bytes if it couldn't be made smaller; `X-Original-Size`, `X-Compressed-Size`, `X-Compression-Engine` headers) |
| `POST /pdf/rotate` | `file`, `angle` = `90` \| `180` \| `270`, `pages` (optional range, default all) | `<stem>_rotated.pdf` |

`/convert` conversions (source detected from the file extension, falling back to the MIME type):

| Source | `target_format` | Engine |
| --- | --- | --- |
| `jpg`/`jpeg`/`png`/`webp` (one or many via `files`) | `pdf` | Pillow + PyMuPDF, one page per image in upload order, EXIF rotation applied |
| `doc`/`docx`, `ppt`/`pptx`, `xls`/`xlsx`, `html`/`htm`, `txt` | `pdf` | LibreOffice headless (TXT falls back to PyMuPDF without LibreOffice) |
| `pdf` | `docx` | pdf2docx |
| `pdf` | `txt` | PyMuPDF (`pypdf` fallback) |
| `pdf` | `png`, `jpg` | PyMuPDF; `page` → `<stem>_p<page>.<ext>`, `all_pages=true` → `<stem>_pages.zip` |
| `pdf` | `pptx` | each page rendered as a full-slide picture (python-pptx), page text in speaker notes |
| `pdf` | `xlsx` | pdfplumber tables → openpyxl, one sheet per page (`Page N`), text lines if no tables |
| `pdf` | `pdfa` | Ghostscript PDF/A-2 (`<stem>_pdfa.pdf`) |

Compression uses Ghostscript (`/printer`, `/ebook`, `/screen` with 300/150/72 dpi downsampling); without Ghostscript it falls back to lossless PyMuPDF optimisation.

Errors are JSON `{"detail": "<message>"}`: `400` bad/unsupported input (incl. password-protected or damaged PDFs), `413` file over `MAX_UPLOAD_MB`, `422` invalid page range / page number (e.g. *"Page 9 is out of range — this PDF has 4 pages."*), `503` LibreOffice/Ghostscript missing, `504` timeout. Each request runs in its own `polyfile-*` temp directory, which is deleted after the response is sent (or immediately on error).

```bash
curl -F files=@a.pdf -F files=@b.pdf http://localhost:8000/pdf/merge -o merged.pdf
curl -F file=@a.pdf -F ranges="1-3, 5" http://localhost:8000/pdf/split -o part.pdf
curl -F file=@a.pdf -F level=strong http://localhost:8000/pdf/compress -o small.pdf
curl -F file=@a.pdf -F angle=90 -F pages=2 http://localhost:8000/pdf/rotate -o rotated.pdf
curl -F files=@1.jpg -F files=@2.png -F target_format=pdf http://localhost:8000/convert -o photos.pdf
cd backend && python -m unittest test_pdf_tools   # page-range parser tests
```

Environment variables: `PORT` (default `8000`), `MAX_UPLOAD_MB` (default `50`, per file), `MAX_FILES` (default `100`), `CONVERSION_TIMEOUT_S` (default `120`), `PNG_DPI` (default `150`, also used for JPG and PPTX page renders), `JPG_QUALITY` (default `90`).

**Render:** create a *Web Service* → *Docker*, root directory `backend`. Render supplies `PORT` automatically.

## Releasing an APK

Set a repository **Actions variable** `EXPO_PUBLIC_API_URL` (Settings → Secrets and variables → Actions → Variables), then push a tag:

```bash
git tag -a v1.0.0 -m "Release v1.0.0"
git push origin v1.0.0
```

The workflow builds `polyfile-v1.0.0.apk`, uploads it as an artifact and attaches it to a GitHub Release. The release build is signed with the default debug keystore from `expo prebuild`, which is fine for sideloading. For Play Store distribution configure your own upload keystore (or use EAS Build).

## Notes

- `android.usesCleartextTraffic` is enabled (via `expo-build-properties`) so the app can reach an `http://` backend on your LAN. Disable it once you only use HTTPS.
- `READ_MEDIA_IMAGES` is declared as requested; on Android 13+ the system Photo Picker works without it, and Google Play restricts that permission to apps with a core gallery use case — remove it before a Play Store submission if needed.
