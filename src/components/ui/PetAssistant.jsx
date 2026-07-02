import React, { useRef, useState, useEffect, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { askAI } from "./gemini";
/**
 * PetAssistant v3 — multilingual personal assistant.
 *
 * Listens in English, Hindi, and Tamil simultaneously.
 * Sends transcript to backend (/api/assistant/parse) for Claude Haiku NLU.
 * Falls back to local regex matching if backend is unavailable.
 */

const WAKE_WORD_BY_LANG = {
  "en-IN": "hey",
  "hi-IN": "हे",
  "ta-IN": "ஏய்",
};
const RECOGNIZER_LANGS = ["en-IN"];
const MAX_HISTORY_TURNS = 6;

// ---------- Navigation vocabulary (multilingual) ----------
// Each route has aliases across all supported languages so voice nav
// works the same whether the user is speaking English, Hindi, Tamil
// (script), or Tanglish (Tamil words typed/spoken in Latin letters —
// e.g. "library poo" instead of "நூலகம் போ").
const ROUTE_ALIASES = {
  "/": ["home", "होम", "मुख्य पृष्ठ", "முகப்பு", "veedu", "veetu"],
  "/library": ["library", "libery", "पुस्तकालय", "நூலகம்", "noolagam"],
  "/continue-reading": [
    "continue reading",
    "जारी पढ़ना",
    "படிப்பைத் தொடர்",
    "padi thodaru",
    "padikkara thodaru",
  ],
  "/settings": ["settings", "सेटिंग्स", "அமைப்புகள்", "amaippugal"],
  "/profile": ["profile", "प्रोफाइल", "சுயவிவரம்", "profile page"],
  "/search": ["search", "खोज", "தேடல்", "thedu", "thedal"],
};

// Verbs that signal navigation intent, across languages — including
// Tanglish (Latin-script Tamil): poo/po = go, thora/thira = open,
// kaatu/kaattu = show.
const NAV_VERB_REGEX =
  /\b(go(?:\s+to)?|open|show|take me to|navigate to|जाओ|खोलो|दिखाओ|போ|திற|காட்டு|poo|po|thora|thira|kaatu|kaattu)\b/i;

const BACK_REGEX =
  /\b(go back|go\s*back|वापस जाओ|पीछे जाओ|திரும்பிச் செல்|பின் செல்|பின்னால் செல்|thirumbi po|pinnadi po)\b/i;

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

  const recognizersRef = useRef([]);
  const restartTimeoutsRef = useRef([]);
  const speakingRef = useRef(false);
  const processingRef = useRef(false);
  const historyRef = useRef([]);

  // ---------- Speech output ----------
  const speak = useCallback(
    (text, lang = "en-IN") => {
      if (muted || !("speechSynthesis" in window) || !text) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang;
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
  // Word-boundary safe, multilingual, and prefers the longest / earliest
  // matching route alias so multi-word routes (e.g. "continue reading")
  // never get shadowed by a shorter overlapping alias (e.g. "reading").
  const tryLocalNavigation = useCallback(
    (text) => {
      const lower = ` ${text.toLowerCase().trim()} `;
      if (!NAV_VERB_REGEX.test(lower)) return false;

      const candidates = [];
      for (const [path, aliases] of Object.entries(ROUTE_ALIASES)) {
        for (const alias of aliases) {
          const aliasLower = alias.toLowerCase();
          // word-boundary match (handles ASCII; falls back to indexOf for
          // Devanagari/Tamil scripts since \b doesn't work reliably there)
          const isAscii = /^[\x00-\x7F]*$/.test(aliasLower);
          const matched = isAscii
            ? new RegExp(`\\b${escapeRegex(aliasLower)}\\b`, "i").test(lower)
            : lower.includes(aliasLower);
          if (matched) {
            candidates.push({
              path,
              len: aliasLower.length,
              idx: lower.indexOf(aliasLower),
            });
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

  // ---------- Local fallback command handler (when backend is down) ----------
  const handleLocalFallback = useCallback(
    (text, lang) => {
      const lower = text.toLowerCase();

      // 1. Route navigation
      if (tryLocalNavigation(text)) {
        speak(
          lang === "hi-IN"
            ? "जा रहा हूँ।"
            : lang === "ta-IN"
              ? "செல்கிறேன்."
              : "Navigating now.",
          lang,
        );
        return;
      }

      // 2. Go back
      if (BACK_REGEX.test(lower)) {
        navigate(-1);
        speak(
          lang === "hi-IN"
            ? "वापस जा रहा हूँ।"
            : lang === "ta-IN"
              ? "பின் செல்கிறேன்."
              : "Going back.",
          lang,
        );
        return;
      }

      // 3. Open a specific book by title — checked BEFORE the generic
      // reading-control block below, otherwise "read <title>" always got
      // swallowed by the generic "read" trigger and never opened the book.
      const openMatch = lower.match(
        /\b(?:open|read|खोलो|படி|திற|padi|thora|thira)\s+(.+)/i,
      );
      if (openMatch && books.length > 0) {
        const query = openMatch[1].trim();
        const match = books.find((b) => b.title.toLowerCase().includes(query));
        if (match && onOpenBook) {
          onOpenBook(match.id);
          speak(`Opening ${match.title}.`, lang);
          return;
        }
      }

      // 4. Search
      const searchMatch = lower.match(
        /\b(?:search for|find|look for|खोजो|தேடு)\s+(.+)/i,
      );
      if (searchMatch) {
        onSearch && onSearch(searchMatch[1].trim());
        navigate("/search");
        speak("Searching.", lang);
        return;
      }

      // 5. Generic reading controls (no book title matched above)
      if (/\b(read|play|start reading|पढ़ो|படி|padi)\b/i.test(lower)) {
        onPlay && onPlay();
        speak(
          lang === "hi-IN"
            ? "पढ़ रहा हूँ।"
            : lang === "ta-IN"
              ? "படிக்கிறேன்."
              : "Starting to read.",
          lang,
        );
        return;
      }
      if (/\b(pause|रुको|நிறுத்து)\b/i.test(lower)) {
        onPause && onPause();
        speak(
          lang === "hi-IN"
            ? "रुका।"
            : lang === "ta-IN"
              ? "நிறுத்தப்பட்டது."
              : "Paused.",
          lang,
        );
        return;
      }
      if (/\b(resume|जारी|தொடர்)\b/i.test(lower)) {
        onResume && onResume();
        speak(
          lang === "hi-IN"
            ? "जारी है।"
            : lang === "ta-IN"
              ? "தொடர்கிறது."
              : "Resuming.",
          lang,
        );
        return;
      }
      if (/\b(stop|बंद|நிறுத்து)\b/i.test(lower)) {
        onStop && onStop();
        speak(
          lang === "hi-IN"
            ? "बंद किया।"
            : lang === "ta-IN"
              ? "நிறுத்தப்பட்டது."
              : "Stopped.",
          lang,
        );
        return;
      }

      // 6. Scan / upload
      if (/\b(scan|स्कैन|ஸ்கேன்)\b/i.test(lower)) {
        onStartScan && onStartScan();
        speak(
          lang === "hi-IN"
            ? "स्कैनर खोल रहा हूँ।"
            : lang === "ta-IN"
              ? "ஸ்கேனர் திறக்கிறேன்."
              : "Opening scanner.",
          lang,
        );
        return;
      }
      if (/\b(upload|अपलोड|பதிவேற்று)\b/i.test(lower)) {
        onStartUpload && onStartUpload();
        speak(
          lang === "hi-IN"
            ? "अपलोड खोल रहा हूँ।"
            : lang === "ta-IN"
              ? "பதிவேற்றம் திறக்கிறேன்."
              : "Opening upload.",
          lang,
        );
        return;
      }

      // 7. Where am I
      if (/\bwhere am i|कहाँ हूँ|எங்கே\b/i.test(lower)) {
        speak(
          `You're on ${location.pathname === "/" ? "the home screen" : location.pathname}.`,
          lang,
        );
        return;
      }

      // 8. Help
      if (/\bhelp|मदद|உதவி\b/i.test(lower)) {
        speak(
          "You can say: go home, open library, scan a book, upload, search for a title, read, pause, resume, or stop.",
          lang,
        );
        return;
      }

      speak(
        "Sorry, I didn't catch that. Say help to hear what I can do.",
        lang,
      );
    },
    [
      navigate,
      location,
      books,
      onPlay,
      onPause,
      onResume,
      onStop,
      onStartScan,
      onStartUpload,
      onSearch,
      onOpenBook,
      speak,
      tryLocalNavigation,
    ],
  );

  // ---------- Execute structured intent from backend ----------
  const executeIntent = useCallback(
    (intent) => {
      const { action, params = {} } = intent;
      switch (action) {
        case "navigate":
          if (params.path) navigate(params.path);
          break;
        case "play":
          onPlay && onPlay();
          break;
        case "pause":
          onPause && onPause();
          break;
        case "resume":
          onResume && onResume();
          break;
        case "stop":
          onStop && onStop();
          break;
        case "scan":
          onStartScan && onStartScan();
          break;
        case "upload":
          onStartUpload && onStartUpload();
          break;
        case "search":
          if (params.query) {
            onSearch && onSearch(params.query);
            navigate("/search");
          }
          break;
        case "open_book":
          if (params.bookId) onOpenBook && onOpenBook(params.bookId);
          break;
        default:
          break;
      }
    },
    [
      navigate,
      onPlay,
      onPause,
      onResume,
      onStop,
      onStartScan,
      onStartUpload,
      onSearch,
      onOpenBook,
    ],
  );

  // ---------- Send transcript to backend for NLU ----------
  const handleUtterance = useCallback(
    async (text, detectedLang) => {
      if (processingRef.current) return;
      processingRef.current = true;
      setLastHeard(text);
      setPetState("thinking");

      const aiReply = await askAI(text);
      console.log("AI:", aiReply);
      const intent = JSON.parse(aiReply);

      // Instant local nav for simple cases
      const handledLocally = tryLocalNavigation(text);

      try {
        const username = getUsername ? getUsername() : null;
        if (!res.ok) throw new Error(`Backend ${res.status}`);
        const intent = await res.json();

        if (!handledLocally) executeIntent(intent);
        speak(intent.reply, detectedLang);

        historyRef.current.push({ role: "user", text });
        historyRef.current.push({ role: "assistant", text: intent.reply });
        if (historyRef.current.length > MAX_HISTORY_TURNS * 2) {
          historyRef.current = historyRef.current.slice(-MAX_HISTORY_TURNS * 2);
        }
      } catch (err) {
        console.warn(
          "[PetAssistant] Backend unavailable, using local fallback:",
          err.message,
        );
        if (!handledLocally) {
          handleLocalFallback(text, detectedLang);
        }
      } finally {
        processingRef.current = false;
        setPetState("idle");
      }
    },
    [
      tryLocalNavigation,
      executeIntent,
      speak,
      books,
      getUsername,
      handleLocalFallback,
    ],
  );

  // ---------- Parallel multi-language recognizers ----------
  const startRecognizers = useCallback(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }

    RECOGNIZER_LANGS.forEach((lang, idx) => {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = lang;


recognition.onstart = () => {
  console.log("Recognition started");

  if (!speakingRef.current && !processingRef.current) {
    setPetState("listening");
  }
};

recognition.onerror = (event) => {
  console.log("Recognition error:", event);

  if (
    event.error === "not-allowed" ||
    event.error === "service-not-allowed"
  ) {
    setSupported(false);
    setPetState("error");
  }
};


      recognition.onresult = (event) => {
        const result = event.results[event.results.length - 1];
        const transcript = result[0].transcript.trim();

        console.log("VOICE HEARD:", transcript);
        const wakeWord = WAKE_WORD_BY_LANG[lang];

        const lower = transcript.toLowerCase();
        if (
          lower.startsWith(wakeWord.toLowerCase()) ||
          lower.startsWith("hey")
        ) {
          const command = transcript
            .replace(new RegExp(`^${wakeWord}|^hey`, "i"), "")
            .replace(/^[,.\s]+/, "");
          if (command) {
            handleUtterance(command, lang);
          } else {
            speak(
              lang === "hi-IN"
                ? "मैं सुन रहा हूँ।"
                : lang === "ta-IN"
                  ? "நான் கேட்கிறேன்."
                  : "I'm listening.",
              lang,
            );
          }
        }
      };

  
recognition.onend = () => {
  console.log("Recognition ended");
};

      recognizersRef.current[idx] = recognition;
      try {
        recognition.start();
      } catch (e) {
        /* ignore */
      }
    });
  }, [handleUtterance, speak]);

  useEffect(() => {
    startRecognizers();
    return () => {
      restartTimeoutsRef.current.forEach((t) => t && clearTimeout(t));
      recognizersRef.current.forEach((r) => {
        if (r) {
          r.onend = null;
          r.stop();
        }
      });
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
    <div
      style={petStyles.wrap}
      role="complementary"
      aria-label="Voice assistant"
    >
      <button
        style={{ ...petStyles.petButton, ...stateStyles[petState] }}
        onClick={toggleMute}
        aria-pressed={!muted}
        aria-label={
          muted
            ? "Voice assistant muted. Tap to unmute."
            : `Voice assistant ${petState}. Say Hey, हे, or ஏய் followed by what you need.`
        }
        title="Say 'Hey' (English/Hindi/Tamil) followed by a command"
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
        <path
          d="M12 24h12"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
        />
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
          <animate
            attributeName="r"
            values="16;17;16"
            dur="1s"
            repeatCount="indefinite"
          />
        )}
      </circle>
      <circle cx="13" cy="16" r="2.2" fill="#fff" />
      <circle cx="23" cy="16" r="2.2" fill="#fff" />
      {state === "speaking" ? (
        <ellipse cx="18" cy="24" rx="4" ry="2.5" fill="#fff">
          <animate
            attributeName="ry"
            values="1.5;3;1.5"
            dur="0.4s"
            repeatCount="indefinite"
          />
        </ellipse>
      ) : (
        <path
          d="M13 24c2 2 8 2 10 0"
          stroke="#fff"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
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
