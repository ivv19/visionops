import { it, expect } from 'vitest';
import { parse } from 'csv-parse/sync';
import { prepareLinePixels, readingsCsv } from './photoReadings';

it('keeps a uniform crop for manual transcription only', () => {
  const a = new Uint8ClampedArray(80).fill(55);
  expect(prepareLinePixels(a)).toBe(false);
});
it.each([
  [0, 30],
  [100, 30],
])('maps the dominant %i background to white', (bg, ink) => {
  const pixels = new Uint8ClampedArray([
    bg,
    bg,
    bg,
    255,
    bg,
    bg,
    bg,
    255,
    ink,
    ink,
    ink,
    255,
  ]);
  expect(prepareLinePixels(pixels)).toBe(true);
  expect(Array.from(pixels)).toEqual([
    255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255,
  ]);
});
it('exports only confirmed fields with distinct machine text, location and provenance', () => {
  const region = { x: 0.1, y: 0.25, width: 0.35, height: 0.14 };
  const csv = readingsCsv(
    [
      {
        number: 2,
        filename: '=name.jpg',
        identifier: '东区',
        readings: [
          { field: '型号', value: '+07', text: '=07', confidence: 70, region },
          { field: '频率', value: '50 Hz', text: '', region },
        ],
      },
    ],
    '设备',
  );
  const rows = parse(csv, { columns: true, bom: true });
  expect(rows).toMatchObject([
    {
      文件名: "'=name.jpg",
      字段名称: '型号',
      确认读数: "'+07",
      识别候选: "'=07",
      引擎置信分: '70',
      来源: '样例 · 设备',
      原图位置: '左 10%、上 25%、宽 35%、高 14%',
    },
    { 字段名称: '频率', 确认读数: '50 Hz', 引擎置信分: '' },
  ]);
});
