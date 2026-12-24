import { Captions, Music, Pause, Play, SkipBack, SkipForward, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SONGS } from '../config/songs';
import { getActiveCueIndex } from '../utils/lyrics';
import {
  discoverHostedAudioUrls,
  enrichTrackMetadata,
  loadLocalAudioFile,
  loadLocalLyricsFile,
  type LoadedTrack,
} from '../utils/songLoader';

const INITIAL_TRACKS: LoadedTrack[] = SONGS.map((s) => ({
  id: s.id,
  baseName: s.baseName,
  url: null,
  isLocalPreview: false,
  title: s.title,
  artist: s.artist || '',
  lyrics: null,
}));

export function SongPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const [tracks, setTracks] = useState<LoadedTrack[]>(INITIAL_TRACKS);
  const [checkedHosted, setCheckedHosted] = useState(false);
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [wanted, setWanted] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('music') !== 'off';
    } catch {
      return true;
    }
  });
  const [showCaptions, setShowCaptions] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const playableTracks = useMemo(
    () =>
      tracks
        .map((track, idx) => ({ track, idx }))
        .filter(({ track }) => Boolean(track.url)),
    [tracks],
  );

  const hasHostedSongs = useMemo(
    () => tracks.some((t) => Boolean(t.url) && !t.isLocalPreview),
    [tracks],
  );

  const currentTrack = tracks[trackIndex];
  const hasCurrentAudio = Boolean(currentTrack?.url);

  // Discover m1 / m2 immediately so playback starts right away on open,
  // then load ID3 tags and .lrc/.vtt/.srt captions in the background.
  useEffect(() => {
    let active = true;
    discoverHostedAudioUrls().then((discovered) => {
      if (!active) return;
      setTracks(discovered);
      const firstPlayable = discovered.findIndex((t) => Boolean(t.url));
      if (firstPlayable !== -1) {
        setTrackIndex(firstPlayable);
      }
      setCheckedHosted(true);

      discovered.forEach((track, idx) => {
        if (!track.url) return;
        enrichTrackMetadata(track).then((patch) => {
          if (!active) return;
          setTracks((list) =>
            list.map((item, i) => (i === idx && !item.isLocalPreview ? { ...item, ...patch } : item)),
          );
        });
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Cleanup any local preview object URLs
  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const saveWanted = (value: boolean) => {
    try {
      sessionStorage.setItem('music', value ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
  };

  const playCurrent = async () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack?.url) return;
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  // Update audio source when active track URL changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const url = currentTrack?.url ?? '';
    if (!url) {
      audio.pause();
      audio.removeAttribute('src');
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    if (audio.getAttribute('data-track-url') !== url) {
      audio.src = url;
      audio.setAttribute('data-track-url', url);
      audio.currentTime = 0;
      setCurrentTime(0);
      setDuration(0);
      audio.load();
    }

    if (wanted) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [currentTrack?.url, wanted]);

  // First user gesture anywhere unlocks autoplay if the browser blocked it on open
  useEffect(() => {
    if (!wanted || isPlaying || !hasCurrentAudio) return;
    const unlock = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('.music-dock') || target?.closest?.('.music-drawer')) return;
      const audio = audioRef.current;
      if (!audio || !audio.src) return;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    };
    const events: Array<keyof DocumentEventMap> = ['pointerdown', 'click', 'touchend', 'keydown'];
    events.forEach((evt) => document.addEventListener(evt, unlock, true));
    return () => {
      events.forEach((evt) => document.removeEventListener(evt, unlock, true));
    };
  }, [wanted, isPlaying, hasCurrentAudio]);

  // Pause cleanly when page is hidden, resume when visible if wanted
  useEffect(() => {
    const onVisibility = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (document.hidden) {
        audio.pause();
      } else if (wanted && currentTrack?.url) {
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [wanted, currentTrack?.url]);

  const handleTogglePlay = () => {
    if (playableTracks.length === 0) {
      setDrawerOpen(true);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      setWanted(false);
      saveWanted(false);
      audio.pause();
      setIsPlaying(false);
    } else {
      setWanted(true);
      saveWanted(true);
      if (!currentTrack?.url) {
        setTrackIndex(playableTracks[0].idx);
      } else {
        playCurrent();
      }
    }
  };

  const handleSwitchTrack = (dir: 1 | -1) => {
    if (playableTracks.length <= 1) return;
    const pos = playableTracks.findIndex((p) => p.idx === trackIndex);
    const nextPos = pos === -1 ? 0 : (pos + dir + playableTracks.length) % playableTracks.length;
    setWanted(true);
    saveWanted(true);
    setTrackIndex(playableTracks[nextPos].idx);
  };

  const handleTrackEnded = () => {
    if (playableTracks.length === 0) return;
    if (playableTracks.length === 1) {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
      return;
    }
    handleSwitchTrack(1);
  };

  const handleAudioPick = async (index: number, file: File | null) => {
    if (!file) return;
    const prev = tracks[index];
    const updated = await loadLocalAudioFile(prev, file);
    if (updated.url && updated.isLocalPreview) {
      objectUrlsRef.current.push(updated.url);
    }
    setTracks((list) => list.map((item, i) => (i === index ? updated : item)));
    setTrackIndex(index);
    setWanted(true);
    saveWanted(true);
  };

  const handleLyricsPick = async (index: number, file: File | null) => {
    if (!file) return;
    const updated = await loadLocalLyricsFile(tracks[index], file);
    setTracks((list) => list.map((item, i) => (i === index ? updated : item)));
    setShowCaptions(true);
  };

  // Compute active lyric caption
  const activeCueIndex = useMemo(() => {
    if (!currentTrack?.lyrics) return -1;
    return getActiveCueIndex(currentTrack.lyrics, currentTime, duration);
  }, [currentTrack?.lyrics, currentTime, duration]);

  const activeCue =
    activeCueIndex >= 0 && currentTrack?.lyrics ? currentTrack.lyrics.cues[activeCueIndex] : null;
  const prevCue =
    activeCueIndex > 0 && currentTrack?.lyrics ? currentTrack.lyrics.cues[activeCueIndex - 1] : null;
  const nextCue =
    activeCueIndex >= 0 &&
    currentTrack?.lyrics &&
    activeCueIndex + 1 < currentTrack.lyrics.cues.length
      ? currentTrack.lyrics.cues[activeCueIndex + 1]
      : null;

  const hasLyrics = Boolean(currentTrack?.lyrics && currentTrack.lyrics.cues.length > 0);
  const captionsVisible = showCaptions && isPlaying && hasLyrics && Boolean(activeCue?.text);

  const trackLabel =
    playableTracks.length > 0
      ? currentTrack?.title || currentTrack?.id.toUpperCase()
      : checkedHosted
        ? 'Add m1 & m2'
        : 'Music';

  const trackSub =
    playableTracks.length > 0
      ? currentTrack?.artist || `${currentTrack.id.toUpperCase()} · ${playableTracks.length} songs`
      : checkedHosted
        ? 'Tap to load songs'
        : 'Loading';

  return (
    <>
      <audio
        ref={audioRef}
        autoPlay
        preload="auto"
        onCanPlay={() => {
          if (wanted && !isPlaying && currentTrack?.url) {
            playCurrent();
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={handleTrackEnded}
      />

      {/* Floating synchronized lyric captions */}
      {showCaptions && hasLyrics && (
        <div
          id="lyric-captions"
          className={captionsVisible ? '' : 'empty'}
          aria-live="polite"
          aria-atomic="true"
        >
          {prevCue?.text && <p className="lyric-prev">{prevCue.text}</p>}
          {activeCue?.text && (
            <p key={`${currentTrack.id}-${activeCueIndex}`} className="lyric-current">
              {activeCue.text}
            </p>
          )}
          {nextCue?.text && <p className="lyric-next">{nextCue.text}</p>}
        </div>
      )}

      {/* Compact music dock matching original burgundy & gold aesthetic */}
      <div
        className={`music-dock${!isPlaying && wanted && hasCurrentAudio ? ' blocked' : ''}`}
        role="region"
        aria-label="Music player"
      >
        <button
          type="button"
          className="music-icon-btn"
          onClick={handleTogglePlay}
          aria-pressed={isPlaying}
          aria-label={
            playableTracks.length === 0
              ? 'Load songs m1 and m2'
              : isPlaying
                ? 'Pause music'
                : 'Play music'
          }
        >
          {playableTracks.length === 0 ? (
            <Music size={15} />
          ) : isPlaying ? (
            <Pause size={15} />
          ) : (
            <Play size={15} />
          )}
        </button>

        <button
          type="button"
          className="music-track-meta text-left"
          onClick={() => {
            if (!hasHostedSongs) setDrawerOpen((v) => !v);
            else handleTogglePlay();
          }}
          aria-label={hasHostedSongs ? 'Toggle playback' : 'Preview local songs'}
        >
          <span className="music-track-title">{trackLabel}</span>
          <span className="music-track-sub">{trackSub}</span>
        </button>

        {playableTracks.length > 1 && (
          <>
            <span className="music-divider" aria-hidden="true" />
            <button
              type="button"
              className="music-icon-btn"
              onClick={() => handleSwitchTrack(-1)}
              aria-label="Previous song"
            >
              <SkipBack size={14} />
            </button>
            <button
              type="button"
              className="music-icon-btn"
              onClick={() => handleSwitchTrack(1)}
              aria-label="Next song"
            >
              <SkipForward size={14} />
            </button>
          </>
        )}

        {hasLyrics && (
          <>
            <span className="music-divider" aria-hidden="true" />
            <button
              type="button"
              className={`music-icon-btn${showCaptions ? ' active' : ''}`}
              onClick={() => setShowCaptions((v) => !v)}
              aria-pressed={showCaptions}
              aria-label={showCaptions ? 'Hide lyric captions' : 'Show lyric captions'}
              title={showCaptions ? 'Hide captions' : 'Show captions'}
            >
              <Captions size={15} />
            </button>
          </>
        )}
      </div>

      {/* Local preview drawer — only available when hosted m1/m2 aren't uploaded yet */}
      {drawerOpen && !hasHostedSongs && (
        <div
          className="music-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="music-drawer" role="dialog" aria-modal="true" aria-label="Song setup">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.26em] text-[#EAD3A5]">
                  Songs m1 &amp; m2
                </p>
                <p className="text-xs text-[#F2E6D1]/75 mt-1 leading-relaxed">
                  Preview your songs here before pushing them to GitHub inside{' '}
                  <code className="text-[#F6D69B]">public/</code>. Embedded MP3 lyrics and{' '}
                  <code className="text-[#F6D69B]">.lrc</code> / <code className="text-[#F6D69B]">.vtt</code> /{' '}
                  <code className="text-[#F6D69B]">.srt</code> caption files load automatically.
                </p>
              </div>
              <button
                type="button"
                className="p-1.5 rounded-full hover:bg-white/10 text-[#EAD3A5]"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 mt-4">
              {tracks.map((track, idx) => (
                <div
                  key={track.id}
                  className={`rounded-xl border p-3 transition-colors ${
                    trackIndex === idx && track.url
                      ? 'border-[#C9A66D] bg-[#C9A66D]/10'
                      : 'border-[#C9A66D]/30 bg-black/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#FBF3E5] truncate">
                        {track.id.toUpperCase()} — {track.title}
                      </p>
                      <p className="text-[11px] text-[#EAD3A5]/70 truncate">
                        {track.url
                          ? track.lyrics
                            ? track.lyrics.isSynced
                              ? `Synced captions ready (${track.lyrics.source})`
                              : `Lyrics loaded (${track.lyrics.cues.length} lines)`
                            : 'Audio ready · no lyrics found in file'
                          : `Drop public/${track.id}.mp3 on GitHub`}
                      </p>
                    </div>
                    {track.url && (
                      <button
                        type="button"
                        className="text-[10px] uppercase tracking-[0.2em] px-2.5 py-1 rounded-full border border-[#C9A66D]/60 text-[#F6D69B] hover:bg-[#C9A66D]/15 shrink-0"
                        onClick={() => {
                          setTrackIndex(idx);
                          setWanted(true);
                          saveWanted(true);
                        }}
                      >
                        {trackIndex === idx && isPlaying ? 'Playing' : 'Play'}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] px-2.5 py-1.5 rounded-full border border-[#C9A66D]/50 text-[#EAD3A5] hover:bg-[#C9A66D]/15 cursor-pointer">
                      <Upload size={11} />
                      <span>{track.url ? 'Change audio' : `Choose ${track.id}`}</span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => handleAudioPick(idx, e.target.files?.[0] ?? null)}
                      />
                    </label>

                    <label className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] px-2.5 py-1.5 rounded-full border border-[#C9A66D]/35 text-[#F2E6D1]/85 hover:bg-[#C9A66D]/10 cursor-pointer">
                      <Captions size={11} />
                      <span>{track.lyrics ? 'Replace lyrics' : 'Add .lrc / .vtt'}</span>
                      <input
                        type="file"
                        accept=".lrc,.vtt,.srt,.txt"
                        className="hidden"
                        onChange={(e) => handleLyricsPick(idx, e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-[#EAD3A5]/60 mt-4 leading-relaxed">
              For GitHub Pages, place <code className="text-[#F6D69B]">m1.mp3</code>,{' '}
              <code className="text-[#F6D69B]">m2.mp3</code>, and optional{' '}
              <code className="text-[#F6D69B]">m1.lrc</code> /{' '}
              <code className="text-[#F6D69B]">m2.lrc</code> inside <code className="text-[#F6D69B]">public/</code> —
              this preview panel disappears automatically once they are present.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
