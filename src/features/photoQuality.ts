export type PhotoIssue = 'dark' | 'blur' | 'insufficient';

export type PhotoQuality = {
  meanLuma: number;
  darkPercent: number;
  blurScore: number | null;
};

export type QualityThresholds = { darkPercent: number; blurScore: number };

const darkPixelLuma = 48;
const defaultThresholds: QualityThresholds = { darkPercent: 60, blurScore: 85 };

export function measurePhotoQuality(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): PhotoQuality {
  const luma = new Uint8Array(width * height);
  let visibleCount = 0;
  let darkCount = 0;
  let lumaSum = 0;

  for (let i = 0; i < luma.length; i++) {
    const offset = i * 4;
    if (pixels[offset + 3] < 128) continue;
    const value =
      (54 * pixels[offset] +
        183 * pixels[offset + 1] +
        19 * pixels[offset + 2]) >>
      8;
    luma[i] = value;
    lumaSum += value;
    visibleCount++;
    if (value < darkPixelLuma) darkCount++;
  }

  if (!visibleCount) throw new Error('照片中没有可分析的非透明像素。');

  let sampleCount = 0;
  let laplacianSum = 0;
  let laplacianSquareSum = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (
        pixels[i * 4 + 3] < 128 ||
        pixels[(i - 1) * 4 + 3] < 128 ||
        pixels[(i + 1) * 4 + 3] < 128 ||
        pixels[(i - width) * 4 + 3] < 128 ||
        pixels[(i + width) * 4 + 3] < 128
      )
        continue;
      const laplacian =
        luma[i - 1] +
        luma[i + 1] +
        luma[i - width] +
        luma[i + width] -
        4 * luma[i];
      laplacianSum += laplacian;
      laplacianSquareSum += laplacian * laplacian;
      sampleCount++;
    }
  }

  return {
    meanLuma: lumaSum / visibleCount,
    darkPercent: (100 * darkCount) / visibleCount,
    // A variance with fewer than two valid neighborhoods cannot distinguish blur.
    blurScore:
      sampleCount >= 2
        ? Math.max(
            0,
            laplacianSquareSum / sampleCount -
              (laplacianSum / sampleCount) ** 2,
          )
        : null,
  };
}

export function getPhotoIssues(
  quality: PhotoQuality,
  thresholds: QualityThresholds = defaultThresholds,
): PhotoIssue[] {
  const issues: PhotoIssue[] = [];
  if (quality.darkPercent >= thresholds.darkPercent) issues.push('dark');
  if (quality.blurScore === null) issues.push('insufficient');
  else if (quality.blurScore < thresholds.blurScore) issues.push('blur');
  return issues;
}
