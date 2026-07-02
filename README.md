# BlindBook Scanner — Rewrite

A modular, performance-conscious rewrite of the book scanner, split into
services, hooks, and presentational components instead of one 2200-line
component.

## 1. Install dependencies

```bash
npm install react-webcam tesseract.js react-router-dom
```

Tailwind is assumed to already be configured in the project (the original
code used Tailwind utility classes). If it isn't:

```bash
npm install -D tailwindcss postcss autoprefixer
npx tailwindcss init -p
```

## 2. Add OpenCV.js

Load OpenCV.js as a global script rather than importing it as an npm
package — this is the standard, most reliable way to use it in the
browser and avoids bundler issues. In `index.html`, before your app's
script tag:

```html
<script async src="https://docs.opencv.org/4.9.0/opencv.js"></script>
```

`src/utils/opencv.js` (`waitForOpenCv`) already polls for `window.cv` to
become ready, so no other wiring is needed.

## 3. File layout

```
src/
├── components/
│   ├── BookScanner.jsx      # top-level composition, keyboard shortcuts
│   ├── CameraPreview.jsx    # react-webcam + overlay wrapper
│   ├── OverlayCanvas.jsx    # draws the orange quad, redraws only on change
│   ├── ScannerControls.jsx  # capture / retry / cancel buttons + status
│   └── OCRProgress.jsx      # progress bar + log panel
│
├── scanner/
│   ├── CameraService.js     # preview vs capture constraints, res switching
│   ├── DocumentDetector.js  # OpenCV corner detection w/ Mat reuse
│   ├── ImageProcessor.js    # perspective warp + OCR enhancement pipeline
│   ├── OCRService.js        # singleton Tesseract worker
│   ├── VoiceGuide.js        # throttled, state-change-based speech queue
│   └── StorageService.js    # localStorage read/write (unchanged key format)
│
├── hooks/
│   ├── useCamera.js         # webcam ref, facingMode fallback, ready state
│   └── useScanner.js        # detection interval + capture/OCR state machine
│
└── utils/
    ├── opencv.js             # waitForOpenCv loader
    └── helpers.js            # uid, quad math, misc
```

## 4. Why this fixes the freezing/black-screen issues

- **No more `requestAnimationFrame` OpenCV loop.** Detection now runs on
  `setInterval(..., 280ms)` in `useScanner.js`, guarded by a busy-flag so a
  slow pass never overlaps the next tick. The main thread always gets idle
  time between passes — this alone removes the "browser freezes" and "high
  CPU" symptoms.
- **Detection never touches Full HD frames.** The live stream is requested
  at 640×480 (`CameraService.getPreviewConstraints`), and detection reads
  that same small frame. The camera's video track is only bumped to
  1920×1080 for the ~200ms window around an actual capture
  (`boostTrackToCaptureResolution`), then immediately dropped back down.
- **OpenCV Mats are reused, not endlessly allocated.** `DocumentDetector`
  keeps its gray/edged/kernel/hierarchy buffers alive across calls and
  only reallocates them if the input size changes; every mat created
  per-call (contours, approx polygons) is deleted immediately.
- **OCR runs once, on the worker, off the interaction path.** The
  Tesseract worker is created lazily one time (`OCRService.js`) and reused
  for every scan — no repeated multi-second `load()/initialize()` calls.
  OCR itself is inherently async so it never blocks rendering, and the
  progress bar reflects real Tesseract progress events.
- **Voice guidance is now a real queue, not a fire-and-forget spam.**
  `VoiceGuide.speak()` only calls `speechSynthesis.cancel()`/`speak()` when
  the message actually changed or its own throttle window has elapsed —
  it's driven by state *transitions* in `evaluateDetection`, not by every
  detection tick.
- **The overlay canvas doesn't run its own render loop.** `OverlayCanvas`
  redraws only when the `quad` prop changes (i.e., once per detection
  tick, not once per animation frame) and only resizes its backing buffer
  when its container's actual size changes (via `ResizeObserver`).
- **A single `processingRef` lock prevents duplicate/overlapping
  captures** — auto-capture and the manual Capture button both funnel
  through the same guarded `runCapturePipeline`.
- **`facingMode: "environment"` now has a real fallback.** `useCamera`
  catches the `onUserMediaError` from an unavailable rear camera and
  retries once with `"user"`, which is why the camera used to show a
  black screen / never open on desktops and some Android devices.

## 5. Behavior preserved

- Live camera preview, orange quad overlay, auto-capture on stability,
  manual capture button.
- Perspective correction → grayscale → shadow removal → denoise →
  adaptive threshold → sharpen → upscale → deskew → contrast → OCR.
- All voice guidance messages (move closer/back/left/right/up/down, hold
  still, capturing, reading text, done, errors).
- OCR progress indicator and log panel.
- `localStorage` keys unchanged: `uploadedBooks_${username}` and
  `continueReading_${username}`.
- Navigates to `/reader/:id` after a successful scan.
- Keyboard accessibility: Space to capture, Esc to cancel, Ctrl/Cmd+R to
  retry.

## 6. Usage

```jsx
// e.g. in your router config
import BookScanner from "./components/BookScanner";

<Route path="/scan" element={<BookScanner />} />
```

No other props are required — `BookScanner` wires `useCamera` and
`useScanner` together internally.
