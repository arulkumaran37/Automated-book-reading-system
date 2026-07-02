// src/hooks/useScanner.js
//
// The scanner's state machine. Everything heavy (OpenCV, OCR, storage) is
// delegated to the scanner/* services; this hook just wires them together
// on a controlled schedule.
//
// Key performance decisions:
//  - Detection runs on a setInterval (DETECTION_INTERVAL_MS), never
//    requestAnimationFrame, so it can never out-pace the main thread.
//  - Detection reads a small 640x480 canvas frame - not the eventual
//    1920x1080 capture stream.
//  - Only one detection pass and only one capture/OCR pipeline can be
//    in flight at a time (via refs, not state, to avoid stale closures).
//  - Voice guidance and status text are only updated when the underlying
//    condition actually changes.

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { waitForOpenCv } from "../utils/opencv";
import { DocumentDetector } from "../scanner/DocumentDetector";
import {
  warpPerspectiveToRect,
  enhanceForOCR,
  matToDataURL,
  frameToMat,
} from "../scanner/ImageProcessor";
import { recognizeImage, filterOcrResult, terminateOCRWorker } from "../scanner/OCRService";
import { voiceGuide, VOICE_MESSAGES } from "../scanner/VoiceGuide";
import { saveScannedBook, getUsername } from "../scanner/StorageService";
import { uid, quadDelta } from "../utils/helpers";
import {
  boostTrackToCaptureResolution,
  PREVIEW_WIDTH,
  PREVIEW_HEIGHT,
} from "../scanner/CameraService";

const DETECTION_INTERVAL_MS = 280;
const STABLE_FRAMES_REQUIRED = 4; // ~4 * 280ms ≈ 1.1s of steadiness
const STABLE_DELTA_PX = 14;
const MIN_AREA_FRACTION = 0.05;
const MAX_AREA_FRACTION = 0.92;
const CENTER_TOLERANCE_FRACTION = 0.12;

export const ScannerPhase = {
  LOADING: "loading",
  SEARCHING: "searching",
  STABILIZING: "stabilizing",
  CAPTURING: "capturing",
  PROCESSING_OCR: "processing_ocr",
  DONE: "done",
  ERROR: "error",
};

export function useScanner({ getVideoElement, getVideoTrack, facingMode }) {
  const navigate = useNavigate();

  const [phase, setPhase] = useState(ScannerPhase.LOADING);
  const [status, setStatus] = useState("Initializing scanner...");
  const [quad, setQuad] = useState(null);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrLog, setOcrLog] = useState([]);
  const [capturedPreview, setCapturedPreview] = useState(null);
  const [error, setError] = useState(null);

  const detectorRef = useRef(null);
  const intervalRef = useRef(null);
  const busyDetectingRef = useRef(false); // guards overlapping detection ticks
  const processingRef = useRef(false); // guards overlapping capture/OCR pipelines
  const stabilityRef = useRef({ count: 0, lastQuad: null });
  const mountedRef = useRef(true);

  const updateStatus = useCallback((text, voiceMessage, throttleMs) => {
    setStatus(text);
    if (voiceMessage) voiceGuide.speak(voiceMessage, { throttleMs });
  }, []);

  // ---- Setup: load OpenCV once ----
  useEffect(() => {
    mountedRef.current = true;
    detectorRef.current = new DocumentDetector();

    waitForOpenCv()
      .then(() => {
        if (!mountedRef.current) return;
        setPhase(ScannerPhase.SEARCHING);
        updateStatus("Point your camera at the document.", null);
      })
      .catch((err) => {
        console.error(err);
        if (!mountedRef.current) return;
        setPhase(ScannerPhase.ERROR);
        setError("Scanner engine failed to load. Please refresh.");
        updateStatus("Scanner engine failed to load.", VOICE_MESSAGES.OPENCV_ERROR);
      });

    return () => {
      mountedRef.current = false;
      stopDetectionLoop();
      detectorRef.current?.dispose();
      terminateOCRWorker();
      voiceGuide.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopDetectionLoop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  // ---- One detection tick: cheap, low-res, interval-driven ----
  const detectionTick = useCallback(() => {
    if (busyDetectingRef.current) return;
    if (processingRef.current) return;
    const video = getVideoElement();
    if (!video || video.readyState !== 4) return;
    if (!window.cv || !window.cv.Mat) return;

    busyDetectingRef.current = true;
    try {
      const mat = frameToMat(video, PREVIEW_WIDTH, PREVIEW_HEIGHT);
      const detected = detectorRef.current.detect(mat);
      mat.delete();

      evaluateDetection(detected);
    } catch (e) {
      console.error("Detection tick error", e);
    } finally {
      busyDetectingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getVideoElement]);

  const evaluateDetection = useCallback(
    (detected) => {
      const stability = stabilityRef.current;

      if (!detected) {
        stability.count = 0;
        stability.lastQuad = null;
        setQuad(null);
        setPhase(ScannerPhase.SEARCHING);
        updateStatus("No document detected.", VOICE_MESSAGES.NO_DOCUMENT, 2500);
        return;
      }

      const delta = quadDelta(detected, stability.lastQuad);
      stability.count = delta < STABLE_DELTA_PX ? stability.count + 1 : 1;
      stability.lastQuad = detected;

      setQuad(detected);

      const xs = detected.map((p) => p.x);
      const ys = detected.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const area = (maxX - minX) * (maxY - minY);
      const frameArea = PREVIEW_WIDTH * PREVIEW_HEIGHT;
      const areaFraction = area / frameArea;

      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const dx = cx - PREVIEW_WIDTH / 2;
      const dy = cy - PREVIEW_HEIGHT / 2;

      if (areaFraction < MIN_AREA_FRACTION) {
        setPhase(ScannerPhase.SEARCHING);
        updateStatus("Move closer.", VOICE_MESSAGES.MOVE_CLOSER, 2000);
      } else if (areaFraction > MAX_AREA_FRACTION) {
        setPhase(ScannerPhase.SEARCHING);
        updateStatus("Move back.", VOICE_MESSAGES.MOVE_BACK, 2000);
      } else if (Math.abs(dx) > PREVIEW_WIDTH * CENTER_TOLERANCE_FRACTION) {
        setPhase(ScannerPhase.STABILIZING);
        updateStatus(
          dx > 0 ? "Move camera right." : "Move camera left.",
          dx > 0 ? VOICE_MESSAGES.MOVE_RIGHT : VOICE_MESSAGES.MOVE_LEFT,
          2000,
        );
      } else if (Math.abs(dy) > PREVIEW_HEIGHT * CENTER_TOLERANCE_FRACTION) {
        setPhase(ScannerPhase.STABILIZING);
        updateStatus(
          dy > 0 ? "Move camera down." : "Move camera up.",
          dy > 0 ? VOICE_MESSAGES.MOVE_DOWN : VOICE_MESSAGES.MOVE_UP,
          2000,
        );
      } else if (stability.count >= STABLE_FRAMES_REQUIRED) {
        setPhase(ScannerPhase.STABILIZING);
        updateStatus("Perfect. Hold still.", VOICE_MESSAGES.HOLD_STILL, 2500);
        triggerAutoCapture();
      } else {
        setPhase(ScannerPhase.STABILIZING);
        updateStatus("Document detected. Hold steady.", VOICE_MESSAGES.DOCUMENT_DETECTED, 2500);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const triggerAutoCapture = useCallback(() => {
    if (processingRef.current) return;
    runCapturePipeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Start/stop the interval-driven detection loop ----
  useEffect(() => {
    if (phase === ScannerPhase.LOADING || phase === ScannerPhase.ERROR) return;
    stopDetectionLoop();
    intervalRef.current = setInterval(detectionTick, DETECTION_INTERVAL_MS);
    return stopDetectionLoop;
  }, [phase, detectionTick, stopDetectionLoop]);

  // ---- Full capture -> process -> OCR -> save pipeline ----
  const runCapturePipeline = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    stopDetectionLoop();

    setPhase(ScannerPhase.CAPTURING);
    setOcrProgress(0);
    setOcrLog([]);
    setError(null);
    updateStatus("Capturing.", VOICE_MESSAGES.CAPTURING, 0);

    const video = getVideoElement();
    const track = getVideoTrack();
    let restorePreview = async () => {};

    try {
      if (!video) throw new Error("Camera not available.");

      restorePreview = await boostTrackToCaptureResolution(track, facingMode);

      const fullResMat = frameToMat(video, video.videoWidth, video.videoHeight);
      let detectedQuad = detectorRef.current.detect(fullResMat);

      if (!detectedQuad && stabilityRef.current.lastQuad) {
        // Fall back to scaling the last known preview-res quad up to full res.
        const scaleX = fullResMat.cols / PREVIEW_WIDTH;
        const scaleY = fullResMat.rows / PREVIEW_HEIGHT;
        detectedQuad = stabilityRef.current.lastQuad.map((p) => ({
          x: p.x * scaleX,
          y: p.y * scaleY,
        }));
      }

      if (!detectedQuad) {
        fullResMat.delete();
        throw new Error("NO_DOCUMENT");
      }

      updateStatus("Applying perspective correction.", null);
      const warped = warpPerspectiveToRect(fullResMat, detectedQuad);
      fullResMat.delete();

      setPhase(ScannerPhase.PROCESSING_OCR);
      updateStatus("Enhancing image for OCR.", null);
      const enhanced = enhanceForOCR(warped);
      warped.delete();

      const pngDataUrl = matToDataURL(enhanced, "image/png");
      enhanced.delete();
      if (mountedRef.current) setCapturedPreview(pngDataUrl);

      updateStatus("Reading text.", VOICE_MESSAGES.READING_TEXT, 0);
      const blob = await (await fetch(pngDataUrl)).blob();
      const file = new File([blob], "scan.png", { type: "image/png" });

      const ocrData = await recognizeImage(file, {
        onProgress: (p) => {
          if (mountedRef.current) setOcrProgress(p);
        },
        onLog: (msg) => {
          if (mountedRef.current) {
            setOcrLog((prev) => [...prev.slice(-49), msg]);
          }
        },
      });

      let cleaned = filterOcrResult(ocrData, 60);
      if (!cleaned || cleaned.length < 3) {
        const looser = filterOcrResult(ocrData, 30);
        if (looser.length > cleaned.length) cleaned = looser;
      }

      const id = uid();
      const firstLine = (cleaned.split("\n").find((l) => l.trim()) || "Scanned Document").slice(0, 120);
      const book = {
        id,
        title: firstLine,
        cover: pngDataUrl,
        content: cleaned,
      };

      saveScannedBook(book, getUsername());

      setPhase(ScannerPhase.DONE);
      updateStatus("Done.", VOICE_MESSAGES.DONE, 0);

      setTimeout(() => {
        if (mountedRef.current) navigate(`/reader/${id}`);
      }, 500);
    } catch (e) {
      console.error("Capture pipeline error", e);
      const isNoDocument = e?.message === "NO_DOCUMENT";
      setPhase(ScannerPhase.ERROR);
      setError(isNoDocument ? "No document found. Try again." : "Text recognition failed. Please try again.");
      updateStatus(
        isNoDocument ? "No document found. Try again." : "OCR failed. Try again.",
        isNoDocument ? VOICE_MESSAGES.NO_DOCUMENT_FOUND : VOICE_MESSAGES.OCR_ERROR,
        0,
      );
    } finally {
      await restorePreview();
      processingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getVideoElement, getVideoTrack, facingMode, navigate, stopDetectionLoop, updateStatus]);

  // ---- Public controls ----
  const manualCapture = useCallback(() => {
    if (processingRef.current) return;
    runCapturePipeline();
  }, [runCapturePipeline]);

  const retry = useCallback(() => {
    setError(null);
    setCapturedPreview(null);
    setOcrProgress(0);
    setOcrLog([]);
    stabilityRef.current = { count: 0, lastQuad: null };
    setPhase(ScannerPhase.SEARCHING);
    updateStatus("Point your camera at the document.", null);
  }, [updateStatus]);

  return {
    phase,
    status,
    quad,
    ocrProgress,
    ocrLog,
    capturedPreview,
    error,
    isProcessing: phase === ScannerPhase.CAPTURING || phase === ScannerPhase.PROCESSING_OCR,
    manualCapture,
    retry,
  };
}
