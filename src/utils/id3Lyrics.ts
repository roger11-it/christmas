import { parseAnyLyricsText, type LyricCue, type ParsedLyrics } from './lyrics';

export interface Id3Metadata {
  title?: string;
  artist?: string;
  lyrics: ParsedLyrics | null;
}

function readSynchsafe(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function readUint24(view: DataView, offset: number): number {
  return (
    (view.getUint8(offset) << 16) |
    (view.getUint8(offset + 1) << 8) |
    view.getUint8(offset + 2)
  );
}

function removeUnsyncBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i++;
    }
  }
  const buffer = new ArrayBuffer(out.length);
  const result = new Uint8Array(buffer);
  result.set(out);
  return result;
}

function decodeText(bytes: Uint8Array, encoding: number): string {
  try {
    if (encoding === 0) {
      return new TextDecoder('iso-8859-1').decode(bytes);
    }
    if (encoding === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2));
      }
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2));
      }
      return new TextDecoder('utf-16le').decode(bytes);
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(bytes);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

function findNullTerminator(bytes: Uint8Array, start: number, encoding: number): number {
  const isTwoByte = encoding === 1 || encoding === 2;
  if (isTwoByte) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
    }
    return bytes.length;
  }
  for (let i = start; i < bytes.length; i++) {
    if (bytes[i] === 0) return i;
  }
  return bytes.length;
}

function parseUsltFrame(payload: Uint8Array): ParsedLyrics | null {
  if (payload.length < 5) return null;
  const encoding = payload[0];
  // bytes 1..3: language code (e.g. 'eng')
  const isTwoByte = encoding === 1 || encoding === 2;
  const descEnd = findNullTerminator(payload, 4, encoding);
  const textStart = descEnd + (isTwoByte ? 2 : 1);
  if (textStart >= payload.length) return null;
  const text = decodeText(payload.subarray(textStart), encoding).replace(/\0/g, '').trim();
  if (!text) return null;
  return parseAnyLyricsText(text, 'auto', 'id3-uslt-plain');
}

function parseSyltFrame(payload: Uint8Array): ParsedLyrics | null {
  if (payload.length < 8) return null;
  const encoding = payload[0];
  const isTwoByte = encoding === 1 || encoding === 2;
  // bytes 1..3: language
  const timeFormat = payload[4]; // 2 = milliseconds
  // byte 5: content type
  if (timeFormat !== 2) return null;

  const descEnd = findNullTerminator(payload, 6, encoding);
  let pos = descEnd + (isTwoByte ? 2 : 1);
  const cues: LyricCue[] = [];
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);

  while (pos + 4 < payload.length) {
    const strEnd = findNullTerminator(payload, pos, encoding);
    const rawLine = decodeText(payload.subarray(pos, strEnd), encoding).replace(/\0/g, '').trim();
    pos = strEnd + (isTwoByte ? 2 : 1);
    if (pos + 4 > payload.length) break;
    const ms = view.getUint32(pos, false);
    pos += 4;
    if (rawLine) {
      cues.push({ time: ms / 1000, text: rawLine });
    }
  }

  if (cues.length === 0) return null;
  cues.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  return { cues, isSynced: true, source: 'id3-sylt' };
}

function parseTextFrame(payload: Uint8Array): string | undefined {
  if (payload.length < 2) return undefined;
  const encoding = payload[0];
  const text = decodeText(payload.subarray(1), encoding).replace(/\0/g, '').trim();
  return text || undefined;
}

export function parseId3v2FromBuffer(buffer: ArrayBuffer): Id3Metadata {
  const result: Id3Metadata = { lyrics: null };
  if (buffer.byteLength < 10) return result;

  const view = new DataView(buffer);
  // Check "ID3" magic header
  if (view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) {
    return result;
  }

  const majorVersion = view.getUint8(3);
  if (majorVersion < 2 || majorVersion > 4) return result;
  const headerFlags = view.getUint8(5);
  const tagSize = readSynchsafe(view, 6);
  const availableEnd = Math.min(buffer.byteLength, 10 + tagSize);

  let body = new Uint8Array(buffer, 10, availableEnd - 10);
  if (majorVersion < 4 && (headerFlags & 0x80) !== 0) {
    body = removeUnsyncBytes(body);
  }

  const bodyView = new DataView(body.buffer, body.byteOffset, body.byteLength);
  let pos = 0;

  // Skip ID3v2.3/2.4 extended header if present
  if ((headerFlags & 0x40) !== 0 && majorVersion >= 3 && body.length >= 4) {
    const extSize = majorVersion === 4 ? readSynchsafe(bodyView, 0) : bodyView.getUint32(0, false) + 4;
    pos = Math.min(body.length, Math.max(0, extSize));
  }

  let usltFallback: ParsedLyrics | null = null;

  while (pos < body.length) {
    let frameId = '';
    let frameSize = 0;
    let frameFlags = 0;
    let headerLen = 0;

    if (majorVersion === 2) {
      if (pos + 6 > body.length) break;
      if (body[pos] === 0) break;
      frameId = String.fromCharCode(body[pos], body[pos + 1], body[pos + 2]);
      frameSize = readUint24(bodyView, pos + 3);
      headerLen = 6;
    } else {
      if (pos + 10 > body.length) break;
      if (body[pos] === 0) break;
      frameId = String.fromCharCode(body[pos], body[pos + 1], body[pos + 2], body[pos + 3]);
      frameSize = majorVersion === 4 ? readSynchsafe(bodyView, pos + 4) : bodyView.getUint32(pos + 4, false);
      frameFlags = bodyView.getUint16(pos + 8, false);
      headerLen = 10;
    }

    if (frameSize <= 0 || pos + headerLen + frameSize > body.length) break;

    let payload = body.subarray(pos + headerLen, pos + headerLen + frameSize);
    pos += headerLen + frameSize;

    // Handle per-frame unsynchronisation in ID3v2.4
    if (majorVersion === 4 && (frameFlags & 0x0002) !== 0) {
      payload = removeUnsyncBytes(payload);
    }

    if ((frameId === 'TIT2' || frameId === 'TT2') && !result.title) {
      result.title = parseTextFrame(payload);
    } else if ((frameId === 'TPE1' || frameId === 'TP1') && !result.artist) {
      result.artist = parseTextFrame(payload);
    } else if (frameId === 'SYLT' || frameId === 'SLT') {
      const sylt = parseSyltFrame(payload);
      if (sylt) {
        result.lyrics = sylt;
      }
    } else if (frameId === 'USLT' || frameId === 'ULT') {
      const uslt = parseUsltFrame(payload);
      if (uslt && (!usltFallback || (uslt.isSynced && !usltFallback.isSynced))) {
        usltFallback = uslt;
      }
    }
  }

  if (!result.lyrics && usltFallback) {
    result.lyrics = usltFallback;
  }

  return result;
}

/**
 * Reads ID3v2 header + embedded lyrics from a remote URL using Range requests
 * so large MP3 files don't block playback.
 */
export async function readId3FromUrl(url: string): Promise<Id3Metadata> {
  try {
    const headRes = await fetch(url, {
      headers: { Range: 'bytes=0-15' },
    });
    if (!headRes.ok) return { lyrics: null };
    const headBuf = await headRes.arrayBuffer();
    if (headBuf.byteLength < 10) return { lyrics: null };

    const headView = new DataView(headBuf);
    if (headView.getUint8(0) !== 0x49 || headView.getUint8(1) !== 0x44 || headView.getUint8(2) !== 0x33) {
      return { lyrics: null };
    }

    const tagSize = readSynchsafe(headView, 6);
    const totalNeeded = Math.min(tagSize + 10, 4 * 1024 * 1024); // Cap at 4MB

    // If server ignored Range and returned the full file, parse it directly
    if (headBuf.byteLength >= totalNeeded) {
      return parseId3v2FromBuffer(headBuf);
    }

    const tagRes = await fetch(url, {
      headers: { Range: `bytes=0-${totalNeeded - 1}` },
    });
    if (!tagRes.ok) return { lyrics: null };
    const tagBuf = await tagRes.arrayBuffer();
    return parseId3v2FromBuffer(tagBuf);
  } catch {
    return { lyrics: null };
  }
}

/**
 * Reads ID3v2 metadata & embedded lyrics directly from a user-selected File.
 */
export async function readId3FromFile(file: File): Promise<Id3Metadata> {
  try {
    const headerSlice = await file.slice(0, 16).arrayBuffer();
    if (headerSlice.byteLength < 10) return { lyrics: null };
    const view = new DataView(headerSlice);
    if (view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) {
      return { lyrics: null };
    }
    const tagSize = readSynchsafe(view, 6);
    const needed = Math.min(tagSize + 10, file.size, 8 * 1024 * 1024);
    const fullTag = await file.slice(0, needed).arrayBuffer();
    return parseId3v2FromBuffer(fullTag);
  } catch {
    return { lyrics: null };
  }
}
