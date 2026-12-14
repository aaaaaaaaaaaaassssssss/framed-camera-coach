# Frame — camera coach

An iPhone-first camera PWA inspired by Framed. Scan a live scene for an AI frame,
compose with the guide, capture, then edit with looks, adjustments, effects, and frames.

## Run locally

Serve this folder over HTTPS (or localhost during development). Opening `index.html`
directly as a `file://` URL will not grant camera access.

## OpenRouter

The app needs an OpenRouter key for Scan. Set it in the **Settings** panel
(Settings → paste key → Save). By default it stays in this browser session; the
optional **Remember on this device** choice saves it in this browser's local storage.
The key is never included in this repository or sent to a Frame server, but anyone
using your unlocked browser on this device could use a remembered key. It is sent to
OpenRouter only when you tap Scan. The app uses `openrouter/free`; free vision-model
availability and limits can change.

## Install on iPhone (free)

1. Publish this folder to an HTTPS static host.
2. Open the published URL in **Safari**.
3. Share → **Add to Home Screen**, then tap **Open camera** and allow camera access.

The Home Screen icon is optional; if camera access misbehaves in standalone mode,
use the site in Safari. iOS PWA camera behavior varies by iOS version.

## Publish for free (Surge)

Surge offers free HTTPS static hosting. Publishing requires a Surge account:
`npx surge . your-name.surge.sh`

## Notes

- The "Open camera" button requests permission from a user gesture.
- Camera controls depend on browser/device support: zoom and torch are enabled only when the camera exposes them.
- Captured photos open in the local editor before saving; edits are rendered into the downloaded JPEG.
- After the first AI suggestion, a small on-device image-patch tracker follows visible texture without more model calls. It can lose lock on blur, low-texture scenes, or fast movement; scan again to reacquire.
- AI and manual frame guides crop the saved photo to the shown box. When camera hardware exposes zoom, the app attempts optical zoom after the tracked frame is centered; capture remains manual. Otherwise the saved crop is digital.
- Likes/dislikes store only frame counts and crop geometry locally; a short preference summary is included in future OpenRouter prompts. No rating photos are saved.
- Photos are downloaded to the device; browser camera/Photos integration differs from a native iOS app.
- The AI guide is a suggestion, not an objectively correct composition.
