import React, { useRef, useState, useEffect, useCallback } from "react";
import Webcam from "react-webcam";
import * as cocoSsd from "@tensorflow-models/coco-ssd";
import "@tensorflow/tfjs";
import Tesseract from "tesseract.js";
import { useNavigate } from "react-router-dom";

const CENTER_TOLERANCE = 0.2; // 20% from center
const MIN_WIDTH_RATIO = 0.4; // Book should cover at least 40% of the screen width

export default function VoiceScanner() {
  const webcamRef = useRef(null);
  const navigate = useNavigate();
  const [model, setModel] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isProcessingOCR, setIsProcessingOCR] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [feedback, setFeedback] = useState("Loading AI models. Please wait...");

  // Audio guidance tracking
  const lastSpeakTime = useRef(0);
  const holdStillStartTime = useRef(null);

  // 1. Initialize Text-to-Speech
  const speak = useCallback((text) => {
    const now = Date.now();
    // Throttle speech so it doesn't overlap constantly
    if (now - lastSpeakTime.current < 2000) return;

    window.speechSynthesis.cancel(); // Stop current speech
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.1;
    window.speechSynthesis.speak(utterance);
    lastSpeakTime.current = now;
    setFeedback(text);
  }, []);

  // 2. Load the Object Detection Model
  useEffect(() => {
    const loadModel = async () => {
      try {
        const loadedModel = await cocoSsd.load();
        setModel(loadedModel);
        speak("Model loaded. Please point your camera at a book.");
        setIsScanning(true);
      } catch (err) {
        console.error("Failed to load model:", err);
        setFeedback("Failed to load AI model.");
      }
    };
    loadModel();

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [speak]);

  // 3. Process Video Frames
  const detectBook = useCallback(async () => {
    if (!model || !isScanning || isProcessingOCR) return;
    if (webcamRef.current && webcamRef.current.video.readyState === 4) {
      const video = webcamRef.current.video;
      const predictions = await model.detect(video);

      // Look for a book (coco-ssd class is usually 'book')
      const book = predictions.find((p) => p.class === "book" && p.score > 0.5);

      if (!book) {
        speak("No book detected. Move your phone around slowly.");
        holdStillStartTime.current = null;
      } else {
        // We found a book! Analyze its position.
        const [x, y, width, height] = book.bbox;
        const videoWidth = video.videoWidth;
        const videoHeight = video.videoHeight;

        // Calculate center of the book relative to the video frame
        const bookCenterX = x + width / 2;
        const bookCenterY = y + height / 2;

        const frameCenterX = videoWidth / 2;
        const frameCenterY = videoHeight / 2;

        // Define target zones
        const minX = frameCenterX - videoWidth * CENTER_TOLERANCE;
        const maxX = frameCenterX + videoWidth * CENTER_TOLERANCE;
        const minY = frameCenterY - videoHeight * CENTER_TOLERANCE;
        const maxY = frameCenterY + videoHeight * CENTER_TOLERANCE;

        let command = "";

        if (bookCenterX < minX) command = "Move camera left.";
        else if (bookCenterX > maxX) command = "Move camera right.";
        else if (bookCenterY < minY) command = "Move camera up.";
        else if (bookCenterY > maxY) command = "Move camera down.";
        else if (width / videoWidth < MIN_WIDTH_RATIO) command = "Move closer.";
        else {
          command = "Perfect. Hold still.";

          if (!holdStillStartTime.current) {
            holdStillStartTime.current = Date.now();
          } else if (Date.now() - holdStillStartTime.current > 2500) {
            // Held still for 2.5 seconds! Take the picture.
            setIsScanning(false);
            captureAndRead(video);
            return;
          }
        }

        if (command !== "Perfect. Hold still.") {
          holdStillStartTime.current = null;
        }

        speak(command);
      }
    }

    // Loop
    if (isScanning && !isProcessingOCR) {
      requestAnimationFrame(detectBook);
    }
  }, [model, isScanning, isProcessingOCR, speak]);

  // Start the loop once scanning is active
  useEffect(() => {
    if (isScanning && model) {
      const timeoutId = setTimeout(() => detectBook(), 1000); // give video time to render
      return () => clearTimeout(timeoutId);
    }
  }, [isScanning, model, detectBook]);

  // 4. Capture & OCR
  const captureAndRead = async (video) => {
    speak("Capturing image. Please wait while I read the text.");
    setIsProcessingOCR(true);

    // Get screenshot
    
const scale = 2;

const canvas = document.createElement("canvas");
canvas.width = width * scale;
canvas.height = height * scale;

const ctx = canvas.getContext("2d");
ctx.filter = "contrast(180%) brightness(110%)";

ctx.drawImage(
    video,
    x,
    y,
    width,
    height,
    0,
    0,
    width,
    height
);

const imageData = ctx.getImageData(
    0,
    0,
    canvas.width,
    canvas.height
);

const d = imageData.data;

for (let i = 0; i < d.length; i += 4) {

    const gray =
        d[i] * 0.299 +
        d[i + 1] * 0.587 +
        d[i + 2] * 0.114;

    const value = gray > 160 ? 255 : 0;

    d[i] =
    d[i + 1] =
    d[i + 2] = value;
}

ctx.putImageData(imageData,0,0);

const imageSrc = canvas.toDataURL("image/png");
    try {
      const result = await Tesseract.recognize(imageSrc, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text") {
             tessedit_pageseg_mode: 6,
            setOcrProgress(Math.round(m.progress * 100));
          }
        },
      });

const extractedText = result.data.words
  .filter(word => word.confidence > 70)
  .map(word => word.text)
  .join(" ");

      if (!extractedText) {
        speak("I could not read any text. Let's try again.");
        setIsProcessingOCR(false);
        setIsScanning(true);
        return;
      }

      speak("Scanning complete. Opening your book now.");

      // Save book
      const activeUser = localStorage.getItem("username") || "Guest";
      const STORAGE_KEY = `uploadedBooks_${activeUser}`;
      const books = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");

      const newBook = {
        id: Date.now().toString(),
        title: `Scanned Page ${new Date().toLocaleTimeString()}`,
        cover: imageSrc,
        content: extractedText,
      };

      document.body.appendChild(new Image()).src = imageSrc;

      books.push(newBook);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
      localStorage.setItem(`continueReading_${activeUser}`, newBook.id);

      // Navigate to reader
      navigate(`/reader/${newBook.id}`);
    } catch (err) {
      console.error(err);
      speak("An error occurred while reading the text.");
      setIsProcessingOCR(false);
      setIsScanning(true);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-stone-900 w-full relative overflow-hidden">
      {/* Top Bar */}
      <div className="absolute top-0 left-0 right-0 p-8 flex justify-between items-center z-10 bg-gradient-to-b from-black/70 to-transparent">
        <button
          onClick={() => navigate("/")}
          className="text-white hover:text-orange-400 transition-colors font-medium text-lg px-4 py-2 bg-black/30 rounded-xl"
        >
          ← Cancel Scan
        </button>
        <div className="text-white font-serif text-xl">Voice Scanner</div>
      </div>

      {/* Camera Feed */}
  <Webcam
    ref={webcamRef}
    screenshotFormat="image/png"
    screenshotQuality={1}
    videoConstraints={{
        facingMode: "environment",
        width: 1920,
        height: 1080
    }}
/>

      {/* Guidelines Overlay */}
      {!isProcessingOCR && (
        <div className="absolute inset-0 border-[10px] border-orange-500/30 pointer-events-none rounded-3xl m-8">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border-4 border-white/50 w-3/4 h-1/2 rounded-2xl flex items-center justify-center">
            <span className="text-white/50 font-bold text-2xl tracking-widest">
              +
            </span>
          </div>
        </div>
      )}

      {/* Feedback Overlay */}
      <div className="absolute bottom-16 left-8 right-8 z-10 text-center">
        {isProcessingOCR ? (
          <div className="bg-stone-800/90 p-8 rounded-3xl border border-stone-700 shadow-2xl inline-block max-w-md w-full">
            <h2 className="text-3xl text-white font-serif mb-4">
              Reading Text...
            </h2>
            <div className="w-full bg-stone-700 rounded-full h-3 mb-2">
              <div
                className="bg-orange-500 h-3 rounded-full transition-all duration-300"
                style={{ width: `${ocrProgress}%` }}
              ></div>
            </div>
            <p className="text-stone-400 font-medium">
              {ocrProgress}% Complete
            </p>
          </div>
        ) : (
          <div className="bg-black/60 px-8 py-4 rounded-full text-white text-2xl font-medium inline-block shadow-lg border border-white/10 backdrop-blur-md">
            {feedback}
          </div>
        )}
      </div>
    </div>
  );
}
