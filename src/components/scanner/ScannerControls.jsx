import React, { memo } from "react";

function ScannerControls({ status, isProcessing, onCapture, onRetry, onCancel }) {
  return (
    <div className="p-4 bg-black/90 rounded-b-2xl">
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="text-sm text-gray-300">Status</div>
          <div className="text-lg font-medium text-white">{status}</div>
        </div>
      </div>

      <div className="flex gap-3">
        <button
          onClick={onCapture}
          disabled={isProcessing}
          className="flex-1 bg-orange-500 text-black px-4 py-3 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-orange-300 disabled:opacity-50"
        >
          {isProcessing ? "Processing…" : "Capture"}
        </button>
        <button
          onClick={onRetry}
          className="bg-gray-800 border border-gray-700 text-white px-4 py-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-300"
        >
          Scan Again
        </button>
        <button
          onClick={onCancel}
          className="bg-transparent text-orange-400 border border-orange-400 px-4 py-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-300"
        >
          Cancel
        </button>
      </div>

      <div className="mt-3 text-xs text-gray-400">
        Space to capture · Esc to cancel · Voice guidance enabled
      </div>
    </div>
  );
}

export default memo(ScannerControls);
