// src/hooks/useCamera.js
//
// Owns the react-webcam ref, the current facingMode (with automatic
// environment -> user fallback), and exposes readiness/error state.
// Does NOT touch OpenCV - purely camera plumbing.

import { useCallback, useRef, useState } from "react";
import {
  getPreviewConstraints,
  getVideoTrackFromVideoElement,
  stopVideoElementStream,
} from "../scanner/CameraService";

export function useCamera() {
  const webcamRef = useRef(null);
  const [facingMode, setFacingMode] = useState("environment");
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const attemptedFallbackRef = useRef(false);

  const videoConstraints = getPreviewConstraints(facingMode);

  const handleUserMedia = useCallback(() => {
    setCameraReady(true);
    setCameraError(null);
  }, []);

  const handleUserMediaError = useCallback(
    (err) => {
      console.error("Camera error", err);

      // If the rear camera isn't available, silently retry once with the
      // front camera before surfacing an error to the user.
      if (facingMode === "environment" && !attemptedFallbackRef.current) {
        attemptedFallbackRef.current = true;
        setFacingMode("user");
        return;
      }

      setCameraReady(false);
      setCameraError("Camera permission denied or camera unavailable.");
    },
    [facingMode],
  );

  const getVideoElement = useCallback(() => {
    return webcamRef.current?.video || null;
  }, []);

  const getVideoTrack = useCallback(() => {
    return getVideoTrackFromVideoElement(getVideoElement());
  }, [getVideoElement]);

  const stopCamera = useCallback(() => {
    stopVideoElementStream(getVideoElement());
    setCameraReady(false);
  }, [getVideoElement]);

  return {
    webcamRef,
    facingMode,
    videoConstraints,
    cameraReady,
    cameraError,
    handleUserMedia,
    handleUserMediaError,
    getVideoElement,
    getVideoTrack,
    stopCamera,
  };
}
