import { measurePhotoQuality } from "./photoQuality";
import { photoRegionPixels } from "./photoRegion";
import { prepareLinePixels } from "./photoReadings";
import type { PhotoRegion } from "./photoRegion";

export const photoModes = ["auto", "brighten", "sharpen"] as const;
export type PhotoMode = (typeof photoModes)[number];

type PhotoType = "image/jpeg" | "image/png" | "image/webp";

interface DecodedPhoto {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

const maxFileBytes = 20 * 1024 * 1024;
const maxOutputEdge = 2048;

async function detectPhotoType(file: File): Promise<PhotoType> {
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const fourCC = (start: number) =>
    String.fromCharCode(...header.subarray(start, start + 4));

  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff)
    return "image/jpeg";
  if (
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (byte, i) => header[i] === byte,
    )
  ) {
    return "image/png";
  }
  if (fourCC(0) === "RIFF" && fourCC(8) === "WEBP") return "image/webp";

  const heifBrand = /^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)$/;
  if (
    (fourCC(4) === "ftyp" && heifBrand.test(fourCC(8))) ||
    /\.(heic|heif)$/i.test(file.name) ||
    /^image\/(heic|heif)(-sequence)?$/i.test(file.type)
  ) {
    throw new Error(
      "暂不支持 HEIC 或 HEIF，请先将照片转换为 JPEG、PNG 或 WebP。",
    );
  }
  throw new Error("请选择 JPEG、PNG 或 WebP 照片。");
}

// The browser codec may finish after cancellation. Dispose of any late result.
function abortable<T>(
  pending: Promise<T>,
  signal?: AbortSignal,
  dispose?: (value: T) => void,
) {
  if (!signal) return pending;

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) {
      signal.removeEventListener("abort", onAbort);
      onAbort();
    }

    pending.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) dispose?.(value);
        else resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function decodePhoto(
  file: File,
  type: PhotoType,
  signal?: AbortSignal,
): Promise<DecodedPhoto> {
  const imageBlob = file.type === type ? file : file.slice(0, file.size, type);
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await abortable(
        createImageBitmap(imageBlob),
        signal,
        (image) => image.close(),
      );
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Some browsers can display formats that their bitmap decoder cannot read.
      signal?.throwIfAborted();
    }
  }

  const image = new Image();
  const url = URL.createObjectURL(imageBlob);
  const release = () => {
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  };
  try {
    image.src = url;
    await abortable(image.decode(), signal);
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release,
    };
  } catch {
    release();
    signal?.throwIfAborted();
    throw new Error("这张照片无法读取，请尝试重新导出后再选择。");
  }
}

async function yieldToBrowser(signal?: AbortSignal) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  signal?.throwIfAborted();
}

async function openPhoto(file: File, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (file.size > maxFileBytes)
    throw new Error("照片大小请控制在 20 MB 以内。");
  const type = await abortable(detectPhotoType(file), signal);
  signal?.throwIfAborted();
  return { photo: await decodePhoto(file, type, signal), type };
}

async function measurePhoto(
  file: File,
  signal?: AbortSignal,
  region?: PhotoRegion,
) {
  const { photo, type } = await openPhoto(file, signal);
  const { width, height } = photo;
  const canvas = document.createElement("canvas");

  try {
    signal?.throwIfAborted();
    const crop = region
      ? photoRegionPixels(region, width, height)
      : { left: 0, top: 0, width, height };
    const scale = Math.min(1, 256 / Math.max(crop.width, crop.height));
    canvas.width = Math.max(1, Math.round(crop.width * scale));
    canvas.height = Math.max(1, Math.round(crop.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("当前浏览器无法处理这张照片。");
    context.imageSmoothingQuality = "high";
    if (region) {
      context.drawImage(
        photo.source,
        crop.left,
        crop.top,
        crop.width,
        crop.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    } else {
      context.drawImage(photo.source, 0, 0, canvas.width, canvas.height);
    }
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return {
      width,
      height,
      type,
      quality: measurePhotoQuality(data, canvas.width, canvas.height),
      thumbnail: region ? "" : canvas.toDataURL("image/webp", 0.72),
    };
  } finally {
    photo.release();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function inspectPhoto(file: File, signal?: AbortSignal) {
  return measurePhoto(file, signal);
}

function toPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("选区无法生成图片。")),
      "image/png",
    ),
  );
}

export async function cropTextLine(
  file: File,
  region: PhotoRegion,
  signal: AbortSignal,
) {
  const { photo } = await openPhoto(file, signal);
  const canvas = document.createElement("canvas");
  try {
    const crop = photoRegionPixels(region, photo.width, photo.height);
    const scale = Math.min(
      4,
      2048 / crop.width,
      Math.max(1, 96 / crop.height),
      512 / crop.height,
    );
    const w = Math.max(1, Math.round(crop.width * scale));
    const h = Math.max(1, Math.round(crop.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("当前浏览器无法读取选区。");
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      photo.source,
      crop.left,
      crop.top,
      crop.width,
      crop.height,
      0,
      0,
      w,
      h,
    );
    const original = await toPng(canvas);
    signal.throwIfAborted();
    const pixels = ctx.getImageData(0, 0, w, h);
    if (!prepareLinePixels(pixels.data)) return { original };
    canvas.width = w + 32;
    canvas.height = h + 32;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w + 32, h + 32);
    ctx.putImageData(pixels, 16, 16);
    return { original, png: await toPng(canvas) };
  } finally {
    photo.release();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function inspectPhotoRegion(
  file: File,
  region: PhotoRegion,
  signal?: AbortSignal,
) {
  return (await measurePhoto(file, signal, region)).quality;
}

async function enhancePixels(
  image: ImageData,
  mode: PhotoMode,
  signal?: AbortSignal,
) {
  const { data, width, height } = image;
  const luma = new Uint8Array(width * height);
  let weightedLuma = 0;
  let totalAlpha = 0;
  let nextYield = performance.now() + 8;

  for (let y = 0; y < height; y++) {
    const rowStart = y * width;
    for (let x = 0; x < width; x++) {
      const pixel = rowStart + x;
      const offset = pixel * 4;
      // Integer Rec. 709 luma approximation, in the same 0–255 range as the channels.
      luma[pixel] =
        (54 * data[offset] + 183 * data[offset + 1] + 19 * data[offset + 2]) >>
        8;
      if (mode === "auto") {
        weightedLuma += luma[pixel] * data[offset + 3];
        totalAlpha += data[offset + 3];
      }
    }
    if (y % 16 === 0 && performance.now() >= nextYield) {
      await yieldToBrowser(signal);
      nextYield = performance.now() + 8;
    }
  }

  const average = totalAlpha ? weightedLuma / totalAlpha : 156;
  const liftStrength =
    mode === "brighten"
      ? 0.86
      : 0.5 * Math.min(1, Math.max(0, (156 - average) / 108));
  const liftByLuma = new Float32Array(256);
  if (mode !== "sharpen") {
    for (let i = 0; i < liftByLuma.length; i++) {
      const level = i / 255;
      liftByLuma[i] = (Math.sqrt(level) - level) * liftStrength;
    }
  }

  const sharpenStrength = mode === "sharpen" ? 0.32 : 0.16;
  const sharpenLimit = mode === "sharpen" ? 14 : 6;
  nextYield = performance.now() + 8;

  for (let y = 0; y < height; y++) {
    const rowStart = y * width;
    for (let x = 0; x < width; x++) {
      const pixel = rowStart + x;
      const offset = pixel * 4;
      if (data[offset + 3] === 0) continue;

      const level = luma[pixel];
      const lift = liftByLuma[level];
      const red = data[offset] + (255 - data[offset]) * lift;
      const green = data[offset + 1] + (255 - data[offset + 1]) * lift;
      const blue = data[offset + 2] + (255 - data[offset + 2]) * lift;
      let correction = 0;

      if (
        mode !== "brighten" &&
        x > 0 &&
        x + 1 < width &&
        y > 0 &&
        y + 1 < height
      ) {
        const left = pixel - 1;
        const right = pixel + 1;
        const above = pixel - width;
        const below = pixel + width;
        const leftAlpha = data[left * 4 + 3];
        const rightAlpha = data[right * 4 + 3];
        const aboveAlpha = data[above * 4 + 3];
        const belowAlpha = data[below * 4 + 3];
        const neighborAlpha = leftAlpha + rightAlpha + aboveAlpha + belowAlpha;

        if (neighborAlpha > 0) {
          const neighborLuma =
            (luma[left] * leftAlpha +
              luma[right] * rightAlpha +
              luma[above] * aboveAlpha +
              luma[below] * belowAlpha) /
            neighborAlpha;
          const detail = level - neighborLuma;
          const amplitude = Math.min(
            sharpenLimit,
            Math.max(0, Math.abs(detail) - 2) * sharpenStrength,
          );
          correction = Math.max(
            -Math.min(red, green, blue),
            Math.min(
              255 - Math.max(red, green, blue),
              Math.sign(detail) * amplitude,
            ),
          );
        }
      }

      data[offset] = red + correction;
      data[offset + 1] = green + correction;
      data[offset + 2] = blue + correction;
    }
    if (y % 16 === 0 && performance.now() >= nextYield) {
      await yieldToBrowser(signal);
      nextYield = performance.now() + 8;
    }
  }
}

export async function enhancePhoto(
  file: File,
  mode: PhotoMode,
  signal?: AbortSignal,
): Promise<{
  blob: Blob;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}> {
  const { photo, type } = await openPhoto(file, signal);
  const { width: originalWidth, height: originalHeight } = photo;
  const scale = Math.min(
    1,
    maxOutputEdge / Math.max(originalWidth, originalHeight),
  );
  const width = Math.max(1, Math.round(originalWidth * scale));
  const height = Math.max(1, Math.round(originalHeight * scale));
  const canvas = document.createElement("canvas");

  try {
    let context: CanvasRenderingContext2D;
    try {
      signal?.throwIfAborted();
      canvas.width = width;
      canvas.height = height;
      const drawingContext = canvas.getContext("2d");
      if (!drawingContext) throw new Error("当前浏览器无法处理这张照片。");
      context = drawingContext;
      context.imageSmoothingQuality = "high";
      context.drawImage(photo.source, 0, 0, width, height);
    } finally {
      photo.release();
    }

    const pixels = context.getImageData(0, 0, width, height);
    await enhancePixels(pixels, mode, signal);
    signal?.throwIfAborted();
    context.putImageData(pixels, 0, 0);

    const encoded = new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("处理后的照片无法保存，请重试。"));
        },
        // Preserve transparency and avoid unreliable WebP downloads from file URLs.
        type === "image/webp" ? "image/png" : type,
        0.92,
      );
    });
    const blob = await abortable(encoded, signal);
    return { blob, width, height, originalWidth, originalHeight };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
