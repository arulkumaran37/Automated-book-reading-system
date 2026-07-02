import React, { useRef, useState, useEffect, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { askAI } from "./gemini";
/**
 * PetAssistant v6 — English-only voice assistant.
 *
 * Says "Hey" (or the wake word), then either the command in the same
 * utterance, or a bare "Hey" followed by the command in a separate
 * utterance within a few seconds.
 */

const WAKE_WORD = "hey";
const AWAIT_COMMAND_WINDOW_MS = 6000;

// ---------- Navigation vocabulary ----------
const ROUTE_ALIASES = {
  "/": ["home"],
  "/library": ["library", "libery"],
  "/continue-reading": ["continue reading"],
  "/settings": ["settings"],
  "/profile": ["profile", "profile page"],
  "/search": ["search"],
};

const NAV_VERB_REGEX = /\b(go(?:\s+to)?|open|show|take me to|navigate to)\b/i;
const BACK_REGEX = /\b(go back|go\s*back)\b/i;

export default function PetAssistant({
  books = [],
  onPlay,
  onPause,
  onResume,
  onStop,
  onOpenBook,
  onStartScan,
  onStartUpload,
  onSearch,
  getUsername,
}) {
  const navigate = useNavigate();
  const location = useLocation();

  const [petState, setPetState] = useState("idle"); // idle | listening | thinking | speaking | error
  const [lastHeard, setLastHeard] = useState("");
  const [muted, setMuted] = useState(false);
  const [supported, setSupported] = useState(true);

  const recognizerRef = useRef(null);
  const speakingRef = useRef(false);
  const processingRef = useRef(false);
  const awaitingCommandRef = useRef(false);
  const awaitingTimeoutRef = useRef(null);

  // ---------- Speech output ----------
  const speak = useCallback(
    (text) => {
      if (muted || !("speechSynthesis" in window) || !text) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-IN";
      utter.rate = 1.05;
      speakingRef.current = true;
      setPetState("speaking");
      utter.onend = () => {
        speakingRef.current = false;
        setPetState("idle");
      };
      window.speechSynthesis.speak(utter);
    },
    [muted],
  );

  // ---------- Local fallback for instant nav ----------
  const tryLocalNavigation = useCallback(
    (text) => {
      const lower = ` ${text.toLowerCase().trim()} `;
      if (!NAV_VERB_REGEX.test(lower)) return false;

      const candidates = [];
      for (const [path, aliases] of Object.entries(ROUTE_ALIASES)) {
        for (const alias of aliases) {
          const aliasLower = alias.toLowerCase();
          const matched = new RegExp(`\\b${escapeRegex(aliasLower)}\\b`, "i").test(lower);
          if (matched) {
            candidates.push({ path, len: aliasLower.length, idx: lower.indexOf(aliasLower) });
          }
        }
      }
      if (candidates.length === 0) return false;

      candidates.sort((a, b) => b.len - a.len || a.idx - b.idx);
      navigate(candidates[0].path);
      return true;
    },
    [navigate],
  );

  // ---------- Local fallback command handler (when AI call fails/misses) ----------
  const handleLocalFallback = useCallback(
    (text) => {
      const lower = text.toLowerCase();

      if (tryLocalNavigation(text)) {
        speak("Navigating now.");
        return;
      }
      if (BACK_REGEX.test(lower)) {
        navigate(-1);
        speak("Going back.");
        return;
      }

      const openMatch = lower.match(/\b(?:open|read)\s+(.+)/i);
      if (openMatch && books.length > 0) {
        const query = openMatch[1].trim();
        const match = books.find((b) => b.title.toLowerCase().includes(query));
        if (match && onOpenBook) {
          onOpenBook(match.id);
          speak(`Opening ${match.title}.`);
          return;
        }
      }

      const searchMatch = lower.match(/\b(?:search for|find|look for)\s+(.+)/i);
      if (searchMatch) {
        onSearch && onSearch(searchMatch[1].trim());
        navigate("/search");
        speak("Searching.");
        return;
      }

      if (/\b(read|play|start reading)\b/i.test(lower)) {
        onPlay && onPlay();
        speak("Starting to read.");
        return;
      }
      if (/\bpause\b/i.test(lower)) {
        onPause && onPause();
        speak("Paused.");
        return;
      }
      if (/\bresume\b/i.test(lower)) {
        onResume && onResume();
        speak("Resuming.");
        return;
      }
      if (/\bstop\b/i.test(lower)) {
        onStop && onStop();
        speak("Stopped.");
        return;
      }
      // Loose match ("scan"/"scanner"/"scanning") since ASR sometimes
      // appends letters to short commands.
      if (/\bscan/i.test(lower)) {
        onStartScan && onStartScan();
        speak("Opening scanner.");
        return;
      }
      if (/\bupload/i.test(lower)) {
        onStartUpload && onStartUpload();
        speak("Opening upload.");
        return;
      }
      if (/\bwhere am i\b/i.test(lower)) {
        speak(`You're on ${location.pathname === "/" ? "the home screen" : location.pathname}.`);
        return;
      }
      if (/\bhelp\b/i.test(lower)) {
        speak("You can say: go home, open library, scan a book, upload, search for a title, read, pause, resume, or stop.");
        return;
      }

      speak("Sorry, I didn't catch that. Say help to hear what I can do.");
    },
    [
      navigate, location, books, onPlay, onPause, onResume, onStop,
      onStartScan, onStartUpload, onSearch, onOpenBook, speak, tryLocalNavigation,
    ],
  );

  // ---------- Execute a flat-action intent from the AI ----------
  const executeIntent = useCallback(
    (intent) => {
      if (!intent || typeof intent !== "object") {
        console.warn("[PetAssistant] executeIntent called with invalid intent:", intent);
        return false;
      }
      switch (intent.action) {
        case "navigate_home":
          navigate("/");
          speak("Navigating home.");
          return true;
        case "navigate_library":
          navigate("/library");
          speak("Opening library.");
          return true;
        case "navigate_settings":
          navigate("/settings");
          speak("Opening settings.");
          return true;
        case "navigate_profile":
          navigate("/profile");
          speak("Opening profile.");
          return true;
        case "navigate_search":
          navigate("/search");
          speak("Opening search.");
          return true;
        case "continue_reading":
          navigate("/continue-reading");
          speak("Continuing where you left off.");
          return true;
        case "scan_book":
          onStartScan && onStartScan();
          speak("Opening scanner.");
          return true;
        case "upload_book":
          onStartUpload && onStartUpload();
          speak("Opening upload.");
          return true;
        case "play":
          onPlay && onPlay();
          speak("Starting to read.");
          return true;
        case "pause":
          onPause && onPause();
          speak("Paused.");
          return true;
        case "resume":
          onResume && onResume();
          speak("Resuming.");
          return true;
        case "stop":
          onStop && onStop();
          speak("Stopped.");
          return true;
        case "search":
          if (intent.target) {
            onSearch && onSearch(intent.target);
            navigate("/search");
            speak(`Searching for ${intent.target}.`);
            return true;
          }
          return false;
        case "open_book": {
          if (!intent.target) return false;
          const query = intent.target.toLowerCase();
          const match = books.find((b) => b.title.toLowerCase().includes(query));
          if (match && onOpenBook) {
            onOpenBook(match.id);
            speak(`Opening ${match.title}.`);
            return true;
          }
          return false;
        }
        case "none":
        default:
          return false;
      }
    },
    [navigate, speak, books, onPlay, onPause, onResume, onStop, onStartScan, onStartUpload, onSearch, onOpenBook],
  );

  // ---------- Send transcript to askAI for classification ----------
  const handleUtterance = useCallback(
    async (text) => {
      if (processingRef.current) return;
      processingRef.current = true;
      setLastHeard(text);
      setPetState("thinking");

      try {
        const intent = await askAI(text);
        const handledLocally = tryLocalNavigation(text);
        if (!handledLocally) {
          const handled = executeIntent(intent);
          if (!handled) handleLocalFallback(text);
        }
      } catch (err) {
        console.warn("[PetAssistant] AI call failed, using local fallback:", err.message);
        if (!tryLocalNavigation(text)) {
          handleLocalFallback(text);
        }
      } finally {
        processingRef.current = false;
        setPetState("idle");
      }
    },
    [tryLocalNavigation, executeIntent, handleLocalFallback],
  );

  // ---------- Speech recognizer ----------
  const startRecognizer = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-IN";

    recognition.onstart = () => {
      console.log("Recognition started");
      if (!speakingRef.current && !processingRef.current) {
        setPetState("listening");
      }
    };

    recognition.onerror = (event) => {
      console.log("Recognition error:", event);
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setSupported(false);
        setPetState("error");
      }
    };

    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      const transcript = result[0].transcript.trim();
      console.log("VOICE HEARD:", transcript);

      const lower = transcript.toLowerCase();

      // If we just heard a bare wake word, treat THIS result as the
      // command directly — no need to say "hey" again.
      if (awaitingCommandRef.current) {
        awaitingCommandRef.current = false;
        if (awaitingTimeoutRef.current) clearTimeout(awaitingTimeoutRef.current);
        handleUtterance(transcript);
        return;
      }

      if (lower.startsWith(WAKE_WORD)) {
        const command = transcript.replace(new RegExp(`^${WAKE_WORD}`, "i"), "").replace(/^[,.\s]+/, "");
        if (command) {
          handleUtterance(command);
        } else {
          speak("I'm listening.");
          awaitingCommandRef.current = true;
          if (awaitingTimeoutRef.current) clearTimeout(awaitingTimeoutRef.current);
          awaitingTimeoutRef.current = setTimeout(() => {
            awaitingCommandRef.current = false;
          }, AWAIT_COMMAND_WINDOW_MS);
        }
      }
    };

    recognition.onend = () => {
      console.log("Recognition ended");
    };

    recognizerRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      /* ignore */
    }
  }, [handleUtterance, speak]);

  useEffect(() => {
    startRecognizer();
    return () => {
      if (awaitingTimeoutRef.current) clearTimeout(awaitingTimeoutRef.current);
      if (recognizerRef.current) {
        recognizerRef.current.onend = null;
        recognizerRef.current.stop();
      }
    };
  }, []);

  useEffect(() => {
    const username = getUsername ? getUsername() : null;
    const greeting = username
      ? `Hi ${username}, I'm here whenever you need me.`
      : "Hi, I'm here whenever you need me.";
    const t = setTimeout(() => speak(greeting), 600);
    return () => clearTimeout(t);
  }, []);

  const toggleMute = () => {
    setMuted((m) => {
      const next = !m;
      if (!next) speak("Voice on.");
      return next;
    });
  };

  return (
    <div style={petStyles.wrap} role="complementary" aria-label="Voice assistant">
      <button
        style={{ ...petStyles.petButton, ...stateStyles[petState] }}
        onClick={toggleMute}
        aria-pressed={!muted}
        aria-label={
          muted
            ? "Voice assistant muted. Tap to unmute."
            : `Voice assistant ${petState}. Say Hey followed by what you need.`
        }
        title="Say 'Hey' followed by a command"
      >
        <PetFace state={petState} muted={muted} />
      </button>

      <div aria-live="polite" style={petStyles.srOnly}>
        {!supported && "Voice assistant is not supported in this browser."}
        {supported && lastHeard && `Heard: ${lastHeard}`}
      </div>

      {!supported && (
        <div style={petStyles.unsupportedNote} role="alert">
          Voice commands aren't supported in this browser. Try Chrome or Edge.
        </div>
      )}
    </div>
  );
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function PetFace({ state, muted }) {
  if (muted) {
    return (
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="16" fill="#9ca3af" />
        <circle cx="13" cy="16" r="2" fill="#fff" />
        <circle cx="23" cy="16" r="2" fill="#fff" />
        <path d="M12 24h12" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  const colors = {
    idle: "#1a1a1a",
    listening: "#16a34a",
    thinking: "#d97706",
    speaking: "#2563eb",
    error: "#dc2626",
  };
  const bodyColor = colors[state] || colors.idle;
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="16" fill={bodyColor}>
        {(state === "listening" || state === "thinking") && (
          <animate attributeName="r" values="16;17;16" dur="1s" repeatCount="indefinite" />
        )}
      </circle>
      <circle cx="13" cy="16" r="2.2" fill="#fff" />
      <circle cx="23" cy="16" r="2.2" fill="#fff" />
      {state === "speaking" ? (
        <ellipse cx="18" cy="24" rx="4" ry="2.5" fill="#fff">
          <animate attributeName="ry" values="1.5;3;1.5" dur="0.4s" repeatCount="indefinite" />
        </ellipse>
      ) : (
        <path d="M13 24c2 2 8 2 10 0" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}
    </svg>
  );
}

const stateStyles = {
  idle: { boxShadow: "0 2px 8px rgba(0,0,0,0.2)" },
  listening: { boxShadow: "0 0 0 6px rgba(22,163,74,0.25)" },
  thinking: { boxShadow: "0 0 0 6px rgba(217,119,6,0.25)" },
  speaking: { boxShadow: "0 0 0 6px rgba(37,99,235,0.25)" },
  error: { boxShadow: "0 0 0 6px rgba(220,38,38,0.25)" },
};

const petStyles = {
  wrap: {
    position: "fixed",
    bottom: 100,
    right: 28,
    zIndex: 1000,
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: 8,
  },
  petButton: {
    width: 56,
    height: 56,
    borderRadius: "50%",
    border: "none",
    background: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    transition: "box-shadow 0.2s ease",
  },
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
  },
  unsupportedNote: {
    background: "#fff",
    border: "1px solid #e0e0dc",
    borderRadius: 8,
    padding: "8px 12px",
    fontSize: 13,
    maxWidth: 220,
    color: "#555",
  },
};
