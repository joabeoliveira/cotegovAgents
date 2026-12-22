import { useCallback, useEffect, useRef, useState } from "react";

export function useSpeechOutput() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const requestId = useRef(0);
  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window;

  const stop = useCallback(() => {
    requestId.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, []);

  const speak = useCallback((id: string, text: string) => {
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      !("SpeechSynthesisUtterance" in window)
    ) return;

    requestId.current += 1;
    const currentRequest = requestId.current;
    window.speechSynthesis.cancel();
    const plainText = text
      .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, ""))
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_~]{1,3}/g, "")
      .replace(/^\s{0,3}#{1,6}\s+/gm, "")
      .replace(/`+/g, "")
      .replace(/^\s*>\s?/gm, "")
      .trim();
    if (!plainText) {
      setSpeakingId(null);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(plainText);
    utterance.lang = "pt-BR";
    const voice = window.speechSynthesis
      .getVoices()
      .find((item) => item.lang.toLowerCase() === "pt-br");
    if (voice) utterance.voice = voice;
    utterance.onend = () => {
      if (requestId.current === currentRequest) setSpeakingId(null);
    };
    utterance.onerror = () => {
      if (requestId.current === currentRequest) setSpeakingId(null);
    };
    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  }, []);

  useEffect(() => () => {
    requestId.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  return { supported, speakingId, speak, stop };
}
