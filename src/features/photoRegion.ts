export type PhotoRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function isPhotoRegion(region: PhotoRegion) {
  const { x, y, width, height } = region;
  return (
    [x, y, width, height].every(Number.isFinite) &&
    x >= 0 &&
    y >= 0 &&
    width >= 0.01 &&
    height >= 0.01 &&
    x + width <= 1 + Number.EPSILON &&
    y + height <= 1 + Number.EPSILON
  );
}

export function photoRegionPixels(
  region: PhotoRegion,
  width: number,
  height: number,
) {
  if (!isPhotoRegion(region)) throw new Error('区域超出照片，或宽高不足 1%。');
  const left = Math.round(region.x * width);
  const top = Math.round(region.y * height);
  const right = Math.min(width, Math.round((region.x + region.width) * width));
  const bottom = Math.min(
    height,
    Math.round((region.y + region.height) * height),
  );
  if (right - left < 8 || bottom - top < 8)
    throw new Error('区域至少需要 8 × 8 个原图像素。');
  return { left, top, width: right - left, height: bottom - top };
}

export function describePhotoRegion(region: PhotoRegion) {
  const percent = (value: number) => `${Number((100 * value).toFixed(2))}%`;
  return `左 ${percent(region.x)}、上 ${percent(region.y)}、宽 ${percent(region.width)}、高 ${percent(region.height)}`;
}
