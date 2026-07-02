import React, { useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import CameraPreview from "./CameraPreview";
import ScannerControls from "./ScannerControls";
import OCRProgress from "./OCRProgress";
import { useCamera } from "../../hooks/useCamera";
import { useScanner, ScannerPhase } from "../../hooks/useScanner";
import { PREVIEW_WIDTH, PREVIEW_HEIGHT } from "../../scanner/CameraService";

export default function BookScanner() {
  const navigate = useNavigate();

  const {
    webcamRef,
    videoConstraints,
    cameraError,
    handleUserMedia,
    handleUserMediaError,
    getVideoElement,
    getVideoTrack,
    stopCamera,
    facingMode,
  } = useCamera();

  const {
    phase,
    status,
    quad,
    ocrProgress,
    ocrLog,
    capturedPreview,
    error,
    isProcessing,
    manualCapture,
    retry,
  } = useScanner({ getVideoElement, getVideoTrack, facingMode });

  const handleCancel = useCallback(() => {
    stopCamera();
    navigate("/library");
  }, [stopCamera, navigate]);

  // Keyboard shortcuts: Space to capture, Esc to cancel, Ctrl/Cmd+R to retry.
  useEffect(() => {
    const onKey = (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        manualCapture();
      } else if (e.key === "Escape") {
        handleCancel();
      } else if (e.key === "r" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        retry();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [manualCapture, handleCancel, retry]);

  const displayError = cameraError || error;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 p-6">
      <div className="max-w-4xl mx-auto">
        <header className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-semibold">BlindBook — Scanner</h1>
          <button
            onClick={handleCancel}
            className="bg-transparent text-orange-400 border border-orange-400 px-4 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-300"
            aria-label="Cancel scanning"
          >
            Close
          </button>
        </header>

        <main className="grid md:grid-cols-2 gap-6">
          <section className="bg-black rounded-2xl border border-gray-800 overflow-hidden">
            <CameraPreview
              webcamRef={webcamRef}
              videoConstraints={videoConstraints}
              onUserMedia={handleUserMedia}
              onUserMediaError={handleUserMediaError}
              quad={quad}
              previewWidth={PREVIEW_WIDTH}
              previewHeight={PREVIEW_HEIGHT}
            />
            <ScannerControls
              status={status}
              isProcessing={isProcessing}
              onCapture={manualCapture}
              onRetry={retry}
              onCancel={handleCancel}
            />
          </section>

          <aside className="bg-gray-800 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium">Preview</h2>
              <div className="text-sm text-gray-400">High-contrast view</div>
            </div>

            <div className="bg-gray-700 rounded-xl p-2 h-64 flex items-center justify-center">
              {capturedPreview ? (
                <img
                  src={capturedPreview}
                  alt="Captured document preview"
                  className="max-h-full max-w-full rounded-md"
                />
              ) : (
                <div className="text-gray-400 text-center px-3">
                  Live preview shown on the left. The scanner auto-captures
                  once the document is detected and steady, or press Capture.
                </div>
              )}
            </div>

            <OCRProgress progress={ocrProgress} log={ocrLog} />

            <div>
              <div className="text-sm text-gray-400">Accessibility</div>
              <ul className="list-disc pl-5 text-sm text-gray-300 mt-2 space-y-1">
                <li>Large controls: Space to capture, Esc to cancel.</li>
                <li>High-contrast UI with orange highlights.</li>
                <li>Voice feedback for guidance and completion.</li>
              </ul>
            </div>

            {displayError && (
              <div className="text-sm text-red-400 bg-red-900/20 p-3 rounded-md">
                {displayError}
                <button onClick={retry} className="ml-2 underline">
                  Dismiss
                </button>
              </div>
            )}

            {phase === ScannerPhase.LOADING && (
              <div className="text-sm text-gray-400">Loading scanner engine…</div>
            )}
          </aside>
        </main>

        <footer className="mt-6 text-sm text-gray-400">
          Tip: Hold the device steady until "Perfect. Hold still." and the
          scan will capture automatically.
        </footer>
      </div>
    </div>
  );
}
