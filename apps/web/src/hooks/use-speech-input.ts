"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type RecognitionResult = { transcript: string };
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<RecognitionResult> & { isFinal: boolean }>;
};
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

export function useSpeechInput(onTranscript: (text: string) => void) {
  const [supported] = useState(() =>
    typeof window !== "undefined" && Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition)
  );
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    typeof window !== "undefined" && !(window.SpeechRecognition ?? window.webkitSpeechRecognition)
      ? "Seu navegador não oferece suporte ao ditado por voz."
      : null
  );
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef(onTranscript);
  useEffect(() => {
    transcriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Constructor) return;
    const recognition = new Constructor();
    recognition.lang = "pt-BR";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      let text = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        if (event.results[index].isFinal) text += event.results[index][0]?.transcript ?? "";
      }
      if (text.trim()) transcriptRef.current(text.trim());
    };
    recognition.onerror = () => {
      setListening(false);
      setError("Não foi possível acessar o microfone. Verifique a permissão e tente novamente.");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    return () => {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognitionRef.current = null;
    };
  }, []);

  const start = useCallback(() => {
    if (!recognitionRef.current) {
      setError("Seu navegador não oferece suporte ao ditado por voz.");
      return;
    }
    setError(null);
    try {
      recognitionRef.current.start();
      setListening(true);
    } catch {
      setError("Não foi possível iniciar o ditado. Tente novamente.");
    }
  }, []);
  const stop = useCallback(() => recognitionRef.current?.stop(), []);
  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

  return { supported, listening, error, start, stop, toggle };
}
