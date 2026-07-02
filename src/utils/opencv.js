// src/utils/opencv.js
// Small helper around the global OpenCV.js script. Assumes opencv.js is
// loaded via a <script> tag (e.g. in index.html) that sets window.cv.

let readyPromise = null;

/**
 * Resolves once window.cv is fully initialized (cv.Mat exists).
 * Safe to call multiple times - the underlying check only runs once.
 */
export function waitForOpenCv(timeout = 15000) {
  if (readyPromise) return readyPromise;

  readyPromise = new Promise((resolve, reject) => {
    const start = Date.now();

    const isReady = () => window.cv && window.cv.Mat;

    if (isReady()) {
      resolve(window.cv);
      return;
    }

    // OpenCV.js supports an onRuntimeInitialized callback if cv is still
    // the loader stub. We poll as a robust fallback either way.
    if (window.cv && typeof window.cv === "object") {
      window.cv["onRuntimeInitialized"] = () => resolve(window.cv);
    }

    const interval = setInterval(() => {
      if (isReady()) {
        clearInterval(interval);
        resolve(window.cv);
        return;
      }
      if (Date.now() - start > timeout) {
        clearInterval(interval);
        reject(new Error("OpenCV.js failed to load in time"));
      }
    }, 100);
  });

  return readyPromise;
}

export function isOpenCvReady() {
  return !!(window.cv && window.cv.Mat);
}
