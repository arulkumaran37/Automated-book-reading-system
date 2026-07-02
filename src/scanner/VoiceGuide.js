// src/scanner/VoiceGuide.js
//
// Speaks scanner status changes without spamming the speech synthesis
// engine. Rules:
//  - Only speaks when the message actually differs from the last one
//    spoken (state-change based, not called on every tick).
//  - A message is never repeated within its own throttle window.
//  - A single-item queue (not a growing backlog) so guidance never lags
//    behind the current camera state - we always want to hear about
//    *now*, not a stale instruction from a second ago.
//  - `speechSynthesis.cancel()` is only called when we actually need to
//    interrupt current speech with a new message, not on every call.

const DEFAULT_THROTTLE_MS = 1500;

class VoiceGuideService {
  constructor() {
    this._lastMessage = null;
    this._lastSpokenAt = 0;
    this._enabled = true;
  }

  setEnabled(enabled) {
    this._enabled = enabled;
    if (!enabled) this.stop();
  }

  /**
   * Speaks `text` if it differs from the currently-active message, or if
   * the same message hasn't been repeated within `throttleMs`.
   */
  speak(text, { throttleMs = DEFAULT_THROTTLE_MS, force = false } = {}) {
    if (!this._enabled || !text) return;
    const synth = window.speechSynthesis;
    if (!synth) return;

    const now = Date.now();
    const isSameAsLast = text === this._lastMessage;

    if (isSameAsLast && !force && now - this._lastSpokenAt < throttleMs) {
      return; // nothing new to say, and too soon to repeat
    }

    this._lastMessage = text;
    this._lastSpokenAt = now;

    synth.cancel(); // interrupt only when we're actually about to say something new
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = 1;
    utter.pitch = 1;
    synth.speak(utter);
  }

  stop() {
    this._lastMessage = null;
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {
        /* ignore */
      }
    }
  }
}

// Singleton - the whole app shares one guidance voice/state.
export const voiceGuide = new VoiceGuideService();

// Canonical guidance phrases, kept in one place so components/hooks stay
// consistent with each other.
export const VOICE_MESSAGES = {
  MOVE_CLOSER: "Move closer.",
  MOVE_BACK: "Move back.",
  MOVE_LEFT: "Move camera left.",
  MOVE_RIGHT: "Move camera right.",
  MOVE_UP: "Move camera up.",
  MOVE_DOWN: "Move camera down.",
  HOLD_STILL: "Perfect. Hold still.",
  NO_DOCUMENT: "No document detected.",
  DOCUMENT_DETECTED: "Document detected. Hold steady.",
  CAPTURING: "Capturing.",
  READING_TEXT: "Reading text.",
  DONE: "Done.",
  CAMERA_ERROR: "Camera permission denied or camera unavailable.",
  OPENCV_ERROR: "Failed to load scanner engine. Please refresh.",
  OCR_ERROR: "Text recognition failed. Please try again.",
  NO_DOCUMENT_FOUND: "No document found. Try again.",
};
