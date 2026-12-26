import { useCallback, useEffect, useRef, useState } from "react";

// Minimal typings: the Web Speech API is not in lib.dom.d.ts for all TS versions.
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const Ctor: (new () => SpeechRecognitionLike) | undefined =
  typeof window !== "undefined" ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined;

export const sttSupported = !!Ctor;
export const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access was blocked. Allow it in your browser's site settings.",
  "service-not-allowed": "Microphone access was blocked. Allow it in your browser's site settings.",
  "no-speech": "I didn't hear anything. Try again.",
  "audio-capture": "No microphone found.",
  network: "Speech recognition needs an internet connection.",
};

/** Strip markdown so the voice doesn't read out asterisks, links and code fences. */
export function toSpeakable(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/[*_~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Speech-to-text. `onText` receives the live transcript (interim and final). */
export function useListen(onText: (t: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SpeechRecognitionLike | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  const stop = useCallback(() => rec.current?.stop(), []);

  const start = useCallback(() => {
    if (!Ctor || rec.current) return;
    window.speechSynthesis?.cancel(); // don't transcribe our own voice
    const r = new Ctor();
    r.lang = navigator.language || "en-IN";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      cb.current(t);
    };
    r.onerror = (e) => setError(ERRORS[e.error] ?? `Voice input error: ${e.error}`);
    r.onend = () => { rec.current = null; setListening(false); };
    rec.current = r;
    setError(null);
    try { r.start(); setListening(true); } catch { rec.current = null; }
  }, []);

  useEffect(() => () => rec.current?.abort(), []);
  return { listening, error, start, stop, clearError: () => setError(null) };
}

/** Text-to-speech. */
export function useSpeak() {
  const [speaking, setSpeaking] = useState(false);
  const cancel = useCallback(() => { window.speechSynthesis?.cancel(); setSpeaking(false); }, []);
  const speak = useCallback((md: string) => {
    if (!ttsSupported) return;
    const text = toSpeakable(md);
    if (!text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = navigator.language || "en-IN";
    u.onend = u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  }, []);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  return { speaking, speak, cancel };
}
