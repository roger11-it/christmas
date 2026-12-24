import {
  AUDIO_EXTENSIONS,
  LYRIC_EXTENSIONS,
  SONGS,
  type SongConfig,
} from '../config/songs';
import { readId3FromFile, readId3FromUrl } from './id3Lyrics';
import { parseAnyLyricsText, type ParsedLyrics } from './lyrics';

export interface LoadedTrack {
  id: 'm1' | 'm2';
  baseName: string;
  url: string | null;
  isLocalPreview: boolean;
  title: string;
  artist: string;
  lyrics: ParsedLyrics | null;
}

function isHtmlLike(text: string): boolean {
  const head = text.trimStart().slice(0, 80).toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

async function probeAudioUrl(baseName: string): Promise<string | null> {
  for (const ext of AUDIO_EXTENSIONS) {
    const url = `./${baseName}.${ext}`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-15' },
      });
      if (!res.ok) continue;

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        continue;
      }

      // Some static hosts omit content-type; peek first bytes to reject HTML fallback
      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0) continue;
      const previewText = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, 16));
      if (isHtmlLike(previewText)) continue;

      return url;
    } catch {
      continue;
    }
  }
  return null;
}

async function probeLyricsFile(baseName: string): Promise<ParsedLyrics | null> {
  for (const ext of LYRIC_EXTENSIONS) {
    const url = `./${baseName}.${ext}`;
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) continue;

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) continue;

      const text = await res.text();
      if (!text.trim() || isHtmlLike(text)) continue;

      const normalizedExt = ext.toLowerCase() as 'lrc' | 'vtt' | 'srt';
      const parsed = parseAnyLyricsText(text, normalizedExt, normalizedExt);
      if (parsed && parsed.cues.length > 0) {
        return parsed;
      }
    } catch {
      continue;
    }
  }
  return null;
}

export async function discoverHostedAudioUrls(): Promise<LoadedTrack[]> {
  return Promise.all(
    SONGS.map(async (config) => {
      const url = await probeAudioUrl(config.baseName);
      const fallbackLyrics = config.lyrics?.trim()
        ? parseAnyLyricsText(config.lyrics, 'auto', 'config')
        : null;
      return {
        id: config.id,
        baseName: config.baseName,
        url,
        isLocalPreview: false,
        title: config.title,
        artist: config.artist || '',
        lyrics: fallbackLyrics,
      };
    }),
  );
}

export async function enrichTrackMetadata(track: LoadedTrack): Promise<Partial<LoadedTrack>> {
  const externalLyrics = await probeLyricsFile(track.baseName);
  let title = track.title;
  let artist = track.artist;
  let embeddedLyrics: ParsedLyrics | null = null;

  if (track.url) {
    const id3 = await readId3FromUrl(track.url);
    if (id3.title) title = id3.title;
    if (id3.artist) artist = id3.artist;
    embeddedLyrics = id3.lyrics;
  }

  const patch: Partial<LoadedTrack> = { title, artist };
  if (externalLyrics) {
    patch.lyrics = externalLyrics;
  } else if (embeddedLyrics) {
    patch.lyrics = embeddedLyrics;
  }
  return patch;
}

export async function loadHostedTrack(config: SongConfig): Promise<LoadedTrack> {
  const [url, externalLyrics] = await Promise.all([
    probeAudioUrl(config.baseName),
    probeLyricsFile(config.baseName),
  ]);

  let title = config.title;
  let artist = config.artist || '';
  let embeddedLyrics: ParsedLyrics | null = null;

  if (url) {
    const id3 = await readId3FromUrl(url);
    if (id3.title) title = id3.title;
    if (id3.artist) artist = id3.artist;
    embeddedLyrics = id3.lyrics;
  }

  let lyrics: ParsedLyrics | null = externalLyrics;
  if (!lyrics && embeddedLyrics) {
    lyrics = embeddedLyrics;
  }
  if (!lyrics && config.lyrics?.trim()) {
    lyrics = parseAnyLyricsText(config.lyrics, 'auto', 'config');
  }

  return {
    id: config.id,
    baseName: config.baseName,
    url,
    isLocalPreview: false,
    title,
    artist,
    lyrics,
  };
}

export async function loadAllHostedTracks(): Promise<LoadedTrack[]> {
  return Promise.all(SONGS.map((song) => loadHostedTrack(song)));
}

export async function loadLocalAudioFile(
  existing: LoadedTrack,
  file: File,
): Promise<LoadedTrack> {
  const objectUrl = URL.createObjectURL(file);
  const id3 = await readId3FromFile(file);
  const cleanName = file.name.replace(/\.[^/.]+$/, '');

  return {
    ...existing,
    url: objectUrl,
    isLocalPreview: true,
    title: id3.title || cleanName || existing.title,
    artist: id3.artist || existing.artist,
    lyrics: id3.lyrics ?? existing.lyrics,
  };
}

export async function loadLocalLyricsFile(
  existing: LoadedTrack,
  file: File,
): Promise<LoadedTrack> {
  const text = await file.text();
  const ext = file.name.split('.').pop()?.toLowerCase();
  const hint = ext === 'lrc' || ext === 'vtt' || ext === 'srt' ? ext : 'auto';
  const parsed = parseAnyLyricsText(text, hint, 'config');
  return {
    ...existing,
    lyrics: parsed,
  };
}
