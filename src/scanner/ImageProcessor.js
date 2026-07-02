// src/scanner/ImageProcessor.js
//
// Heavy, one-shot processing that only ever runs on the single captured
// Full HD frame - never during live preview. Every intermediate Mat is
// deleted as soon as it's no longer needed.

/** Warps `srcMat` so the given quad becomes an axis-aligned rectangle. */
export function warpPerspectiveToRect(srcMat, quadPoints) {
  const cv = window.cv;
  const [tl, tr, br, bl] = quadPoints;

  const widthA = Math.hypot(br.x - bl.x, br.y - bl.y);
  const widthB = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const maxWidth = Math.max(Math.round(widthA), Math.round(widthB));

  const heightA = Math.hypot(tr.x - br.x, tr.y - br.y);
  const heightB = Math.hypot(tl.x - bl.x, tl.y - bl.y);
  const maxHeight = Math.max(Math.round(heightA), Math.round(heightB));

  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, [
    0, 0,
    maxWidth - 1, 0,
    maxWidth - 1, maxHeight - 1,
    0, maxHeight - 1,
  ]);
  const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [
    tl.x, tl.y,
    tr.x, tr.y,
    br.x, br.y,
    bl.x, bl.y,
  ]);

  const dsize = new cv.Size(maxWidth, maxHeight);
  const M = cv.getPerspectiveTransform(srcPts, dst);
  const warped = new cv.Mat();
  cv.warpPerspective(
    srcMat,
    warped,
    M,
    dsize,
    cv.INTER_LINEAR,
    cv.BORDER_CONSTANT,
    new cv.Scalar(),
  );

  srcPts.delete();
  dst.delete();
  M.delete();
  return warped;
}

/**
 * Full enhancement pipeline for OCR readability:
 * grayscale -> shadow removal -> denoise -> adaptive threshold ->
 * sharpen -> upscale -> deskew -> contrast.
 * Returns a NEW Mat; caller owns and must delete it.
 */
export function enhanceForOCR(srcMat) {
  const cv = window.cv;

  const gray = new cv.Mat();
  if (srcMat.type() !== cv.CV_8UC1) {
    cv.cvtColor(srcMat, gray, cv.COLOR_RGBA2GRAY, 0);
  } else {
    srcMat.copyTo(gray);
  }

  // Shadow removal via morphological background subtraction.
  const background = new cv.Mat();
  const openKernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(15, 15));
  cv.morphologyEx(gray, background, cv.MORPH_OPEN, openKernel);
  const diff = new cv.Mat();
  cv.absdiff(gray, background, diff);
  cv.normalize(diff, diff, 0, 255, cv.NORM_MINMAX);

  // Edge-preserving denoise.
  const denoised = new cv.Mat();
  cv.bilateralFilter(diff, denoised, 9, 75, 75);

  // Adaptive threshold -> clean binary text.
  const thresh = new cv.Mat();
  cv.adaptiveThreshold(
    denoised,
    thresh,
    255,
    cv.ADAPTIVE_THRESH_GAUSSIAN_C,
    cv.THRESH_BINARY,
    21,
    10,
  );

  // Unsharp mask.
  const blurred = new cv.Mat();
  cv.GaussianBlur(thresh, blurred, new cv.Size(0, 0), 3);
  const sharp = new cv.Mat();
  cv.addWeighted(thresh, 1.5, blurred, -0.5, 0, sharp);

  // Upscale for better glyph resolution.
  const upscaled = new cv.Mat();
  const upSize = new cv.Size(sharp.cols * 2, sharp.rows * 2);
  cv.resize(sharp, upscaled, upSize, 0, 0, cv.INTER_CUBIC);

  // Deskew based on the largest remaining contour's minAreaRect angle.
  const angle = estimateSkewAngle(cv, upscaled);
  let deskewed = upscaled;
  let ownsDeskewed = false;
  if (Math.abs(angle) > 0.5) {
    deskewed = rotateMat(cv, upscaled, angle);
    ownsDeskewed = true;
  }

  // Contrast boost.
  const finalMat = new cv.Mat();
  deskewed.convertTo(finalMat, -1, 1.2, 0);

  // Cleanup.
  gray.delete();
  background.delete();
  openKernel.delete();
  diff.delete();
  denoised.delete();
  thresh.delete();
  blurred.delete();
  sharp.delete();
  if (ownsDeskewed) {
    deskewed.delete();
    upscaled.delete();
  } else {
    upscaled.delete();
  }

  return finalMat;
}

function estimateSkewAngle(cv, mat) {
  const edges = new cv.Mat();
  cv.Canny(mat, edges, 50, 150);
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

  let angle = 0;
  let maxArea = 0;
  for (let i = 0; i < contours.size(); i++) {
    const cnt = contours.get(i);
    const area = cv.contourArea(cnt);
    if (area > maxArea) {
      maxArea = area;
      const rect = cv.minAreaRect(cnt);
      angle = rect.angle;
      if (angle < -45) angle += 90;
    }
    cnt.delete();
  }

  edges.delete();
  contours.delete();
  hierarchy.delete();
  return angle;
}

function rotateMat(cv, mat, angle) {
  const center = new cv.Point(mat.cols / 2, mat.rows / 2);
  const M = cv.getRotationMatrix2D(center, angle, 1);
  const rotated = new cv.Mat();
  cv.warpAffine(
    mat,
    rotated,
    M,
    mat.size(),
    cv.INTER_LINEAR,
    cv.BORDER_CONSTANT,
    new cv.Scalar(255, 255, 255, 255),
  );
  M.delete();
  return rotated;
}

/** Draws a Mat onto an offscreen canvas and returns a PNG data URL. */
export function matToDataURL(mat, mime = "image/png") {
  const cv = window.cv;
  const canvas = document.createElement("canvas");
  canvas.width = mat.cols;
  canvas.height = mat.rows;
  cv.imshow(canvas, mat);
  const dataURL = canvas.toDataURL(mime);
  canvas.remove();
  return dataURL;
}

/** Reads an HTMLVideoElement/canvas frame into a cv.Mat via an offscreen canvas. */
export function frameToMat(video, targetWidth, targetHeight) {
  const cv = window.cv;
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth || video.videoWidth;
  canvas.height = targetHeight || video.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const mat = cv.imread(canvas);
  canvas.remove();
  return mat;
}
