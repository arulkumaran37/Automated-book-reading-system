import React, { useRef, useState, useEffect, useCallback } from "react";
const LANG_OPTIONS = [
  { code: "eng", label: "English" },
  { code: "hin", label: "Hindi" },
  { code: "tam", label: "Tamil" },
];

const ALIGN_TOLERANCE = {
  centerOffset: 0.08,
  minFill: 0.55,
  maxFill: 0.92,
};

const STABLE_MS_REQUIRED = 900;

export default function BookScanner({ onTextExtracted, onCancel }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const analysisTimerRef = useRef(null);
  const stableSinceRef = useRef(null);
  const lastSpokenRef = useRef("");
  const lastSpokenAtRef = useRef(0);

  const [status, setStatus] = useState("idle"); // idle | guiding | capturing | processing | done | error
  const [guidance, setGuidance] = useState("");
  const [capturedImage, setCapturedImage] = useState(null);
  const [extractedText, setExtractedText] = useState("");
  const [languages, setLanguages] = useState(["eng"]);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [cameraError, setCameraError] = useState(null);

  const speak = useCallback((text, { force = false, priority = false } = {}) => {
    if (!("speechSynthesis" in window)) return;
    const now = Date.now();
    if (!force && text === lastSpokenRef.current && now - lastSpokenAtRef.current < 1800) {
      return;
    }
    if (priority) window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
    lastSpokenRef.current = text;
    lastSpokenAtRef.current = now;
  }, []);

  const startCamera = useCallback(async () => {
    try {
      setCameraError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setStatus("guiding");
      speak("Camera ready. Looking for the book.", { force: true });
    } catch (err) {
      setCameraError(err.message || "Could not access camera");
      setStatus("error");
      speak("Could not access the camera. Please check permissions.", { force: true, priority: true });
    }
  }, [speak]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (analysisTimerRef.current) {
      clearInterval(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const detectPageBox = useCallback((ctx, w, h) => {
    const cols = 32;
    const rows = 24;
    const stepX = w / cols;
    const stepY = h / rows;
    const samples = [];

    let totalBrightness = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = Math.floor(c * stepX + stepX / 2);
        const y = Math.floor(r * stepY + stepY / 2);
        const d = ctx.getImageData(x, y, 1, 1).data;
        const brightness = (d[0] + d[1] + d[2]) / 3;
        samples.push({ x, y, brightness });
        totalBrightness += brightness;
      }
    }
    const avgBrightness = totalBrightness / samples.length;
    const threshold = avgBrightness + 12;
    const brightPoints = samples.filter((s) => s.brightness > threshold);

    if (brightPoints.length < samples.length * 0.15) {
      return null;
    }

    const xs = brightPoints.map((p) => p.x);
    const ys = brightPoints.map((p) => p.y);
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
      coverage: brightPoints.length / samples.length,
    };
  }, []);

  const analyzeFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;

    const w = (canvas.width = video.videoWidth);
    const h = (canvas.height = video.videoHeight);
    if (!w || !h) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, w, h);

    const box = detectPageBox(ctx, w, h);

    if (!box) {
      setGuidance("Looking for the book…");
      speak("Looking for the book. Hold the page in front of the camera.");
      stableSinceRef.current = null;
      return;
    }

    const boxW = box.maxX - box.minX;
    const boxH = box.maxY - box.minY;
    const boxCenterX = box.minX + boxW / 2;
    const boxCenterY = box.minY + boxH / 2;
    const frameCenterX = w / 2;
    const frameCenterY = h / 2;

    const offsetX = (boxCenterX - frameCenterX) / w;
    const offsetY = (boxCenterY - frameCenterY) / h;
    const fillRatio = (boxW * boxH) / (w * h);

    let message = null;

    if (fillRatio < ALIGN_TOLERANCE.minFill) {
      message = "Move closer to the book.";
    } else if (fillRatio > ALIGN_TOLERANCE.maxFill) {
      message = "Move back a little.";
    } else if (offsetX < -ALIGN_TOLERANCE.centerOffset) {
      message = "Move the camera right.";
    } else if (offsetX > ALIGN_TOLERANCE.centerOffset) {
      message = "Move the camera left.";
    } else if (offsetY < -ALIGN_TOLERANCE.centerOffset) {
      message = "Move the camera down.";
    } else if (offsetY > ALIGN_TOLERANCE.centerOffset) {
      message = "Move the camera up.";
    }

    if (message) {
      setGuidance(message);
      speak(message);
      stableSinceRef.current = null;
      return;
    }

    setGuidance("Hold steady…");
    if (!stableSinceRef.current) {
      stableSinceRef.current = Date.now();
      speak("Good. Hold steady.", { force: true });
    } else if (Date.now() - stableSinceRef.current >= STABLE_MS_REQUIRED) {
      stableSinceRef.current = null;
      captureAndProcess(box, w, h);
    }
  }, [detectPageBox, speak]);

  useEffect(() => {
    if (status !== "guiding") return;
    analysisTimerRef.current = setInterval(analyzeFrame, 120);
    return () => clearInterval(analysisTimerRef.current);
  }, [status, analyzeFrame]);

  const captureAndProcess = useCallback(
    async (box, w, h) => {
      setStatus("capturing");
      speak("Captured. Processing now.", { force: true, priority: true });
      clearInterval(analysisTimerRef.current);

      const video = videoRef.current;
      const cropCanvas = document.createElement("canvas");
      const pad = 0.03;
      const cropX = Math.max(0, box.minX - w * pad);
      const cropY = Math.max(0, box.minY - h * pad);
      const cropW = Math.min(w - cropX, box.maxX - box.minX + w * pad * 2);
      const cropH = Math.min(h - cropY, box.maxY - box.minY + h * pad * 2);

      cropCanvas.width = cropW;
      cropCanvas.height = cropH;
      const cropCtx = cropCanvas.getContext("2d");
      cropCtx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

      const imgData = cropCtx.getImageData(0, 0, cropW, cropH);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.35 + 128));
        d[i] = d[i + 1] = d[i + 2] = contrasted;
      }
      cropCtx.putImageData(imgData, 0, 0);

      const dataUrl = cropCanvas.toDataURL("image/png");
      setCapturedImage(dataUrl);
      setStatus("processing");
      runOcr(dataUrl);
    },
    [speak]
  );

  const runOcr = useCallback(
    async (imageDataUrl) => {
      try {
        const Tesseract = (await import('tesseract.js')).default;
        const langString = languages.join("+");
        const { data } = await Tesseract.recognize(imageDataUrl, langString, {
          logger: (m) => {
            if (m.status === "recognizing text") {
              setOcrProgress(Math.round(m.progress * 100));
            }
          },
        });
        const text = (data.text || "").trim();
        setExtractedText(text);
        setStatus("done");
        if (text.length === 0) {
          speak("No text found. Let's try again.", { force: true, priority: true });
        } else {
          speak("Text found. Reading now.", { force: true, priority: true });
          if (onTextExtracted) {
            onTextExtracted(text, imageDataUrl);
          }
        }
      } catch (err) {
        setStatus("error");
        setCameraError(err.message || "OCR failed");
        speak("Something went wrong reading the page. Let's try again.", { force: true, priority: true });
      }
    },
    [languages, speak, onTextExtracted]
  );

  const retryScan = useCallback(() => {
    setCapturedImage(null);
    setExtractedText("");
    setOcrProgress(0);
    setCameraError(null);
    setStatus("guiding");
    speak("Looking for the book.", { force: true, priority: true });
  }, [speak]);

  const toggleLanguage = (code) => {
    setLanguages((prev) =>
      prev.includes(code) && prev.length > 1 ? prev.filter((c) => c !== code) : (prev.includes(code) ? prev : [...prev, code])
    );
  };

  // We embed the user's inline styles to perfectly match their provided code.
  const styles = {
    wrap: {
      width: '100%',
      margin: "0 auto",
      fontFamily: "system-ui, sans-serif",
      color: "#1a1a1a",
    },
    title: { fontSize: 22, marginBottom: 12 },
    langRow: { display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" },
    langChip: {
      padding: "6px 14px",
      borderRadius: 20,
      border: "1px solid #999",
      background: "#fff",
      cursor: "pointer",
      fontSize: 14,
    },
    langChipActive: { background: "#1a1a1a", color: "#fff", borderColor: "#1a1a1a" },
    videoBox: {
      position: "relative",
      width: "100%",
      aspectRatio: "4 / 3",
      background: "#000",
      borderRadius: 12,
      overflow: "hidden",
    },
    video: { width: "100%", height: "100%", objectFit: "cover" },
    guidanceOverlay: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      padding: "12px 16px",
      background: "rgba(0,0,0,0.6)",
      color: "#fff",
      fontSize: 16,
      textAlign: "center",
    },
    controls: { marginTop: 16, display: "flex", gap: 10 },
    primaryBtn: {
      flex: 1,
      padding: "12px 16px",
      borderRadius: 8,
      border: "none",
      background: "#1a1a1a",
      color: "#fff",
      fontSize: 16,
      cursor: "pointer",
    },
    secondaryBtn: {
      flex: 1,
      padding: "12px 16px",
      borderRadius: 8,
      border: "1px solid #999",
      background: "#fff",
      color: "#1a1a1a",
      fontSize: 16,
      cursor: "pointer",
    },
    statusLine: { marginTop: 10, fontSize: 14, color: "#555", minHeight: 20 },
    preview: { width: "100%", marginTop: 16, borderRadius: 8, border: "1px solid #ddd" },
    textBox: {
      marginTop: 16,
      padding: 14,
      background: "#f7f7f5",
      borderRadius: 8,
      border: "1px solid #e0e0dc",
      fontSize: 15,
      lineHeight: 1.5,
    },
  };

  return (
    <div style={styles.wrap}>
      <div style={styles.langRow} role="group" aria-label="OCR languages">
        {LANG_OPTIONS.map((l) => (
          <button
            key={l.code}
            onClick={(e) => { e.preventDefault(); toggleLanguage(l.code); }}
            aria-pressed={languages.includes(l.code)}
            style={{
              ...styles.langChip,
              ...(languages.includes(l.code) ? styles.langChipActive : {}),
            }}
          >
            {l.label}
          </button>
        ))}
      </div>

      <div style={styles.videoBox}>
        <video ref={videoRef} playsInline muted style={styles.video} />
        <canvas ref={canvasRef} style={{ display: "none" }} />
        {status === "guiding" && (
          <div style={styles.guidanceOverlay} role="status" aria-live="polite">
            {guidance || "Looking for the book…"}
          </div>
        )}
      </div>

      <div style={styles.controls}>
        {status === "idle" && (
          <button style={styles.primaryBtn} onClick={(e) => { e.preventDefault(); startCamera(); }}>
            Start Scanning
          </button>
        )}
        {(status === "guiding" || status === "capturing" || status === "processing") && (
          <button style={styles.secondaryBtn} onClick={(e) => { e.preventDefault(); stopCamera(); }}>
            Stop Camera
          </button>
        )}
        {(status === "done" || status === "error") && (
          <button style={styles.primaryBtn} onClick={(e) => { e.preventDefault(); retryScan(); }}>
            Scan Again
          </button>
        )}
      </div>

      <div aria-live="polite" style={styles.statusLine}>
        {status === "capturing" && "Capturing image…"}
        {status === "processing" && `Reading text… ${ocrProgress}%`}
        {status === "error" && (cameraError || "Something went wrong.")}
      </div>

      {capturedImage && status !== "guiding" && (
        <img src={capturedImage} alt="Captured page" style={styles.preview} />
      )}

      {extractedText && (
        <div style={styles.textBox}>
          <h3 style={{ margin: "0 0 8px" }}>Extracted Text</h3>
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{extractedText}</p>
        </div>
      )}
    </div>
  );
}
