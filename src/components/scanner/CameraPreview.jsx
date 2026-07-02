import React, { memo } from "react";
import Webcam from "react-webcam";
import OverlayCanvas from "./OverlayCanvas";

/**
 * Pure presentational camera surface. Receives the webcam ref/constraints
 * from useCamera and the current detection quad from useScanner - it has
 * no logic of its own beyond rendering.
 */
function CameraPreview({
  webcamRef,
  videoConstraints,
  onUserMedia,
  onUserMediaError,
  quad,
  previewWidth,
  previewHeight,
}) {
  return (
    <div className="relative w-full h-96 bg-black rounded-t-2xl overflow-hidden">
      <Webcam
        audio={false}
        ref={webcamRef}
        screenshotFormat="image/png"
        videoConstraints={videoConstraints}
        className="w-full h-96 object-cover"
        onUserMedia={onUserMedia}
        onUserMediaError={onUserMediaError}
        muted
        playsInline
      />
      <OverlayCanvas
        quad={quad}
        sourceWidth={previewWidth}
        sourceHeight={previewHeight}
      />
    </div>
  );
}

export default memo(CameraPreview);
