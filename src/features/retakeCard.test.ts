import { afterEach, expect, it, vi } from 'vitest';
import { renderRetakeCard } from './retakeCard';
import type { RetakeCard } from './retakeCard';
import { describePhotoRegion } from './photoRegion';

const region = { x: 0.25, y: 0.1, width: 0.5, height: 0.3 };
const card: RetakeCard = {
  number: 6,
  filename: '设备铭牌_A06.jpeg',
  note: '靠近拍摄，补光后拍清型号。',
  progress: '部分清单 · 已复核 4/8 · 4 张待复核',
  index: 2,
  total: 3,
  region,
};
const thumbnail = 'data:image/webp;base64,AAAA';

function canvasHarness() {
  const image = {
    naturalWidth: 100,
    naturalHeight: 200,
    decode: vi.fn(async () => {}),
  };
  vi.stubGlobal(
    'Image',
    class {
      constructor() {
        return image;
      }
    },
  );
  const lines: string[] = [];
  const context = {
    font: '',
    textAlign: '',
    measureText(text: string) {
      const size = Number(this.font.match(/(\d+)px/)?.[1]);
      return { width: Array.from(text).length * size };
    },
    fillText(text: string, x: number, y: number) {
      const { width } = this.measureText(text);
      const left = this.textAlign === 'right' ? x - width : x;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + width).toBeLessThanOrEqual(canvas.width);
      expect(y).toBeLessThan(canvas.height);
      lines.push(text);
    },
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    strokeRect: vi.fn(),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toDataURL: vi.fn(() => 'data:image/png;base64,iVBORw0KGgo='),
    toBlob: vi.fn((done: BlobCallback, type: string) =>
      done(new Blob([], { type })),
    ),
  };
  vi.stubGlobal('document', { createElement: () => canvas });
  return { image, lines, context, canvas };
}

afterEach(() => vi.unstubAllGlobals());

it('keeps the original queue number, partial status, task and coordinates without loading a photo', async () => {
  const { image, lines, context } = canvasHarness();
  const blob = await renderRetakeCard(card);
  expect(blob.type).toBe('image/png');
  expect(image.decode).not.toHaveBeenCalled();
  expect(context.drawImage).not.toHaveBeenCalled();
  expect(context.strokeRect).not.toHaveBeenCalled();
  for (const value of [
    card.filename,
    card.note,
    card.progress,
    '队列第 6 张',
    '2 / 3',
    describePhotoRegion(region),
  ]) {
    expect(lines.join('')).toContain(value);
  }
});

it('keeps the thumbnail aspect ratio and maps the region to the displayed image', async () => {
  const { context, image } = canvasHarness();
  await renderRetakeCard({ ...card, thumbnail });
  const [source, x, y, w, h] = context.drawImage.mock.calls[0];
  expect(source).toBe(image);
  expect(w / h).toBe(image.naturalWidth / image.naturalHeight);
  expect(context.strokeRect).toHaveBeenCalledWith(
    x + region.x * w,
    y + region.y * h,
    w * region.width,
    h * region.height,
  );
});

it('wraps long text, source links and license details without omitting characters', async () => {
  const { lines } = canvasHarness();
  const source = {
    name: '铭牌.webp',
    file: 'equipment-01.webp',
    title: 'Motor nameplate',
    credit: 'Olgailga2',
    changes: '缩放并转码为 WebP',
    license: 'CC0 1.0',
    sourceUrl: 'https://example.org/' + 'X'.repeat(120),
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  };
  const filename = 'A'.repeat(90) + '.webp';
  const note = '靠近拍摄'.repeat(30) + 'B'.repeat(120);
  await renderRetakeCard({
    ...card,
    filename,
    note,
    thumbnail,
    source,
    sample: '设备铭牌与仪表',
  });
  for (const value of [
    filename,
    note,
    '试用样例',
    '设备铭牌与仪表',
    source.credit,
    source.changes,
    source.license,
    source.sourceUrl,
    source.licenseUrl,
  ]) {
    expect(lines.join('')).toContain(value);
  }
});

it('compacts excessive line breaks and marks a missing instruction', async () => {
  const { lines } = canvasHarness();
  await renderRetakeCard({ ...card, note: '光\n'.repeat(120) });
  expect(lines.join('').match(/光/g)).toHaveLength(120);
  await renderRetakeCard({ ...card, note: '  ', region: undefined });
  expect(lines.join('')).toContain('未填写');
});

it('rejects remote thumbnails without requesting them', async () => {
  const { image } = canvasHarness();
  await expect(
    renderRetakeCard({ ...card, thumbnail: 'https://example.org/a.jpg' }),
  ).rejects.toThrow('本地缩略图');
  expect(image.decode).not.toHaveBeenCalled();
});

it('reports a failed PNG encode and releases the canvas', async () => {
  const { canvas } = canvasHarness();
  canvas.toBlob.mockImplementation((done) => done(null));
  await expect(renderRetakeCard(card)).rejects.toThrow('无法保存');
  expect(canvas.width).toBe(0);
  expect(canvas.height).toBe(0);
});
