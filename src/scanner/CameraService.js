// src/scanner/CameraService.js
//
// Centralizes all camera constraint logic:
//  - Live preview runs at a small 640x480 resolution to keep decode/draw
//    cheap and the browser responsive.
//  - Right before capture we bump the SAME track up to 1920x1080 via
//    track.applyConstraints(), grab one Full HD frame, then drop back
//    down to the preview resolution. OpenCV never touches the 1080p
//    stream during live detection - only the single captured frame.
//  - facingMode automatically falls back from "environment" to "user"
//    if the rear camera isn't available (common on laptops/desktops).

export const PREVIEW_WIDTH = 640;
export const PREVIEW_HEIGHT = 480;
export const CAPTURE_WIDTH = 1920;
export const CAPTURE_HEIGHT = 1080;

export function getPreviewConstraints(facingMode = "environment") {
  return {
    facingMode: facingMode === "environment" ? { ideal: "environment" } : "user",
    width: { ideal: PREVIEW_WIDTH },
    height: { ideal: PREVIEW_HEIGHT },
  };
}

export function getCaptureConstraints(facingMode = "environment") {
  return {
    facingMode: facingMode === "environment" ? { ideal: "environment" } : "user",
    width: { ideal: CAPTURE_WIDTH },
    height: { ideal: CAPTURE_HEIGHT },
  };
}

/**
 * Temporarily raises a live MediaStreamTrack to Full HD, waits for the
 * change to take effect, then returns a restore() function that drops it
 * back to preview resolution.
 */
export async function boostTrackToCaptureResolution(track, facingMode) {
  if (!track || typeof track.applyConstraints !== "function") {
    return async () => {};
  }
  try {
    await track.applyConstraints(getCaptureConstraints(facingMode));
    // Give the camera hardware a moment to actually reconfigure.
    await new Promise((r) => setTimeout(r, 180));
  } catch (e) {
    // Some browsers/cameras reject mid-stream constraint changes.
    // Capture will simply proceed at whatever resolution is live.
    console.warn("Could not boost track to capture resolution", e);
  }

  return async function restore() {
    try {
      await track.applyConstraints(getPreviewConstraints(facingMode));
    } catch (e) {
      console.warn("Could not restore preview resolution", e);
    }
  };
}

/**
 * Determines whether the browser/device actually exposes an environment
 * (rear) camera. Used to decide whether to attempt the "environment"
 * facing mode at all before falling back to "user".
 */
export async function hasEnvironmentCamera() {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return true; // optimistic
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some((d) => d.kind === "videoinput");
  } catch {
    return true;
  }
}

export function getVideoTrackFromVideoElement(videoEl) {
  const stream = videoEl?.srcObject;
  if (!stream) return null;
  const tracks = stream.getVideoTracks();
  return tracks && tracks.length ? tracks[0] : null;
}

export function stopVideoElementStream(videoEl) {
  const stream = videoEl?.srcObject;
  if (!stream) return;
  stream.getTracks().forEach((t) => t.stop());
  videoEl.srcObject = null;
}
