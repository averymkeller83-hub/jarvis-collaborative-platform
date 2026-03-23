import { useCallback, useRef, useState } from 'react';
import { getToken } from './api';

export interface UseFishTTSReturn {
  isSpeaking: boolean;
  speak: (text: string, onDone?: () => void) => void;
  cancel: () => void;
}

export function useFishTTS(): UseFishTTSReturn {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  const cleanup = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    cleanup();
    setIsSpeaking(false);
  }, [cleanup]);

  const speak = useCallback(
    async (text: string, onDone?: () => void) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      cleanup();
      setIsSpeaking(true);

      try {
        const token = getToken();
        const res = await fetch('/api/tts/speak', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ text: trimmed }),
        });

        if (!res.ok) {
          console.error('TTS proxy error:', res.status, await res.text());
          setIsSpeaking(false);
          return;
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        urlRef.current = url;

        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => {
          setIsSpeaking(false);
          cleanup();
          onDone?.();
        };

        audio.onerror = () => {
          setIsSpeaking(false);
          cleanup();
        };

        await audio.play();
      } catch (err) {
        console.error('TTS failed:', err);
        setIsSpeaking(false);
      }
    },
    [cleanup],
  );

  return { isSpeaking, speak, cancel };
}
