import { parse } from 'csv-parse/sync';
import { describe, expect, it } from 'vitest';
import { maxBatchPhotos } from './photoDraft';
import {
  manifestDifferences,
  manifestKey,
  manifestTemplate,
  matchManifest,
  parseManifest,
} from './photoManifest';

const header = '文件名,验收要求';
const fullHeader = header + ',补拍建议';

describe('parseManifest', () => {
  it('reads both headers, BOM, CSV quoting, multiline fields and blank lines', () => {
    expect(parseManifest(header + '\n  A.JPG , 看全图 \n')).toEqual([
      { filename: 'A.JPG', requirement: '看全图', suggestion: '' },
    ]);
    expect(
      parseManifest(
        '\uFEFF' +
          fullHeader +
          '\r\n\r\n"铭牌,1.JPEG","核对""型号""\r\n看日期","补光,对焦"\r\n  \r\nB.png,看正面,\r\n',
      ),
    ).toEqual([
      {
        filename: '铭牌,1.JPEG',
        requirement: '核对"型号"\r\n看日期',
        suggestion: '补光,对焦',
      },
      { filename: 'B.png', requirement: '看正面', suggestion: '' },
    ]);
  });

  it.each([
    ['', '为空'],
    [header + '\r\n  \n', '为空'],
    ['验收要求,文件名\n看图,A.jpg', '表头'],
    [header + ' \nA.jpg,看图', '表头'],
    [fullHeader + ',其他\nA.jpg,看图,,', '表头'],
    [header + '\nA.jpg,看图,', '列数'],
    [fullHeader + '\nA.jpg,看图', '列数'],
    [header + '\n""\nA.jpg,看图', '列数'],
    [header + '\n" "\nA.jpg,看图', '列数'],
    [header + '\n,', '必填'],
    [header + '\n,看图', '必填'],
    [header + '\nA.jpg,  ', '必填'],
    [header + '\nA.jpg,\uFFFD', 'UTF-8'],
    [header + '\nA.jpg,\u0000', 'UTF-8'],
    [header + '\nA.jpg,\uD800', 'UTF-8'],
    [header + '\nA\t.jpg,看图', '控制字符'],
    [header + '\n"A\nB.jpg",看图', '控制字符'],
    [fullHeader + '\nA.jpg,看图,注\u007F意', '控制字符'],
    [header + '\nA.jpg,看\u0001图', '控制字符'],
    [header + '\n../A.jpg,看图', '路径'],
    [header + '\nC:\\目录\\A.jpg,看图', '路径'],
    [header + '\n目录／A.jpg,看图', '路径'],
    [header + '\nA,看图', '扩展名'],
    [header + '\n.jpg,看图', '扩展名'],
    [header + '\nA.jpg.exe,看图', '扩展名'],
    [header + '\nA.heic,看图', '扩展名'],
    [header + '\n A.webp ,看图\nＡ.WEBP,看铭牌', '重复'],
    [header + '\n' + 'A'.repeat(252) + '.png,看图', '255'],
    [header + '\nA.jpg,' + '看'.repeat(241), '240'],
    [fullHeader + '\nA.jpg,看图,' + '拍'.repeat(241), '240'],
  ])('rejects invalid input #%#', (csv, reason) => {
    expect(() => parseManifest(csv)).toThrow(reason);
  });

  it('reports physical line numbers without leaking input from private rows or syntax errors', () => {
    const prefix = header + '\n\nA.jpg,"看图\n检查"\n';
    expect(() => parseManifest(prefix + '私密.jpg,')).toThrow(
      /^第 5 行[^私]*$/,
    );
    expect(() =>
      parseManifest(prefix.replaceAll('\n', '\r\n') + '私密.jpg,'),
    ).toThrow(/^第 5 行[^私]*$/);
    expect(() => parseManifest(prefix + '私密.jpg,"未完成')).toThrow(
      /^无法读取 CSV[^私]*$/,
    );
  });

  it('accepts the maximum cell and batch sizes and rejects an additional photo', () => {
    const limit = '验'.repeat(240);
    const rows = Array.from({ length: maxBatchPhotos }, (_, i) =>
      [String(i).padStart(251, 'A') + '.jpg', limit, limit].join(','),
    );
    const csv = [fullHeader, ...rows].join('\n');
    expect(parseManifest(csv)).toHaveLength(maxBatchPhotos);
    expect(() => parseManifest(csv + '\nB.png,看图,')).toThrow(
      String(maxBatchPhotos),
    );
  });
});

describe('matchManifest', () => {
  const entries = parseManifest(
    header + '\nＡ01.jpg,看正面\nB.webp,看型号\nC.png,检查背面',
  );

  it('matches only normalized exact filenames and preserves queue order', () => {
    expect(manifestKey('　Ａ01.JPG ')).toBe('a01.jpg');
    expect(
      matchManifest(entries, ['b.WEBP', ' Ｃ.png ', 'a01.jpg']),
    ).toMatchObject({
      matched: [entries[1], entries[2], entries[0]],
      missing: [],
      ambiguous: [],
      extra: [],
      aligned: true,
    });
  });

  it('never assigns ambiguous photos and preserves duplicate extras', () => {
    const result = matchManifest(entries, [
      'a01.jpg',
      'c.png',
      'A01.JPG',
      'B.jpg',
      'B.jpg',
    ]);
    expect(result).toMatchObject({
      matched: [undefined, entries[2], undefined, undefined, undefined],
      missing: [entries[1]],
      ambiguous: ['Ａ01.jpg'],
      extra: ['B.jpg', 'B.jpg'],
      aligned: false,
    });
    expect(matchManifest(entries, []).missing).toEqual(entries);
    expect(matchManifest([entries[0]], ['A01.jpg', 'a01.jpg']).aligned).toBe(
      false,
    );
  });
});

describe('manifest CSV exports', () => {
  it('provides a sample when no files are selected', () => {
    const csv = manifestTemplate([]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(parseManifest(csv)).toEqual([
      {
        filename: 'A01.jpg',
        requirement: '核对铭牌上的完整型号',
        suggestion: '正对铭牌补光，拍清型号整行',
      },
    ]);
  });

  it('writes blank cells and restores formula-protected filenames after filling in requirements', () => {
    const names = [
      '=3+4.jpg',
      '＠铭牌.png',
      '+A.webp',
      '-A.jpg',
      'a,"b".jpg',
      "'=2.jpg",
    ];
    const csv = manifestTemplate(names);
    const [columns, ...rows] = parse(csv, { bom: true });
    expect(columns).toEqual(fullHeader.split(','));
    expect(rows.map(([name]) => name)).toEqual([
      "'=3+4.jpg",
      "'＠铭牌.png",
      "'+A.webp",
      "'-A.jpg",
      'a,"b".jpg',
      "''=2.jpg",
    ]);
    expect(rows.every((row) => row[1] === '' && row[2] === '')).toBe(true);
    const entries = parseManifest(csv.replaceAll(',"",""', ',"检查",""'));
    expect(matchManifest(entries, names).aligned).toBe(true);
  });

  it('writes only differences, retaining expected requirements and escaping spreadsheet formulas', () => {
    const entries = parseManifest(
      header + '\n=1.jpg,＋1\nB.png,"检查,背面"\nC.jpg,看图',
    );
    const result = matchManifest(entries, [
      'b.png',
      'B.png',
      'C.jpg',
      '@多余.jpg',
    ]);
    const csv = manifestDifferences(result);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(parse(csv, { bom: true })).toEqual([
      ['文件名', '收图状态', '验收要求'],
      ["'=1.jpg", '缺件', "'＋1"],
      ['B.png', '同名多份', '检查,背面'],
      ["'@多余.jpg", '清单外', ''],
    ]);
  });
});
