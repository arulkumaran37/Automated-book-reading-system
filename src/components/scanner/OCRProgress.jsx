import React, { memo } from "react";

function OCRProgress({ progress, log }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm text-gray-400">OCR Progress</div>
        <div className="text-sm font-semibold text-orange-400">{progress}%</div>
      </div>
      <div className="w-full h-2 bg-gray-600 rounded-full overflow-hidden">
        <div
          className="h-full bg-orange-500"
          style={{ width: `${progress}%`, transition: "width 200ms linear" }}
        />
      </div>
      <div className="mt-2 text-xs text-gray-300 h-20 overflow-auto p-2 bg-gray-900 rounded-md">
        {log.length ? (
          log.map((l, i) => <div key={i}>{l}</div>)
        ) : (
          <div className="text-gray-500">Logs will appear here.</div>
        )}
      </div>
    </div>
  );
}

export default memo(OCRProgress);
