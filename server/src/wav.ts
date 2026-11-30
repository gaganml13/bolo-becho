// Minimal PCM WAV helpers: enough to measure duration and split long recordings
// into chunks that fit Sarvam's 30-second limit for the synchronous REST API.

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** Byte offset of the PCM data */
  dataOffset: number;
  /** Byte length of the PCM data */
  dataLength: number;
  durationSec: number;
}

/** Parses a RIFF/WAVE PCM header. Returns null for anything that isn't a PCM WAV. */
export function parseWav(buf: Buffer): WavInfo | null {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;

  let offset = 12;
  let fmt: { format: number; channels: number; sampleRate: number; bitsPerSample: number } | null = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bitsPerSample: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data' && fmt) {
      // 1 = PCM, 0xFFFE = WAVE_FORMAT_EXTENSIBLE (still PCM for our purposes)
      if (fmt.format !== 1 && fmt.format !== 0xfffe) return null;
      const dataLength = Math.min(size, buf.length - body);
      const bytesPerSec = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8);
      return { ...fmt, dataOffset: body, dataLength, durationSec: dataLength / bytesPerSec };
    }
    offset = body + size + (size % 2); // chunks are word-aligned
  }
  return null;
}

/** Wraps raw PCM bytes in a 44-byte WAV header. */
export function encodeWav(pcm: Buffer, sampleRate: number, channels: number, bitsPerSample: number): Buffer {
  const header = Buffer.alloc(44);
  const blockAlign = channels * (bitsPerSample / 8);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export interface WavChunk {
  wav: Buffer;
  durationSec: number;
}

/**
 * Splits a 16-bit PCM WAV into chunks of at most `maxSec`. Each cut is moved to
 * the quietest 100 ms window in the last `searchSec` before the limit, so words
 * are not sliced in half where possible.
 */
export function splitWav(buf: Buffer, info: WavInfo, maxSec = 29, searchSec = 4): WavChunk[] {
  if (info.durationSec <= maxSec || info.bitsPerSample !== 16) {
    return [{ wav: buf, durationSec: info.durationSec }];
  }
  const frameBytes = info.channels * 2;
  const pcm = buf.subarray(info.dataOffset, info.dataOffset + info.dataLength);
  const totalFrames = Math.floor(pcm.length / frameBytes);
  const maxFrames = Math.floor(maxSec * info.sampleRate);
  const win = Math.max(1, Math.floor(0.1 * info.sampleRate));

  const energy = (from: number) => {
    let sum = 0;
    for (let f = from; f < from + win && f < totalFrames; f++) {
      const s = pcm.readInt16LE(f * frameBytes);
      sum += s * s;
    }
    return sum;
  };

  const chunks: WavChunk[] = [];
  let start = 0;
  while (start < totalFrames) {
    let end = Math.min(totalFrames, start + maxFrames);
    if (end < totalFrames) {
      let best = end;
      let bestEnergy = Infinity;
      const searchFrom = Math.max(start + win, end - Math.floor(searchSec * info.sampleRate));
      for (let f = end - win; f >= searchFrom; f -= Math.floor(win / 2)) {
        const e = energy(f);
        if (e < bestEnergy) {
          bestEnergy = e;
          best = f + Math.floor(win / 2);
        }
      }
      end = best;
    }
    // A sliver at the very end carries no speech and can be rejected upstream.
    if (chunks.length > 0 && end - start < 0.25 * info.sampleRate) break;
    const slice = pcm.subarray(start * frameBytes, end * frameBytes);
    chunks.push({
      wav: encodeWav(Buffer.from(slice), info.sampleRate, info.channels, 16),
      durationSec: (end - start) / info.sampleRate,
    });
    start = end;
  }
  return chunks;
}
