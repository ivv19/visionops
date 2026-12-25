import { csvField } from './photoRetakes';
import { describePhotoRegion, type PhotoRegion } from './photoRegion';

export type Reading = {
  region: PhotoRegion;
  field: string;
  value: string;
  text: string;
  confidence?: number;
};

type ReadingPhoto = {
  number: number;
  filename: string;
  identifier: string;
  readings: Reading[];
};

export function readingsCsv(photos: ReadingPhoto[], sample?: string) {
  const table = [
    [
      '队列序号',
      '文件名',
      '交接标识',
      '字段名称',
      '确认读数',
      '识别候选',
      '引擎置信分',
      '原图位置',
      '来源',
    ],
    ...photos.flatMap(({ number, filename, identifier, readings }) =>
      readings.map((r) => [
        String(number),
        filename,
        identifier,
        r.field,
        r.value,
        r.text,
        r.confidence === undefined ? '' : String(r.confidence),
        describePhotoRegion(r.region),
        sample ? '样例 · ' + sample : '本地照片',
      ]),
    ),
  ];
  return (
    '\uFEFF' +
    table.map((row) => row.map(csvField).join(',')).join('\r\n') +
    '\r\n'
  );
}

// Stretch the central 96% of the luminance histogram. Treat a dark majority as
// a dark background, leaving the reference crop unchanged for manual review.
export function prepareLinePixels(data: Uint8ClampedArray) {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const gray =
      (54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2] + 128) >> 8;
    data[i] = gray;
    histogram[gray]++;
  }
  const percentile = (q: number) => {
    let n = Math.ceil((q * data.length) / 4);
    for (let i = 0; i < 256; i++) {
      n -= histogram[i];
      if (n <= 0) return i;
    }
    return 255;
  };
  const low = percentile(0.02),
    high = percentile(0.98);
  if (high - low < 6) return false;
  const invert = percentile(0.5) < (low + high) / 2;
  for (let i = 0; i < data.length; i += 4) {
    const gray = (255 * (data[i] - low)) / (high - low);
    data[i] = data[i + 1] = data[i + 2] = invert ? 255 - gray : gray;
  }
  return true;
}
