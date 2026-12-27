'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PronunciationAccent, SpeechRate } from '@/core/types';
import { normalizeSpeechRate } from '@/core/validation';

export interface UseSpeechResult {
  supported: boolean;
  speaking: boolean;
  speak: (
    text: string,
    accentOverride?: PronunciationAccent,
    rateOverride?: SpeechRate,
  ) => boolean;
  stop: () => void;
}

export function useSpeech(
  defaultAccent: PronunciationAccent,
  defaultRate: SpeechRate = 1,
): UseSpeechResult {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const ok =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance === 'function';
    setSupported(ok);

    return () => {
      if (ok) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore teardown errors on browsers with locked audio contexts.
        }
      }
    };
  }, []);

  const stop = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors.
    }
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (
      text: string,
      accentOverride?: PronunciationAccent,
      rateOverride?: SpeechRate,
    ): boolean => {
      const clean = text.trim();
      if (!clean || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return false;
      }
      if (typeof window.SpeechSynthesisUtterance !== 'function') {
        return false;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new window.SpeechSynthesisUtterance(clean);
        const lang = accentOverride ?? defaultAccent;
        utterance.lang = lang;
        utterance.rate = normalizeSpeechRate(rateOverride ?? defaultRate);

        const voices = window.speechSynthesis.getVoices();
        const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
        const prefix = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        if (exact) {
          utterance.voice = exact;
        } else if (prefix) {
          utterance.voice = prefix;
        }

        utterance.onstart = () => setSpeaking(true);
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => setSpeaking(false);

        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        setSpeaking(false);
        return false;
      }
    },
    [defaultAccent, defaultRate],
  );

  return { supported, speaking, speak, stop };
}
