// Client-side photo compression: every upload to /api/vision is a JPEG of at most 1 MB.
// Rural uplinks are slow, and the model downsizes anything over ~1568 px anyway.

export const MAX_PHOTO_BYTES = 1_000_000;
const MAX_EDGE = 1600;
const MIN_EDGE = 480;
const QUALITIES = [0.85, 0.75, 0.65, 0.55];

export interface CompressedPhoto {
  blob: Blob;
  width: number;
  height: number;
}

interface Decoded {
  src: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

/** Decodes a picked file, applying its EXIF rotation so the pixels are upright. */
async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { src: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { src: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the photo'))), 'image/jpeg', quality),
  );

/**
 * Re-encodes as JPEG ≤ `maxBytes`: long edge capped at 1600 px, then quality stepped down
 * 0.85 → 0.55, then the long edge shrunk by a quarter at a time (not below 480 px).
 * Always re-encodes, so EXIF rotation is baked in and location metadata is dropped.
 */
export async function compressImage(input: Blob | HTMLCanvasElement, maxBytes = MAX_PHOTO_BYTES): Promise<CompressedPhoto> {
  const decoded: Decoded =
    input instanceof HTMLCanvasElement ? { src: input, width: input.width, height: input.height, close: () => {} } : await decode(input);
  const { src, width: w, height: h } = decoded;
  if (!w || !h) throw new Error('The photo is empty');

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');

  try {
    let edge = Math.min(MAX_EDGE, Math.max(w, h));
    for (;;) {
      const scale = edge / Math.max(w, h);
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      ctx.fillStyle = '#fff'; // transparent PNGs get a white background, not black
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
      for (const q of QUALITIES) {
        const blob = await toJpeg(canvas, q);
        if (blob.size <= maxBytes) return { blob, width: canvas.width, height: canvas.height };
      }
      if (edge <= MIN_EDGE) break;
      edge = Math.max(MIN_EDGE, Math.round(edge * 0.75));
    }
    const last = await toJpeg(canvas, 0.4);
    if (last.size <= maxBytes) return { blob: last, width: canvas.width, height: canvas.height };
    throw new Error('Could not get the photo under 1 MB');
  } finally {
    decoded.close();
  }
}

/** Grabs the current video frame, cropped to the centred square the viewfinder shows (object-cover). */
export function grabSquareFrame(video: HTMLVideoElement): HTMLCanvasElement {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error('The camera has no picture yet');
  const side = Math.min(vw, vh);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  canvas.getContext('2d')!.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, side, side);
  return canvas;
}
