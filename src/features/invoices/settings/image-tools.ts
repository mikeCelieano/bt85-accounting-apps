export const LOGO_MAX_SIDE = 800;
const LOGO_MAX_CHARS = 409_600;
export const SIGNATURE_MAX_WIDTH = 600;
export const SIGNATURE_MAX_HEIGHT = 240;
const SIGNATURE_MAX_CHARS = 307_200;
const SOURCE_MAX_BYTES = 20 * 1024 * 1024;
export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";

const JPEG_QUALITIES = [0.85, 0.75, 0.65];
const SHRINK_STEPS = [1, 0.85, 0.7, 0.55, 0.4, 0.3, 0.2];

/** The message is plain Indonesian and safe to show as it is. */
export class ImageError extends Error {}

export type PreparedImage = { dataUrl: string; width: number; height: number };

/** Largest size that fits the box and keeps the proportions; small images stay as they are. */
function fitWithin(width: number, height: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function hasTransparency(pixels: Uint8ClampedArray): boolean {
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 255) return true;
  }
  return false;
}

const luma = (pixels: Uint8ClampedArray, i: number) => 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];

/**
 * Turns the paper into transparency while the ink stays. The paper level is read from the picture itself, so a grey,
 * shadowed or yellowish photo works as well as a clean white one. Pixels that are already transparent stay transparent.
 */
function removeWhiteBackground(pixels: Uint8ClampedArray): void {
  const histogram = new Uint32Array(256);
  let counted = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) continue;
    histogram[Math.round(luma(pixels, i))] += 1;
    counted += 1;
  }
  if (counted === 0) return;

  // Paper covers most of a photo of a signature, so a high percentile finds its brightness.
  let seen = 0;
  let paper = 255;
  for (let level = 0; level < 256; level += 1) {
    seen += histogram[level];
    if (seen >= counted * 0.7) {
      paper = level;
      break;
    }
  }
  paper = Math.max(paper, 160);

  const clear = paper * 0.9;
  const solid = paper * 0.5;
  for (let i = 0; i < pixels.length; i += 4) {
    const opacity = Math.min(1, Math.max(0, (clear - luma(pixels, i)) / (clear - solid)));
    pixels[i + 3] = Math.round(Math.min(pixels[i + 3], opacity * 255));
  }
}

function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new ImageError("Browser ini tidak bisa memproses gambar. Coba browser lain.");
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

function pixelsOf(canvas: HTMLCanvasElement): ImageData {
  return context(canvas).getImageData(0, 0, canvas.width, canvas.height);
}

function scaled(source: HTMLCanvasElement, factor: number): HTMLCanvasElement {
  if (factor === 1) return source;
  const target = newCanvas(Math.max(1, Math.round(source.width * factor)), Math.max(1, Math.round(source.height * factor)));
  context(target).drawImage(source, 0, 0, target.width, target.height);
  return target;
}

function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageError("Gambar tidak bisa dibuka. Pilih file PNG atau JPEG lain."));
    };
    image.src = url;
  });
}

/** Reads the picture (turned upright, as the camera saved it) and draws it no larger than the box. */
export async function loadFitted(file: File, maxWidth: number, maxHeight: number): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith("image/")) throw new ImageError("File ini bukan gambar. Pilih file PNG atau JPEG.");
  if (file.size > SOURCE_MAX_BYTES) throw new ImageError("File terlalu besar. Pilih gambar yang lebih kecil dari 20 MB.");
  const image = await decode(file);
  if (image.naturalWidth === 0 || image.naturalHeight === 0) throw new ImageError("Gambar tidak bisa dibuka. Pilih file PNG atau JPEG lain.");
  const size = fitWithin(image.naturalWidth, image.naturalHeight, maxWidth, maxHeight);
  const canvas = newCanvas(size.width, size.height);
  context(canvas).drawImage(image, 0, 0, size.width, size.height);
  return canvas;
}

const TOO_COMPLEX = new ImageError("Gambar ini terlalu rumit untuk diperkecil. Pilih gambar lain.");

function prepared(canvas: HTMLCanvasElement, dataUrl: string): PreparedImage {
  return { dataUrl, width: canvas.width, height: canvas.height };
}

/** PNG when the picture has transparency (so a logo keeps its clear corners), otherwise JPEG; shrinks until it fits. */
export function encodeLogo(base: HTMLCanvasElement): PreparedImage {
  const transparent = hasTransparency(pixelsOf(base).data);
  for (const step of SHRINK_STEPS) {
    const canvas = scaled(base, step);
    const attempts = transparent ? [canvas.toDataURL("image/png")] : JPEG_QUALITIES.map((quality) => canvas.toDataURL("image/jpeg", quality));
    const fit = attempts.find((url) => url.length <= LOGO_MAX_CHARS);
    if (fit) return prepared(canvas, fit);
  }
  throw TOO_COMPLEX;
}

/** Signatures are always PNG so the paper can be transparent on the invoice. */
export function encodeSignature(base: HTMLCanvasElement, clearPaper: boolean): PreparedImage {
  let source = base;
  const image = pixelsOf(base);
  // A picture that already has a transparent background has no paper to clear.
  if (clearPaper && !hasTransparency(image.data)) {
    removeWhiteBackground(image.data);
    source = newCanvas(base.width, base.height);
    context(source).putImageData(image, 0, 0);
  }
  for (const step of SHRINK_STEPS) {
    const canvas = scaled(source, step);
    const url = canvas.toDataURL("image/png");
    if (url.length <= SIGNATURE_MAX_CHARS) return prepared(canvas, url);
  }
  throw TOO_COMPLEX;
}

export function isTransparent(base: HTMLCanvasElement): boolean {
  return hasTransparency(pixelsOf(base).data);
}

/** Lets the browser paint a "working" message before the synchronous image work starts. */
export function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}
