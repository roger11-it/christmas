export interface SongConfig {
  id: 'm1' | 'm2';
  /** Base filename inside `public/` (without extension). */
  baseName: string;
  /** Default display title (overridden automatically if MP3 ID3 title tag exists). */
  title: string;
  /** Optional default artist (overridden automatically if MP3 ID3 artist tag exists). */
  artist?: string;
  /**
   * Optional fallback lyrics (used only if no `m1.lrc`/`m1.vtt`/`m1.srt` file
   * is found and the audio file has no embedded ID3 lyrics).
   * Supports LRC timestamps like `[00:12.50] Hello line` OR plain lines.
   */
  lyrics?: string;
}

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'MP3', 'M4A'] as const;
export const LYRIC_EXTENSIONS = ['lrc', 'vtt', 'srt', 'LRC', 'VTT', 'SRT'] as const;

/* ============================================================
   SONG CONFIGURATION (m1 & m2)
   Drop `m1.mp3` & `m2.mp3` (plus optional `m1.lrc` & `m2.lrc`)
   into the `public/` folder before pushing to GitHub.
   ============================================================ */
export const SONGS: SongConfig[] = [
  {
    id: 'm1',
    baseName: 'm1',
    title: 'Song 1',
    artist: '',
    lyrics: '',
  },
  {
    id: 'm2',
    baseName: 'm2',
    title: 'Song 2',
    artist: '',
    lyrics: '',
  },
];
