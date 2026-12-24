export interface LyricCue {
  /** Start time in seconds (null if unsynchronized plain text). */
  time: number | null;
  /** Optional explicit end time in seconds (from VTT/SRT). */
  endTime?: number;
  text: string;
}

export type LyricsSource = 'lrc' | 'vtt' | 'srt' | 'id3-sylt' | 'id3-uslt-synced' | 'id3-uslt-plain' | 'config' | 'none';

export interface ParsedLyrics {
  cues: LyricCue[];
  isSynced: boolean;
  source: LyricsSource;
}

const LRC_TIME_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_OFFSET_RE = /^\[offset:([+-]?\d+)\]/im;

function lrcFractionToSeconds(raw: string | undefined): number {
  if (!raw) return 0;
  if (raw.length === 1) return Number(raw) / 10;
  if (raw.length === 2) return Number(raw) / 100;
  return Number(raw.slice(0, 3)) / 1000;
}

export function parseLrc(raw: string, source: LyricsSource = 'lrc'): ParsedLyrics | null {
  const offsetMatch = raw.match(LRC_OFFSET_RE);
  const offsetSec = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0;

  const cues: LyricCue[] = [];
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Reset lastIndex for global regex
    LRC_TIME_RE.lastIndex = 0;
    const matches: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = LRC_TIME_RE.exec(trimmed)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const frac = lrcFractionToSeconds(match[3]);
      // Positive offset in LRC shifts lyrics earlier
      matches.push(Math.max(0, minutes * 60 + seconds + frac - offsetSec));
    }

    if (matches.length === 0) continue;

    const text = trimmed.replace(LRC_TIME_RE, '').trim();
    // Skip pure metadata tags like [ar:...] or blank instrumental markers
    for (const time of matches) {
      cues.push({ time, text });
    }
  }

  if (cues.length === 0) return null;

  cues.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  return { cues, isSynced: true, source };
}

function parseTimestampToSeconds(ts: string): number | null {
  const cleaned = ts.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if ([h, m, s].some(Number.isNaN)) return null;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if ([m, s].some(Number.isNaN)) return null;
    return m * 60 + s;
  }
  return null;
}

export function parseTimedSubtitle(raw: string, source: 'vtt' | 'srt'): ParsedLyrics | null {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const cues: LyricCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx];
    const [startRaw, endAndSettings] = timeLine.split('-->');
    const endRaw = (endAndSettings ?? '').trim().split(/\s+/)[0];
    const start = parseTimestampToSeconds(startRaw);
    const end = parseTimestampToSeconds(endRaw);
    if (start === null) continue;

    const body = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!body) continue;

    cues.push({ time: start, endTime: end ?? undefined, text: body });
  }

  if (cues.length === 0) return null;
  cues.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  return { cues, isSynced: true, source };
}

export function parsePlainLyrics(raw: string, source: LyricsSource = 'id3-uslt-plain'): ParsedLyrics | null {
  const lines = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;
  return {
    cues: lines.map((text) => ({ time: null, text })),
    isSynced: false,
    source,
  };
}

export function parseAnyLyricsText(
  raw: string,
  formatHint?: 'lrc' | 'vtt' | 'srt' | 'auto',
  plainSource: LyricsSource = 'config',
): ParsedLyrics | null {
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return null;

  if (formatHint === 'vtt' || (formatHint === 'auto' && /^WEBVTT/i.test(trimmed))) {
    return parseTimedSubtitle(trimmed, 'vtt');
  }

  if (formatHint === 'srt' || (formatHint === 'auto' && /\d{2}:\d{2}:\d{2},\d{3}\s*-->/.test(trimmed))) {
    return parseTimedSubtitle(trimmed, 'srt');
  }

  if (trimmed.includes('-->') && formatHint !== 'lrc') {
    const vtt = parseTimedSubtitle(trimmed, 'vtt');
    if (vtt) return vtt;
  }

  const lrc = parseLrc(trimmed, formatHint === 'lrc' ? 'lrc' : plainSource === 'id3-uslt-plain' ? 'id3-uslt-synced' : 'lrc');
  if (lrc) return lrc;

  return parsePlainLyrics(trimmed, plainSource);
}

/**
 * Given current playback time & duration, find the active lyric cue index.
 * - For synced cues (LRC/VTT/SRT/SYLT): exact timestamp matching.
 * - For unsynced plain lyrics (USLT/plain text): gently paces lines across the song.
 */
export function getActiveCueIndex(
  parsed: ParsedLyrics | null,
  currentTime: number,
  duration: number,
): number {
  if (!parsed || parsed.cues.length === 0) return -1;

  if (parsed.isSynced) {
    let idx = -1;
    for (let i = 0; i < parsed.cues.length; i++) {
      const cue = parsed.cues[i];
      if (cue.time !== null && currentTime + 0.08 >= cue.time) {
        idx = i;
      } else {
        break;
      }
    }
    if (idx !== -1) {
      const active = parsed.cues[idx];
      if (active.endTime !== undefined && currentTime > active.endTime + 0.4) {
        return -1;
      }
    }
    return idx;
  }

  // Unsynced plain lyrics: gently pace across 92% of the song starting at 3%
  if (!duration || !Number.isFinite(duration) || duration <= 0) return 0;
  const startOffset = Math.min(4, duration * 0.04);
  const usable = Math.max(1, duration - startOffset - Math.min(4, duration * 0.04));
  const progress = Math.max(0, Math.min(0.9999, (currentTime - startOffset) / usable));
  if (currentTime < startOffset * 0.5) return -1;
  return Math.floor(progress * parsed.cues.length);
}
