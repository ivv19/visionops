import { describe, expect, it } from 'vitest';
import { getPhotoIssues, measurePhotoQuality } from './photoQuality';
import { createReviewCsv } from './photoRetakes';
import { photoRegionPixels } from './photoRegion';

describe('browser photo metrics', () => {
  it('ignores transparent pixels for both exposure and edge statistics', () => {
    const pixels = new Uint8ClampedArray(5 * 5 * 4);
    const center = (2 * 5 + 2) * 4;
    pixels.set([160, 160, 160, 255], center);
    const result = measurePhotoQuality(pixels, 5, 5);
    expect(result).toEqual({ meanLuma: 160, darkPercent: 0, blurScore: null });
    expect(getPhotoIssues(result)).toEqual(['insufficient']);
  });

  it.each([
    [256, 1],
    [1, 256],
    [3, 3],
  ])(
    'retains exposure without a measurable variance in %i × %i samples',
    (width, height) => {
      const pixels = new Uint8ClampedArray(width * height * 4);
      for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
      const quality = measurePhotoQuality(pixels, width, height);
      const issues = getPhotoIssues(quality);
      expect(quality).toEqual({
        meanLuma: 0,
        darkPercent: 100,
        blurScore: null,
      });
      expect(issues).toEqual(['dark', 'insufficient']);
      const csv = createReviewCsv(
        [
          {
            filename: 'thin.png',
            number: 1,
            decision: 'retake',
            quality,
            issues,
            note: '',
          },
        ],
        '已复核 1/1',
      );
      expect(csv).toContain('偏暗、清晰度样本不足');
      expect(csv).toContain('"无法测量"');
      expect(csv).not.toContain('疑似模糊');
    },
  );

  it('distinguishes a measured zero from missing data', () => {
    const quality = measurePhotoQuality(
      new Uint8ClampedArray(4 * 3 * 4).fill(255),
      4,
      3,
    );
    expect(quality.blurScore).toBe(0);
    expect(getPhotoIssues(quality)).toEqual(['blur']);
  });

  it('applies the documented thresholds at their boundaries', () => {
    expect(
      getPhotoIssues({ meanLuma: 30, darkPercent: 60, blurScore: 85 }),
    ).toEqual(['dark']);
    expect(
      getPhotoIssues({ meanLuma: 30, darkPercent: 59.99, blurScore: 84.99 }),
    ).toEqual(['blur']);
  });

  it('maps normalized bounds to one original image crop and rejects subpixel slices', () => {
    expect(
      photoRegionPixels(
        { x: 0.12, y: 0.47, width: 0.4, height: 0.2 },
        960,
        516,
      ),
    ).toEqual({ left: 115, top: 243, width: 384, height: 103 });
    expect(() =>
      photoRegionPixels({ x: 0, y: 0, width: 0.02, height: 0.2 }, 80, 300),
    ).toThrow('8 × 8');
    expect(() =>
      photoRegionPixels({ x: 0.99, y: 0, width: 0.02, height: 0.2 }, 960, 516),
    ).toThrow('超出照片');
  });
});

describe('retake report', () => {
  it('exports UTF-8 quoted fields and neutralizes spreadsheet formulas', () => {
    const report = createReviewCsv(
      [
        {
          decision: 'retake',
          number: 1,
          filename: '=夜景,"铭牌".png',
          issues: ['dark'],
          note: '补灯\r\n靠近一点',
          quality: { meanLuma: 22.2, darkPercent: 80, blurScore: 102 },
        },
      ],
      '已复核 1/1',
    );

    expect(report.startsWith('\uFEFF"队列序号"')).toBe(true);
    expect(report).toContain('"\'=夜景,""铭牌"".png"');
    expect(report).toContain('"补灯\r\n靠近一点"');
    expect(report).toContain('"需要补拍","偏暗"');
    expect(report).toContain('"整张原图"');
  });

  it('preserves the measured region in the retake report', () => {
    const report = createReviewCsv(
      [
        {
          decision: 'retake',
          number: 1,
          filename: '铭牌.png',
          issues: ['dark'],
          note: '',
          quality: { meanLuma: 22, darkPercent: 80, blurScore: 120 },
          region: { x: 0.12, y: 0.47, width: 0.4, height: 0.2 },
        },
      ],
      '已复核 1/1',
    );
    expect(report).toContain('"测量范围"');
    expect(report).toContain('"左 12%、上 47%、宽 40%、高 20%"');
  });
});
