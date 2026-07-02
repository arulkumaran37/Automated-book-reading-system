// src/scanner/DocumentDetector.js
//
// Runs cheap, low-resolution document-edge detection. Designed to be
// driven by a setInterval (NOT requestAnimationFrame) at ~280ms so the
// main thread always has breathing room between passes.
//
// Buffers (gray/edged/kernel/hierarchy mats) are allocated once for a
// given input size and reused on every detect() call instead of being
// recreated each frame. Anything allocated fresh per-call (contours,
// approx polygons) is always explicitly deleted.

import { orderQuadPoints } from "../utils/helpers";

const DETECT_MAX_DIM = 500; // small working size keeps CPU low
const MIN_AREA_FRACTION = 0.1; // ignore tiny/noisy quads

export class DocumentDetector {
  constructor() {
    this._buffers = null; // lazily created once we know input size
    this._bufferSize = null;
  }

  _ensureBuffers(cv, width, height) {
    const key = `${width}x${height}`;
    if (this._buffers && this._bufferSize === key) return this._buffers;

    this._disposeBuffers();

    this._buffers = {
      small: new cv.Mat(),
      gray: new cv.Mat(),
      edged: new cv.Mat(),
      hierarchy: new cv.Mat(),
      kernel: cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5)),
    };
    this._bufferSize = key;
    return this._buffers;
  }

  _disposeBuffers() {
    if (!this._buffers) return;
    const { small, gray, edged, hierarchy, kernel } = this._buffers;
    [small, gray, edged, hierarchy, kernel].forEach((m) => {
      try {
        m.delete();
      } catch (e) {
        /* already deleted */
      }
    });
    this._buffers = null;
    this._bufferSize = null;
  }

  /**
   * Detects the largest 4-point document-like contour in `srcMat`
   * (expected to already be a small/cheap frame, e.g. 640x480).
   * Returns an ordered [tl, tr, br, bl] quad in srcMat's coordinate
   * space, or null if nothing suitable was found.
   */
  detect(srcMat) {
    const cv = window.cv;
    const maxDim = Math.max(srcMat.cols, srcMat.rows);
    const scale = Math.max(1, maxDim / DETECT_MAX_DIM);
    const dsize = new cv.Size(
      Math.round(srcMat.cols / scale),
      Math.round(srcMat.rows / scale),
    );

    const buf = this._ensureBuffers(cv, dsize.width, dsize.height);

    cv.resize(srcMat, buf.small, dsize, 0, 0, cv.INTER_AREA);
    cv.cvtColor(buf.small, buf.gray, cv.COLOR_RGBA2GRAY, 0);
    cv.GaussianBlur(buf.gray, buf.gray, new cv.Size(5, 5), 0);
    cv.Canny(buf.gray, buf.edged, 50, 150, 3, false);
    cv.dilate(buf.edged, buf.edged, buf.kernel);
    cv.erode(buf.edged, buf.edged, buf.kernel);

    const contours = new cv.MatVector();
    cv.findContours(
      buf.edged,
      contours,
      buf.hierarchy,
      cv.RETR_LIST,
      cv.CHAIN_APPROX_SIMPLE,
    );

    let bestQuad = null;
    let maxArea = 0;
    const minArea = buf.small.cols * buf.small.rows * MIN_AREA_FRACTION;

    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i);
      const peri = cv.arcLength(cnt, true);
      const approx = new cv.Mat();
      cv.approxPolyDP(cnt, approx, 0.02 * peri, true);
      const area = cv.contourArea(approx);

      if (approx.rows === 4 && area > maxArea && area > minArea) {
        maxArea = area;
        if (bestQuad) bestQuad.delete();
        bestQuad = approx.clone();
      }

      cnt.delete();
      approx.delete();
    }
    contours.delete();

    if (!bestQuad) return null;

    const points = [];
    for (let i = 0; i < 4; i++) {
      const x = bestQuad.intPtr(i, 0)[0];
      const y = bestQuad.intPtr(i, 0)[1];
      points.push({ x: Math.round(x * scale), y: Math.round(y * scale) });
    }
    bestQuad.delete();

    return orderQuadPoints(points);
  }

  dispose() {
    this._disposeBuffers();
  }
}
