import { createContext, useCallback, useContext, useRef, useState } from 'react';

const SoundContext = createContext(null);
const STORAGE_KEY = 'jalrakshak_sound_muted';
const PLAYED_KEYS_STORAGE = 'jalrakshak_sound_played_keys';

function playToneSequence(severity = 'high') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const pattern =
      severity === 'critical'
        ? [
            { freq: 880, start: 0, dur: 0.16 },
            { freq: 660, start: 0.18, dur: 0.16 },
            { freq: 880, start: 0.36, dur: 0.22 },
          ]
        : [
            { freq: 740, start: 0, dur: 0.16 },
            { freq: 920, start: 0.19, dur: 0.22 },
          ];

    pattern.forEach(({ freq, start, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

export function SoundProvider({ children }) {
  const [isMuted, setIsMuted] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const playedKeysRef = useRef(
    (() => {
      try {
        const raw = sessionStorage.getItem(PLAYED_KEYS_STORAGE);
        return new Set(raw ? JSON.parse(raw) : []);
      } catch {
        return new Set();
      }
    })()
  );

  const persistPlayedKeys = () => {
    try {
      sessionStorage.setItem(PLAYED_KEYS_STORAGE, JSON.stringify(Array.from(playedKeysRef.current)));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const setMutedPreference = useCallback((muted) => {
    setIsMuted(Boolean(muted));
    try {
      localStorage.setItem(STORAGE_KEY, String(Boolean(muted)));
    } catch {
      // Ignore
    }
  }, []);

  const playAlertSound = useCallback(
    (eventKey, severity = 'high', force = false) => {
      // Muting NEVER disables visual notifications or backend alert tracking
      if (isMuted && !force) return false;
      if (!force && eventKey && playedKeysRef.current.has(eventKey)) {
        return false; // Prevent repeated sound for same unresolved event
      }
      if (eventKey && !force) {
        playedKeysRef.current.add(eventKey);
        persistPlayedKeys();
      }
      return playToneSequence(severity);
    },
    [isMuted]
  );

  const clearPlayedKey = useCallback((eventKey) => {
    if (!eventKey) return;
    if (playedKeysRef.current.delete(eventKey)) {
      persistPlayedKeys();
    }
  }, []);

  return (
    <SoundContext.Provider
      value={{
        isMuted,
        toggleMute,
        setMutedPreference,
        playAlertSound,
        clearPlayedKey,
      }}
    >
      {children}
    </SoundContext.Provider>
  );
}

export function useSound() {
  const ctx = useContext(SoundContext);
  if (!ctx) throw new Error('useSound must be used within SoundProvider');
  return ctx;
}
