<p align="center">
  <img src="assets/icon.png" width="120" alt="PolyFile icon" />
</p>

<h1 align="center">PolyFile</h1>

<p align="center">
  A pocket file converter and PDF toolkit for Android: 25 tools, one app, no ads.<br/>
  <a href="https://github.com/PAVANSRIVATSA-97/PolyFile/releases/latest"><b>Download the latest APK</b></a>
</p>

---

## What is PolyFile?

PolyFile is a mobile app for converting and editing files straight from your phone. Pick a file from your storage, choose a photo from the gallery, or take one with the camera. Then choose a tool and get the result back in seconds. Everything you work on stays organised in two folders inside the app, **Requested Files** (your inputs) and **Output Files** (your results). You can open, share, rename, or save any file to your phone's Gallery or a folder such as Downloads.

### Tools

| Group | Tools |
| --- | --- |
| **Organize PDF** | Merge PDF · Split PDF · Remove Pages · Compress PDF · Rotate PDF · Crop PDF |
| **Edit & Secure PDF** | Sign PDF · Add Page Numbers · Unlock PDF |
| **Convert to PDF** | JPG/PNG/WebP to PDF · Word to PDF · PowerPoint to PDF · Excel to PDF · HTML to PDF · Text to PDF |
| **Convert from PDF** | PDF to JPG · PDF to Word · PDF to PowerPoint · PDF to Excel · PDF to PDF/A · PDF to Text |
| **Image Tools** *(on-device, work offline)* | PNG to JPG · JPG to PNG · Image to WebP · Compress Image |

### Highlights

- **Sign PDF properly.** Draw your signature with your finger or type your name, then either drop it in a corner or place it by hand on the real page. You can put signatures on several pages at once, at different spots and sizes. Drag to move one, drag its corner to resize it, or type an exact size in px (1 px = 1 PDF point; an A4 page is 595 × 842 px).
- **Guided tool screens.** Each tool works in the same three steps: *choose files → options → run*. The app checks your options before anything is uploaded and explains problems in plain language, for example *"Page 9 is out of range, this PDF has 4 pages."*
- **Clear results.** After every job you see what changed in size (for example *1.2 MB → 380 KB, −68 %*). Each output is labelled with the tool that made it ("Made with Compress PDF").
- **Your files, your phone.**
  - **Save** copies results to the Gallery (images) or any folder you pick (all files), and confirms where each one went.
  - **Share** hands a file to any app.
  - **Rename** keeps the file extension safe.
- **Search, filter and multi-select** across your files, with batch delete, batch save and "run a tool on the selection".
- **Light and dark themes**, a server status indicator, recent activity on the home screen, and a storage summary in Settings.

## Why we built it

Converting a file on a phone is usually painful. You search for a converter website, upload your document to a server you know nothing about, and dodge pop-ups and ads. Often you hit a page limit, and then hunt for the download in your browser's files. Every task (merge, compress, sign, convert) can mean a different website or a different app.

PolyFile was created to make that **one fast, private, phone-first workflow**:

- **One app for the everyday jobs.** The 25 tools cover what people actually need for forms, assignments, invoices, and photos of documents.
- **Built for the phone.** It works with your camera, gallery and file manager, and is sized for one-handed use. Results land back on your phone, not in a browser download list.
- **Efficient.** Image tools run **on the device**, so they are instant and work offline. Heavy document work, such as Office conversion and PDF processing, runs on a small server built for exactly these jobs, so even an older phone gets quick, accurate results.
- **Private by design.** The server keeps nothing. Each request is handled in its own temporary folder, which is deleted as soon as the result is sent back. There are no accounts, no tracking, and no ads.
- **Honest.** Clear error messages, before-and-after file sizes, and no hidden limits.

## How it works

```
┌──────────────────────────── Phone (Expo / React Native) ────────────────────────────┐
│  Pickers: camera · gallery · documents                                              │
│        │                                                                            │
│        ▼                                                                            │
│  Requested Files ──► Tool screen (options + validation) ──► Tool runner             │
│                                                          │                    │     │
│                                         on-device ◄──────┘                    │     │
│                         (images, images → PDF)                                │     │
│                                                                               ▼     │
│  Output Files ◄────────────── result file ◄────────── HTTPS multipart upload        │
│      │                                                                        │     │
│      └─► Open · Share · Save to Gallery/folder · Rename · Run another tool    │     │
└───────────────────────────────────────────────────────────────────────────────┼─────┘
                                                                                ▼
                     ┌────────────── FastAPI server (Docker on Render) ───────────────┐
                     │  per-request temp dir → LibreOffice / Ghostscript / PyMuPDF …  │
                     │  → result streamed back → temp dir deleted                     │
                     └────────────────────────────────────────────────────────────────┘
```

## Tech stack

### Mobile app

| Area | Technology |
| --- | --- |
| Framework | **Expo SDK 58** with **React Native 0.88**, **React 19.3** and **TypeScript 6** |
| Navigation | **Expo Router** (file-based routes): four tabs (Home, Tools, Files, Settings), a guided `tool/[id]` screen and an in-app camera screen |
| Files | `expo-file-system` (new `File`/`Directory` API): app storage for Requested and Output files, and Android's folder picker for **Save to folder** |
| Picking & capture | `expo-document-picker`, `expo-image-picker`, `expo-camera` |
| On-device conversion | `expo-image-manipulator` (PNG/JPG/WebP conversion, compression), `expo-print` (images → PDF) |
| Saving & sharing | `expo-media-library` (**Save to Gallery**), `expo-sharing` |
| Signatures | `react-native-svg` for the drawing pad and live preview; a `PanResponder` placer that hit-tests each signature for move and resize |
| UI | Custom themed components (light/dark via React context, saved in `@react-native-async-storage/async-storage`), app-styled dialogs and toasts instead of native alerts, `@expo/vector-icons`, `@react-native-community/slider` |
| Quality | ESLint (`eslint-config-expo`, with the React Compiler rules) and `tsc --noEmit` |

### Backend

| Area | Technology |
| --- | --- |
| API | **Python 3.12**, **FastAPI**, **Uvicorn**, `python-multipart` |
| Office → PDF | **LibreOffice** headless (Writer, Calc, Impress), with metric-compatible fonts (Liberation, Carlito, Caladea, DejaVu) so layouts survive |
| PDF engine | **PyMuPDF**: merge, split, rotate, crop, remove pages, page numbers, signatures, page previews, PDF → images/text; `pypdf` as a fallback |
| Compression & archiving | **Ghostscript**: PDF compression levels and PDF/A-2 |
| PDF → Office | `pdf2docx` (Word), `python-pptx` (PowerPoint), `pdfplumber` + `openpyxl` (Excel tables) |
| Images | **Pillow**: images → PDF, with EXIF rotation applied |
| Packaging & hosting | **Docker** (`python:3.12-slim` plus system packages), deployed as a Docker web service on **Render** |

### Delivery

| Area | Technology |
| --- | --- |
| APK builds | **GitHub Actions**: on every `v*` tag it runs the typecheck, `expo prebuild`, Gradle `assembleRelease`, and publishes the APK to a **GitHub Release** |
| Configuration | The `EXPO_PUBLIC_API_URL` Actions variable bakes the server address into the app at build time |

## Project layout

```
src/
  app/                      Expo Router screens
    (tabs)/                 Home · Tools · Files · Settings
    tool/[id].tsx           Guided tool screen (files → options → run → result)
    camera.tsx              In-app camera
  components/               Sheets, dialogs, signature pad & placer, file rows, UI kit
  constants/                Tool registry (25 tools), signature helpers
  services/                 Storage, pickers, tool runner, API client, on-device
                            converter, history, save-to-phone, dialogs
  theme/                    Light/dark theme
backend/
  main.py                   FastAPI endpoints
  pdf_tools.py              PDF and conversion helpers
  Dockerfile                Production image (LibreOffice + Ghostscript)
assets/                     App icon, adaptive icon layers, splash
.github/workflows/          APK build
```

## Running it yourself

### App

Requires Node 22+.

```bash
npm install
echo "EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:8000" > .env
npx expo start            # scan the QR code with Expo Go, or press "a" for an emulator
npx tsc --noEmit          # typecheck
npx expo lint             # lint
```

Image tools work without a server. Everything else needs the backend running.

### Backend

```bash
cd backend
docker build -t polyfile-backend .
docker run --rm -p 8000:8000 polyfile-backend
curl http://localhost:8000/health
```

Environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8000` | Listen port (Render sets it automatically) |
| `MAX_UPLOAD_MB` | `50` | Size limit per file |
| `MAX_FILES` | `100` | Files per request |
| `CONVERSION_TIMEOUT_S` | `120` | Time limit per job |
| `PNG_DPI` | `150` | Resolution of page images |
| `JPG_QUALITY` | `90` | JPG quality |

### API

All `POST` endpoints take `multipart/form-data` and return the result file as an attachment. Errors are JSON, `{"detail": "<message>"}`, written so they can be shown to the user as they are.

| Endpoint | Fields |
| --- | --- |
| `GET /health` | Status, available engines, supported conversions and tools |
| `POST /convert` | `file` or `files` (several images), `target_format`, `page`, `all_pages` |
| `POST /pdf/merge` | `files` (2 or more PDFs, in order) |
| `POST /pdf/split` | `file`, `mode` = `range` \| `all`, `ranges` (e.g. `1-3, 5`) |
| `POST /pdf/compress` | `file`, `level` = `low` \| `balanced` \| `strong` |
| `POST /pdf/rotate` | `file`, `angle` = `90` \| `180` \| `270`, `pages` |
| `POST /pdf/remove-pages` | `file`, `pages` (e.g. `2, 5-7`) |
| `POST /pdf/crop` | `file`, `mode` = `auto` \| `margins`, `top`/`right`/`bottom`/`left` (% of the page) |
| `POST /pdf/page-numbers` | `file`, `position`, `format` |
| `POST /pdf/unlock` | `file`, `password` |
| `POST /pdf/sign` | `file`, `mode` = `draw` \| `type`, `strokes` or `text`, `color`, `position`, `pages`, `width` (px), `placements` (JSON list of `{page, x, y, width}`) |
| `POST /pdf/preview` | `file`, `page`. Returns a PNG of the page, with its size in the `X-Page-*` headers |

```bash
curl -F files=@a.pdf -F files=@b.pdf http://localhost:8000/pdf/merge -o merged.pdf
curl -F file=@report.docx -F target_format=pdf http://localhost:8000/convert -o report.pdf
curl -F file=@a.pdf -F level=strong http://localhost:8000/pdf/compress -o small.pdf
```

## Deploying

1. **Backend on Render.** Create a *New → Web Service*, choose this repository, set *Language: Docker* and *Root Directory: `backend`*. Render redeploys on every push to `main`.
2. **Point the app at it.** In *Settings → Secrets and variables → Actions → Variables*, add `EXPO_PUBLIC_API_URL` = your Render address (no trailing `/`).
3. **Release an APK.** Bump `version` (and `android.versionCode`) in `app.json`, then:
   ```bash
   git tag v1.0.1
   git push origin v1.0.1
   ```
   GitHub Actions builds `polyfile-v1.0.1.apk` and attaches it to the release.

The free Render plan sleeps after 15 minutes without traffic. The first request after that takes about a minute while it wakes up.

## Notes

- **Signing:** release APKs are signed with the default key from `expo prebuild`, which is fine for installing directly. Publishing on Google Play needs your own upload key (or EAS Build).
- **Plain HTTP:** `usesCleartextTraffic` is enabled so the app can reach a server on your local network during development. Turn it off if you only use HTTPS.
