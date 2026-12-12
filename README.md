# JP Subtitle Reader MVP

Chrome Manifest V3 extension: lower 30% of a YouTube video → local Japanese OCR → Japanese text over the player. Translation is not connected.

## Build and install on macOS

Install Node.js 22+ and Google Chrome, then in this directory:

```sh
npm ci
npm run check
npm run build
npm run test:ocr
```

The first `npm ci` needs internet. Runtime OCR uses packaged files only.
Open `chrome://extensions`, enable **Developer mode**, select **Load unpacked**, and choose **dist/** (not the source directory). After rebuilding, click Reload on the extension card and reload the YouTube tab.

Open a video on `https://www.youtube.com/watch?...` and press Play. Wait for local model initialization. The panel shows OCR status, processing time and confidence; recognized Japanese appears underneath. **Область OCR** shows the exact frame belonging to the displayed OCR result (not a live preview); **Выключить** pauses capture. Video controls outside the small panel remain accessible.

## Actual structure

- `manifest.json`: YouTube content script, extension-page WASM CSP, one web-accessible OCR HTML entry point. No tab, screenshot, storage or broad host permissions.
- `content.js`: Shadow DOM UI inside the player, Canvas capture, pixel comparison, bounded single-flight requests, text normalization, Japanese/confidence filtering and expiration. Source, seek and SPA navigation invalidate old results.
- `ocr.html`, `ocr.js`: extension-origin iframe owns one Tesseract worker. A private MessageChannel carries frames/results; the initial handshake checks parent and YouTube origin. Worker, core and language paths are local; Blob worker URLs are disabled. `legacyCore: true` selects the full core to support legacy configuration keys embedded in the Japanese model; OEM 1 still uses LSTM recognition and the small language model.
- `scripts/build.mjs`: copies source and installed OCR assets to `dist/`.
- `scripts/smoke-ocr.cjs`: initializes both packaged browser cores with the Japanese model and checks for warnings, then recognizes a blank image through the Node worker. This does not test Chrome MV3 or Japanese recognition quality.
- `package.json`, `package-lock.json`: pinned direct dependencies and reproducible install.
- `.gitignore`: excludes build output and dependencies.

The original project contained only `content.js`, `manifest.json`, and README: capture attempt and fixed-window overlay; no OCR, dependencies, build or translation. Its mean-brightness signature could miss changes. JavaScript is retained to keep this vertical slice small; no TypeScript/Vite migration was needed.

## Manual acceptance checks in Chrome

1. On a video with clear horizontal Japanese captions in the lower 30%, enable ROI preview. Pause on a caption and compare OCR text with the captured image. The preview updates only with its matching result; the status includes the source video timestamp and marks confidence below 50% as low. Try both light and dark scenes.
2. Check normal, theater and fullscreen modes and resize the window: the panel should remain inside the player.
3. Pause before OCR finishes: the current frame must still be recognized and its text must remain visible. Seek while paused: the new frame must be recognized once, without repeatedly processing the same paused frame. Resume and seek; navigate to another video through YouTube without reloading. Previous text must disappear and late OCR results must not replace the new video's text.
4. Toggle OCR off during recognition: results must stay hidden. Enable again and verify new recognition.
5. Use a video without captions: old text should clear. Static frames are rechecked every second when OCR is idle; changed frames can start recognition every 300 ms, and only after the preceding request finishes. Capture eligibility is checked every 100 ms. Actual frequency is limited by OCR processing time.
6. Inspect the extension card for errors. In the page DevTools select the `ocr.html` frame to inspect worker/model loading. After initialization, offline OCR should continue if video frames are already buffered.

## Limits and diagnostics

Canvas capture is attempted directly. Cross-origin/tainted or protected video may fail; the panel reports the error and retries slowly. Screenshot/tab capture fallback is not implemented and would require a separate permission and capture flow.

Tesseract struggles with animation, outlines, complex backgrounds, vertical text and small characters. OCR is sparse-text mode with a basic confidence threshold; there is no fuzzy matching or multi-frame stabilization yet. Captions outside the bottom 30% are missed. Width is capped at 1280 pixels. The entire ROI is processed, so background motion can trigger extra recognition. A static frame is periodically reprocessed to catch small changes.

OCR also runs while paused: an unprocessed paused frame is recognized once, including after seeking or re-enabling OCR. In-flight recognition can finish on pause, and text stays visible until playback resumes or the frame changes. Only one recognition is active at a time. Results more than five video seconds behind are ignored; text expires after four seconds during playback. OCR taking over 60 seconds restarts its iframe/worker. Initialization and recognition can exceed the target 1–2 seconds; actual performance must be measured on real videos. Initial model load uses noticeable memory and may take several seconds. Each YouTube tab has its own worker.

No translation, API keys, remote executable code or server is used. The first version is limited to desktop `www.youtube.com`. Live YouTube behavior, fullscreen, Canvas access and accuracy require the manual checks above; the automated smoke check cannot establish those properties.

Local resource configuration follows the [Tesseract.js local installation documentation](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md) and [worker API](https://github.com/naptha/tesseract.js/blob/master/docs/api.md).

The overlay and controls are not part of OCR input: `drawImage(video, ...)` reads only video pixels, without DOM overlays, YouTube controls, or the ROI preview. They can visually cover captions for the viewer but cannot contaminate the captured image.
