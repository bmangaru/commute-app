import { useCallback, useEffect, useRef, useState } from 'react';
import { musicControl, musicPlay, MusicState, musicState, onMusicChange } from '../modules/commute-route';

/**
 * Live state of the music player plus controls. Artwork only arrives when the song
 * changes, so it's kept between progress updates.
 */
export function useMusic(active = true) {
  const [state, setState] = useState<MusicState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const artwork = useRef<string | undefined>(undefined);

  const apply = useCallback((s: MusicState | null) => {
    if (!s) return;
    if (s.artwork) artwork.current = s.artwork;
    setState((prev) => ({
      ...s,
      artwork: s.artwork ?? (prev?.title === s.title ? artwork.current ?? undefined : undefined),
      index: s.index ?? (prev?.title === s.title ? prev?.index : undefined),
      total: s.total ?? prev?.total,
    }));
  }, []);

  // Song changes and play/pause come as events; the progress bar polls once a second.
  useEffect(() => {
    if (!active) return;
    musicState(true).then(apply);
    const off = onMusicChange(apply);
    const id = setInterval(() => musicState(false).then(apply), 1000);
    return () => {
      off();
      clearInterval(id);
    };
  }, [active, apply]);

  const play = useCallback(
    async (playlist: string, restart = false) => {
      setError(null);
      const r = await musicPlay(playlist, restart);
      if (r.error) setError(r.error);
      else apply(r.state ?? null);
      return !r.error;
    },
    [apply],
  );

  const control = useCallback(async (a: 'pause' | 'resume' | 'next' | 'previous') => apply(await musicControl(a)), [apply]);

  return { state, error, play, control };
}

export function clock(seconds?: number) {
  if (seconds == null || !isFinite(seconds)) return '0:00';
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
