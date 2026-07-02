import "../App.css";
import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/* AUTH SCREENS */
import SignIn from "../screens/auth/SignIn";
import SignUp from "../screens/auth/SignUp";
import OTPVerify from "../screens/auth/OTPVerify";

/* HOME COMPONENTS */
import ContinueReading from "../components/home/ContinueReading";
import MyOwnBook from "../components/home/MyOwnBook";
import MyBookCollection from "../components/home/MyBookCollection";
import Sidebar from "../components/ui/Sidebar";
import ProfileScreen from "../components/home/ProfileScreen";
import BookScanner from "../components/scanner/BookScanner";
import PetAssistant from "../services/PetAssistant";

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadCover, setUploadCover] = useState(null);
  const [uploadText, setUploadText] = useState(null);
  const [uploadMethod, setUploadMethod] = useState("file"); // "file" or "camera"
  const [isCapturing, setIsCapturing] = useState(false);
  const [isProcessingOCR, setIsProcessingOCR] = useState(false);
  const [extractedText, setExtractedText] = useState("");

  const activeUser = localStorage.getItem("username") || "Guest";
  const STORAGE_KEY = `uploadedBooks_${activeUser}`;

  // Re-read books when route changes to keep it fresh
  const [books, setBooks] = useState([]);

  // TTS State
  const [ttsLang, setTtsLang] = useState("en-US");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [ttsIndex, setTtsIndex] = useState(0);
  const [ttsLength, setTtsLength] = useState(0);

  // Dropdown & Edit State
  const [activeDropdown, setActiveDropdown] = useState(null);
  const [editingCoverId, setEditingCoverId] = useState(null);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      setBooks(stored);
    } catch (e) {
      setBooks([]);
    }
  }, [path, STORAGE_KEY]);

  useEffect(() => {
    if (path.startsWith("/reader/")) {
      const id = path.split("/")[2];
      const savedPos = localStorage.getItem(`readingPos_${activeUser}_${id}`);
      if (savedPos) {
        setTtsIndex(Number(savedPos));
        const book = books.find((b) => b.id === id);
        const fullText = book
          ? book.content
          : id === "1"
            ? localStorage.getItem("uploadedDocument")
            : "";
        if (fullText) {
          const textAfter = fullText.substring(Number(savedPos));
          const match = textAfter.match(/\s/);
          setTtsLength(match ? match.index : textAfter.length);
        }
        setTimeout(() => {
          document
            .getElementById("tts-highlight")
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 100);
      } else {
        setTtsIndex(0);
        setTtsLength(0);
      }
    } else {
      window.speechSynthesis.cancel();
      setIsPlaying(false);
      setIsPaused(false);
    }
  }, [path, activeUser, books]);

  const handleUploadSubmit = () => {
    if (!uploadTitle) {
      alert("Please provide a title.");
      return;
    }
    if (uploadMethod === "file" && !uploadText) {
      alert("Please provide a text file.");
      return;
    }
    if (uploadMethod === "camera" && !extractedText) {
      alert("Please capture an image and extract text first.");
      return;
    }

    const newBook = {
      id: Date.now().toString(),
      title: uploadTitle,
      cover: "",
      content: "",
    };

    const finalizeUpload = () => {
      const updated = [...books, newBook];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setBooks(updated);
      setShowUploadModal(false);
      setUploadTitle("");
      setUploadCover(null);
      setUploadText(null);
      setExtractedText("");
      setUploadMethod("file");
    };

    const readText = () => {
      if (uploadMethod === "camera") {
        newBook.content = extractedText;
        finalizeUpload();
      } else {
        const reader = new FileReader();
        reader.onload = (e) => {
          newBook.content = e.target.result;
          finalizeUpload();
        };
        reader.readAsText(uploadText);
      }
    };

    if (uploadCover) {
      if (typeof uploadCover === "string") {
        // It's a data URL from the camera
        newBook.cover = uploadCover;
        readText();
      } else {
        const reader = new FileReader();
        reader.onload = (e) => {
          newBook.cover = e.target.result;
          readText();
        };
        reader.readAsDataURL(uploadCover);
      }
    } else {
      readText();
    }
  };

  const handleRenameBook = (id, currentTitle, e) => {
    e.stopPropagation();
    setActiveDropdown(null);
    const newTitle = window.prompt("Enter new book title:", currentTitle);
    if (newTitle && newTitle.trim()) {
      const updated = books.map((b) =>
        b.id === id ? { ...b, title: newTitle.trim() } : b,
      );
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setBooks(updated);
    }
  };

  const handleUpdateCover = (e) => {
    const file = e.target.files?.[0];
    if (file && editingCoverId) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const updated = books.map((b) =>
          b.id === editingCoverId ? { ...b, cover: ev.target.result } : b,
        );
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        setBooks(updated);
        setEditingCoverId(null);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = null; // reset
  };

  const handleDeleteBook = (id, e) => {
    e.stopPropagation();
    setActiveDropdown(null);
    if (window.confirm("Delete this book?")) {
      const updated = books.filter((b) => b.id !== id);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setBooks(updated);
    }
  };

  const getSentenceBounds = (text, index) => {
    if (!text || index < 0 || index >= text.length) return { start: 0, end: 0 };
    let start = index;
    while (start > 0 && ![".", "?", "!", "\n"].includes(text[start - 1])) {
      start--;
    }
    while (start < text.length && text[start] === " ") start++;

    let end = index;
    while (end < text.length && ![".", "?", "!", "\n"].includes(text[end])) {
      end++;
    }
    if (end < text.length && [".", "?", "!"].includes(text[end])) end++;

    return { start, end };
  };

  const handleSpeak = (fullText, bookId) => {
    if (isPlaying) {
      if (isPaused) {
        window.speechSynthesis.resume();
        setIsPaused(false);
      } else {
        window.speechSynthesis.pause();
        setIsPaused(true);
        localStorage.setItem(
          `readingPos_${activeUser}_${bookId}`,
          ttsIndex.toString(),
        );
      }
      return;
    }

    let startIndex = ttsIndex;
    if (startIndex === 0) {
      startIndex = Number(
        localStorage.getItem(`readingPos_${activeUser}_${bookId}`) || 0,
      );
      setTtsIndex(startIndex);
    }

    const textToSpeak = fullText.substring(startIndex);
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = ttsLang;

    utterance.onboundary = (e) => {
      if (e.name === "word") {
        const absoluteIndex = startIndex + e.charIndex;
        setTtsIndex(absoluteIndex);
        localStorage.setItem(
          `readingPos_${activeUser}_${bookId}`,
          absoluteIndex.toString(),
        );
      }
    };

    utterance.onend = () => {
      setIsPlaying(false);
      setIsPaused(false);

      if (ttsIndex >= fullText.length - 50) {
        setTtsIndex(0);
        localStorage.removeItem(`readingPos_${activeUser}_${bookId}`);
      }
    };

    window.speechSynthesis.speak(utterance);
    setIsPlaying(true);
    setIsPaused(false);
  };

  const renderScreen = () => {
    if (path === "/signin") return <SignIn />;
    if (path === "/signup") return <SignUp />;
    if (path === "/otp") return <OTPVerify />;
    if (path === "/profile") return <ProfileScreen />;
    if (path === "/search") return <div className="p-10">🔍 Search Screen</div>;
    if (path === "/settings")
      return <div className="p-10">⚙️ Settings Screen</div>;

    if (path === "/library") {
      return (
        <div className="p-16 pt-20 flex flex-col items-center bg-stone-50 rounded-3xl shadow-sm border border-stone-200 w-full max-w-2xl text-center relative">
          <button
            onClick={() => navigate("/")}
            className="absolute top-8 left-8 text-stone-500 hover:text-stone-800 transition-colors flex items-center gap-2 font-medium"
          >
            ← Back
          </button>
          <div className="text-6xl mb-6">📚</div>
          <h2 className="text-3xl font-serif text-slate-800 mb-3">
            Your Collection is Empty
          </h2>
          <p className="text-stone-500">
            You haven't added any books to your vault yet.
          </p>
        </div>
      );
    }

    if (path === "/continue-reading") {
      const pausedBooks = books.filter((b) =>
        localStorage.getItem(`readingPos_${activeUser}_${b.id}`),
      );

      return (
        <div className="p-16 pt-20 flex flex-col items-center bg-stone-50 rounded-3xl shadow-sm border border-stone-200 w-full max-w-2xl text-center relative">
          <button
            onClick={() => navigate("/")}
            className="absolute top-8 left-8 text-stone-500 hover:text-stone-800 transition-colors flex items-center gap-2 font-medium"
          >
            ← Back
          </button>

          <div className="text-6xl mb-6">📖</div>
          <h2 className="text-3xl font-serif text-slate-800 mb-8">
            Continue Reading
          </h2>

          {pausedBooks.length > 0 ? (
            <div className="w-full flex flex-col gap-4 text-left">
              {pausedBooks.map((b) => (
                <div
                  key={b.id}
                  onClick={() => navigate(`/reader/${b.id}`)}
                  className="flex items-center gap-4 p-4 bg-white rounded-2xl cursor-pointer shadow-sm border border-stone-100 hover:border-orange-200 hover:shadow-md transition-all group"
                >
                  {b.cover ? (
                    <img
                      src={b.cover}
                      alt="cover"
                      className="w-16 h-20 object-cover rounded-lg shadow-sm"
                    />
                  ) : (
                    <div className="w-16 h-20 bg-stone-100 rounded-lg flex items-center justify-center text-2xl shadow-sm text-stone-400">
                      📖
                    </div>
                  )}
                  <div className="flex-1">
                    <h3 className="font-serif text-lg font-medium text-slate-800 line-clamp-1 group-hover:text-orange-600 transition-colors">
                      {b.title}
                    </h3>
                    <span className="text-orange-500 text-sm font-semibold flex items-center gap-1 mt-1">
                      Resume Reading ▶️
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-stone-500">
              <p className="mb-2">No books in progress.</p>
              <p className="text-sm">Start reading a book to see it here!</p>
            </div>
          )}
        </div>
      );
    }

    if (path === "/add-book") {
      return (
        <div className="p-16 pt-20 flex flex-col items-center bg-stone-50 rounded-3xl shadow-sm border border-stone-200 w-full max-w-2xl text-center relative">
          <button
            onClick={() => navigate("/")}
            className="absolute top-8 left-8 text-stone-500 hover:text-stone-800 transition-colors flex items-center gap-2 font-medium"
          >
            ← Back
          </button>
          <div className="text-6xl mb-6">✍️</div>
          <h2 className="text-3xl font-serif text-slate-800 mb-3">
            No Drafts Found
          </h2>
          <p className="text-stone-500">
            You haven't started writing your own book yet.
          </p>
        </div>
      );
    }

    if (path.startsWith("/reader/")) {
      const id = path.split("/")[2];
      const book = books.find((b) => b.id === id);

      // Fallback to legacy single document if not found in array (for previous upload logic)
      let docText = book
        ? book.content
        : id === "1"
          ? localStorage.getItem("uploadedDocument")
          : null;
      let docTitle = book
        ? book.title
        : id === "1"
          ? localStorage.getItem("uploadedTitle") || "Untitled Document"
          : "Not Found";

      if (docText) {
        const bounds = getSentenceBounds(docText, ttsIndex);
        const before = docText.substring(0, bounds.start);
        const highlighted = docText.substring(bounds.start, bounds.end);
        const after = docText.substring(bounds.end);

        const hasSavedPos = localStorage.getItem(
          `readingPos_${activeUser}_${id}`,
        );
        const showHighlight = isPlaying || isPaused || hasSavedPos;

        return (
          <div className="p-10 bg-stone-50 rounded-3xl shadow-sm border border-stone-200 w-full max-w-4xl text-left relative overflow-y-auto h-full">
            <button
              onClick={() => navigate("/")}
              className="absolute top-8 left-8 text-stone-500 hover:text-stone-800 transition-colors flex items-center gap-2 font-medium bg-stone-100 px-4 py-2 rounded-lg"
            >
              ← Back
            </button>
            <div className="absolute top-8 right-8 flex items-center gap-3">
              <select
                value={ttsLang}
                onChange={(e) => setTtsLang(e.target.value)}
                className="px-3 py-2 bg-stone-100 border border-stone-200 rounded-lg outline-none text-stone-700 font-medium cursor-pointer"
              >
                <option value="en-US">🇺🇸 English</option>
                <option value="es-ES">🇪🇸 Spanish</option>
                <option value="fr-FR">🇫🇷 French</option>
                <option value="de-DE">🇩🇪 German</option>
                <option value="hi-IN">🇮🇳 Hindi</option>
              </select>
              <button
                onClick={() => handleSpeak(docText, id)}
                className={`px-4 py-2 rounded-lg font-medium transition-colors ${isPlaying && !isPaused ? "bg-amber-500 hover:bg-amber-600 text-white" : "bg-slate-700 hover:bg-slate-800 text-white"}`}
              >
                {isPlaying
                  ? isPaused
                    ? "Resume ▶️"
                    : "Pause ⏸️"
                  : "Listen 🔊"}
              </button>
            </div>
            <h2 className="text-3xl font-serif text-slate-800 mb-8 mt-16 text-center">
              {docTitle}
            </h2>
            <div className="whitespace-pre-wrap text-stone-700 leading-relaxed font-serif text-lg">
              {before}
              {showHighlight && highlighted ? (
                <span id="tts-highlight" className="bg-yellow-200 rounded px-1">
                  {highlighted}
                </span>
              ) : (
                highlighted
              )}
              {after}
            </div>
          </div>
        );
      }

      return (
        <div className="p-16 pt-20 flex flex-col items-center bg-stone-50 rounded-3xl shadow-sm border border-stone-200 w-full max-w-2xl text-center relative">
          <button
            onClick={() => navigate("/")}
            className="absolute top-8 left-8 text-stone-500 hover:text-stone-800 transition-colors flex items-center gap-2 font-medium"
          >
            ← Back
          </button>
          <div className="text-6xl mb-6">🔖</div>
          <h2 className="text-3xl font-serif text-slate-800 mb-3">
            Nothing in Progress
          </h2>
          <p className="text-stone-500">
            You are not currently reading any books.
          </p>
        </div>
      );
    }

    // Default Home ("/")
    const greeting = () => {
      const h = new Date().getHours();
      if (h < 12) return "Good morning";
      if (h < 17) return "Good afternoon";
      return "Good evening";
    };

    return (
      <div
        className="slide-up"
        style={{ maxWidth: 960, width: "100%", margin: "0 auto" }}
      >
        {/* Hero */}
        <div className="hero-card" style={{ marginBottom: 28 }}>
          <div style={{ position: "relative", zIndex: 1 }}>
            <p
              style={{
                fontSize: 13,
                fontWeight: 500,
                opacity: 0.65,
                margin: "0 0 6px",
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}
            >
              {greeting()}, {activeUser === "Guest" ? "Reader" : activeUser}
            </p>
            <h1
              style={{
                fontFamily: "Playfair Display, serif",
                fontSize: "clamp(26px, 5vw, 38px)",
                fontWeight: 600,
                margin: "0 0 8px",
                color: "#fff",
              }}
            >
              Book Vault
            </h1>
            <p
              style={{
                margin: 0,
                opacity: 0.7,
                fontSize: 14,
                color: "#e0dbd4",
              }}
            >
              Your personal reading companion
            </p>
          </div>
          {!localStorage.getItem("username") && (
            <button
              onClick={() => navigate("/signin")}
              className="btn-orange"
              style={{ marginTop: 20, fontSize: 14, padding: "10px 22px" }}
            >
              Login to Sync →
            </button>
          )}
        </div>

        {/* Quick actions */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 16,
            marginBottom: 32,
          }}
        >
          <div
            className="card card-interactive"
            onClick={() => navigate("/continue-reading")}
            style={{
              padding: "20px 22px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: "#fef3e8",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                flexShrink: 0,
              }}
            >
              📖
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, color: "#1c1a17" }}>
                Continue Reading
              </div>
              <div style={{ fontSize: 12, color: "#7a7267", marginTop: 2 }}>
                Pick up where you left off
              </div>
            </div>
          </div>

          <div
            className="card card-interactive"
            onClick={() => navigate("/library")}
            style={{
              padding: "20px 22px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: "#eef4f8",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                flexShrink: 0,
              }}
            >
              📚
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, color: "#1c1a17" }}>
                My Library
              </div>
              <div style={{ fontSize: 12, color: "#7a7267", marginTop: 2 }}>
                Browse your collection
              </div>
            </div>
          </div>

          <div
            className="card card-interactive"
            onClick={() => setShowUploadModal(true)}
            style={{
              padding: "20px 22px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: "#f8f2ec",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                flexShrink: 0,
              }}
            >
              📸
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, color: "#1c1a17" }}>
                Scan a Book
              </div>
              <div style={{ fontSize: 12, color: "#7a7267", marginTop: 2 }}>
                Camera voice-guided OCR
              </div>
            </div>
          </div>
        </div>

        {/* Uploaded Books */}
        <div>
          <h2
            style={{
              fontFamily: "Playfair Display, serif",
              fontSize: 22,
              fontWeight: 600,
              color: "#1c1a17",
              margin: "0 0 16px",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span>📚</span> My Uploaded Books
          </h2>

          {books.length === 0 ? (
            <div
              className="card"
              style={{ padding: 40, textAlign: "center", color: "#7a7267" }}
            >
              <div style={{ fontSize: 48, marginBottom: 12 }}>📭</div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                No books yet
              </div>
              <div style={{ fontSize: 13 }}>
                Tap the + button or Scan a Book to get started
              </div>
            </div>
          ) : (
            <div className="book-grid">
              {books.map((b) => (
                <div
                  key={b.id}
                  onClick={() => {
                    localStorage.setItem(`continueReading_${activeUser}`, b.id);
                    navigate(`/reader/${b.id}`);
                  }}
                  className="card card-interactive"
                  style={{ padding: 12, position: "relative" }}
                >
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveDropdown(activeDropdown === b.id ? null : b.id);
                    }}
                    style={{
                      position: "absolute",
                      top: 10,
                      right: 10,
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      border: "none",
                      background: "rgba(255,255,255,0.9)",
                      cursor: "pointer",
                      fontSize: 16,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 700,
                      color: "#5a5248",
                      boxShadow: "0 1px 4px rgba(0,0,0,0.12)",
                      opacity: 0,
                      transition: "opacity 0.15s",
                    }}
                    className="book-menu-btn"
                    title="Options"
                  >
                    ⋮
                  </button>

                  {activeDropdown === b.id && (
                    <div
                      style={{
                        position: "absolute",
                        top: 40,
                        right: 8,
                        width: 148,
                        background: "#fff",
                        borderRadius: 12,
                        boxShadow: "0 8px 24px rgba(0,0,0,0.14)",
                        border: "1px solid #ece8e0",
                        overflow: "hidden",
                        zIndex: 20,
                        fontSize: 13,
                      }}
                    >
                      <button
                        onClick={(e) => handleRenameBook(b.id, b.title, e)}
                        style={{
                          display: "block",
                          width: "100%",
                          padding: "10px 14px",
                          textAlign: "left",
                          border: "none",
                          background: "none",
                          cursor: "pointer",
                          color: "#2c3345",
                          fontWeight: 500,
                        }}
                      >
                        Rename
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveDropdown(null);
                          setEditingCoverId(b.id);
                          document.getElementById("cover-update-input").click();
                        }}
                        style={{
                          display: "block",
                          width: "100%",
                          padding: "10px 14px",
                          textAlign: "left",
                          border: "none",
                          background: "none",
                          cursor: "pointer",
                          color: "#2c3345",
                          fontWeight: 500,
                        }}
                      >
                        Update Cover
                      </button>
                      <button
                        onClick={(e) => handleDeleteBook(b.id, e)}
                        style={{
                          display: "block",
                          width: "100%",
                          padding: "10px 14px",
                          textAlign: "left",
                          border: "none",
                          background: "none",
                          cursor: "pointer",
                          color: "#c0392b",
                          fontWeight: 500,
                          borderTop: "1px solid #ece8e0",
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  {b.cover ? (
                    <img
                      src={b.cover}
                      alt="cover"
                      style={{
                        width: "100%",
                        aspectRatio: "3/4",
                        objectFit: "cover",
                        borderRadius: 12,
                        marginBottom: 10,
                        display: "block",
                      }}
                    />
                  ) : (
                    <div
                      className="book-cover-placeholder"
                      style={{ marginBottom: 10 }}
                    >
                      📖
                    </div>
                  )}
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 13,
                      fontFamily: "Playfair Display, serif",
                      fontWeight: 600,
                      color: "#1c1a17",
                      lineHeight: 1.4,
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {b.title}
                  </h3>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Hover hack for book menu buttons */}
        <style>{`.card:hover .book-menu-btn { opacity: 1; }`}</style>
      </div>
    );
  };

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="page-content">{renderScreen()}</main>

      {/* Voice Pet Assistant */}
      <PetAssistant
        books={books}
        onPlay={() => {
          // If on a reader page, trigger TTS
          if (path.startsWith("/reader/")) {
            const bookId = path.split("/reader/")[1];
            const book = books.find((b) => b.id === bookId);
            if (book && book.text) handleSpeak(book.text, bookId);
          }
        }}
        onPause={() => {
          if (isPlaying && !isPaused) {
            window.speechSynthesis.pause();
            setIsPaused(true);
          }
        }}
        onResume={() => {
          if (isPlaying && isPaused) {
            window.speechSynthesis.resume();
            setIsPaused(false);
          }
        }}
        onStop={() => {
          window.speechSynthesis.cancel();
          setIsPlaying(false);
          setIsPaused(false);
        }}
        onOpenBook={(id) => {
          localStorage.setItem(`continueReading_${activeUser}`, id);
          navigate(`/reader/${id}`);
        }}
        onStartScan={() => {
          setUploadMethod("camera");
          setShowUploadModal(true);
        }}
        onStartUpload={() => {
          setUploadMethod("file");
          setShowUploadModal(true);
        }}
        onSearch={(query) => {
          // Navigate to search (placeholder for now)
          navigate("/search");
        }}
        getUsername={() => localStorage.getItem("username")}
      />

      {/* Floating Action Button */}
      <button
        onClick={() => setShowUploadModal(true)}
        title="Add a Book"
        aria-label="Add a Book"
        style={{
          position: "fixed",
          bottom: 32,
          right: 32,
          width: 58,
          height: 58,
          borderRadius: "50%",
          background: "linear-gradient(135deg, #e07a3a 0%, #c9581f 100%)",
          color: "#fff",
          fontSize: 28,
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 6px 24px rgba(224,122,58,0.45)",
          transition: "transform 0.2s, box-shadow 0.2s",
          zIndex: 50,
          fontWeight: 300,
          lineHeight: 1,
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "scale(1.12) rotate(90deg)";
          e.currentTarget.style.boxShadow = "0 10px 32px rgba(224,122,58,0.55)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "scale(1) rotate(0deg)";
          e.currentTarget.style.boxShadow = "0 6px 24px rgba(224,122,58,0.45)";
        }}
      >
        +
      </button>

      {/* Upload Modal */}
      {showUploadModal && (
        <div
          onClick={(e) =>
            e.target === e.currentTarget && setShowUploadModal(false)
          }
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(20,18,15,0.55)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 200,
            padding: 16,
          }}
        >
          <div
            style={{
              background: "#fdfaf5",
              borderRadius: 28,
              padding: "32px 28px",
              maxWidth: 480,
              width: "100%",
              maxHeight: "90svh",
              overflowY: "auto",
              boxShadow: "0 32px 80px rgba(0,0,0,0.22)",
              animation: "modal-in 0.22s ease",
            }}
          >
            {/* Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: 24,
              }}
            >
              <div>
                <p
                  style={{
                    margin: "0 0 4px",
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "#e07a3a",
                  }}
                >
                  New Entry
                </p>
                <h2
                  style={{
                    margin: 0,
                    fontFamily: "Playfair Display, serif",
                    fontSize: 24,
                    fontWeight: 600,
                    color: "#1c1a17",
                  }}
                >
                  Add a Book
                </h2>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                style={{
                  background: "#f0ebe1",
                  border: "none",
                  borderRadius: "50%",
                  width: 36,
                  height: 36,
                  cursor: "pointer",
                  fontSize: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#7a7267",
                  flexShrink: 0,
                  marginLeft: 12,
                }}
              >
                ✕
              </button>
            </div>

            {/* Method picker cards */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 10,
                marginBottom: 24,
              }}
            >
              <button
                onClick={() => setUploadMethod("file")}
                style={{
                  padding: "16px 14px",
                  borderRadius: 16,
                  border: `2px solid ${uploadMethod === "file" ? "#e07a3a" : "#ddd6c8"}`,
                  background: uploadMethod === "file" ? "#fff8f3" : "#faf6f0",
                  cursor: "pointer",
                  textAlign: "left",
                  transition: "all 0.15s",
                }}
              >
                <div style={{ fontSize: 24, marginBottom: 6 }}>📁</div>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: uploadMethod === "file" ? "#e07a3a" : "#1c1a17",
                  }}
                >
                  Upload File
                </div>
                <div style={{ fontSize: 11, color: "#9a8f85", marginTop: 3 }}>
                  TXT, MD or cover image
                </div>
              </button>
              <button
                onClick={() => setUploadMethod("camera")}
                style={{
                  padding: "16px 14px",
                  borderRadius: 16,
                  border: `2px solid ${uploadMethod === "camera" ? "#e07a3a" : "#ddd6c8"}`,
                  background: uploadMethod === "camera" ? "#fff8f3" : "#faf6f0",
                  cursor: "pointer",
                  textAlign: "left",
                  transition: "all 0.15s",
                }}
              >
                <div style={{ fontSize: 24, marginBottom: 6 }}>📸</div>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: uploadMethod === "camera" ? "#e07a3a" : "#1c1a17",
                  }}
                >
                  Live Capture
                </div>
                <div style={{ fontSize: 11, color: "#9a8f85", marginTop: 3 }}>
                  Voice-guided book scan
                </div>
              </button>
            </div>

            {/* Divider */}
            <div
              style={{ height: 1, background: "#ece8e0", margin: "0 0 20px" }}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* Title field */}
              <div>
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#7a7267",
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    display: "block",
                    marginBottom: 7,
                  }}
                >
                  Book Title
                </label>
                <input
                  className="field-input"
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Enter a title…"
                />
              </div>

              {uploadMethod === "file" ? (
                <>
                  <div>
                    <label
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#7a7267",
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                        display: "block",
                        marginBottom: 7,
                      }}
                    >
                      Cover Image{" "}
                      <span
                        style={{
                          fontWeight: 400,
                          textTransform: "none",
                          opacity: 0.7,
                        }}
                      >
                        (optional)
                      </span>
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) =>
                        setUploadCover(e.target.files?.[0] || null)
                      }
                      style={{ fontSize: 13, width: "100%" }}
                    />
                  </div>
                  <div>
                    <label
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#7a7267",
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                        display: "block",
                        marginBottom: 7,
                      }}
                    >
                      Text Content File
                    </label>
                    <input
                      type="file"
                      accept=".txt,.md,.json"
                      onChange={(e) =>
                        setUploadText(e.target.files?.[0] || null)
                      }
                      style={{ fontSize: 13, width: "100%" }}
                    />
                  </div>
                </>
              ) : (
                <div>
                  <BookScanner
                    onTextExtracted={(text, coverImage) => {
                      setExtractedText(text);
                      setUploadCover(coverImage);
                    }}
                  />
                  {extractedText && (
                    <div style={{ marginTop: 16 }}>
                      <label
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#7a7267",
                          letterSpacing: "0.06em",
                          textTransform: "uppercase",
                          display: "block",
                          marginBottom: 7,
                        }}
                      >
                        Extracted Text (editable)
                      </label>
                      <textarea
                        className="field-input"
                        rows={4}
                        value={extractedText}
                        onChange={(e) => setExtractedText(e.target.value)}
                        style={{ resize: "vertical" }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Submit */}
              <button
                onClick={handleUploadSubmit}
                style={{
                  marginTop: 8,
                  width: "100%",
                  padding: "15px",
                  background:
                    "linear-gradient(135deg, #2c3345 0%, #3e4f62 100%)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 14,
                  fontFamily: "Inter, sans-serif",
                  fontWeight: 700,
                  fontSize: 15,
                  cursor: "pointer",
                  boxShadow: "0 4px 16px rgba(44,51,69,0.25)",
                  transition: "transform 0.15s, box-shadow 0.15s",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "scale(1.02)";
                  e.currentTarget.style.boxShadow =
                    "0 8px 24px rgba(44,51,69,0.3)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "scale(1)";
                  e.currentTarget.style.boxShadow =
                    "0 4px 16px rgba(44,51,69,0.25)";
                }}
              >
                {uploadMethod === "file"
                  ? "📖 Upload Book"
                  : "💾 Save Scanned Page"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden cover update input */}
      <input
        type="file"
        id="cover-update-input"
        className="hidden"
        accept="image/*"
        onChange={handleUpdateCover}
      />
    </div>
  );
}
