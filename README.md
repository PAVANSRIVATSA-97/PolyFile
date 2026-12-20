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

`POST /convert` accepts multipart fields `file`, `target_format` (`pdf`, `docx`, `txt`, `png`) and optional `page` (for PDF → PNG). Each request runs in its own temp directory, which is deleted after the response is sent.

Environment variables: `PORT` (default `8000`), `MAX_UPLOAD_MB` (default `50`), `CONVERSION_TIMEOUT_S` (default `120`), `PNG_DPI` (default `150`).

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
