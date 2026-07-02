// src/scanner/OCRService.js
//
// Wraps Tesseract.js as a true singleton worker: created once, reused for
// every scan, and only ever torn down explicitly (e.g. when leaving the
// scanner page). This avoids the multi-second re-init cost (and the UI
// jank it causes) on every single capture.

import { createWorker } from "tesseract.js";

let workerPromise = null;
let currentLogger = null;

async function getWorker() {
  if (workerPromise) return workerPromise;

  workerPromise = (async () => {
    const worker = await createWorker("eng", 1, {
      logger: (m) => {
        if (currentLogger) currentLogger(m);
      },
    });
    await worker.setParameters({ tessedit_pageseg_mode: "6" });
    return worker;
  })();

  return workerPromise;
}

/**
 * Runs OCR on a File/Blob. `onProgress(percent)` and `onLog(message)`
 * are optional callbacks fired during recognition.
 */
export async function recognizeImage(fileOrBlob, { onProgress, onLog } = {}) {
  const worker = await getWorker();

  currentLogger = (m) => {
    if (m.status === "recognizing text" && typeof m.progress === "number") {
      onProgress?.(Math.round(m.progress * 100));
    } else if (m.status) {
      onLog?.(m.status);
    }
  };

  try {
    const { data } = await worker.recognize(fileOrBlob);
    return data;
  } finally {
    currentLogger = null;
  }
}

/** Filters low-confidence words and rejoins clean paragraphs. */
export function filterOcrResult(data, confidenceThreshold = 60) {
  if (!data) return "";

  // Tesseract.js v5 exposes data.blocks; fall back to data.text if blocks
  // aren't present for some reason.
  if (!data.blocks) return (data.text || "").trim();

  const paragraphs = [];
  for (const block of data.blocks) {
    for (const paragraph of block.paragraphs || []) {
      const lines = [];
      for (const line of paragraph.lines || []) {
        const words = (line.words || [])
          .filter((w) => w && w.confidence >= confidenceThreshold)
          .map((w) => w.text.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "").trim())
          .filter(Boolean);
        if (words.length) lines.push(words.join(" "));
      }
      if (lines.length) paragraphs.push(lines.join("\n"));
    }
  }
  return paragraphs.join("\n\n").trim();
}

/** Terminates and clears the singleton worker. Call on unmount/navigate away. */
export async function terminateOCRWorker() {
  if (!workerPromise) return;
  try {
    const worker = await workerPromise;
    await worker.terminate();
  } catch (e) {
    // ignore
  } finally {
    workerPromise = null;
    currentLogger = null;
  }
}
