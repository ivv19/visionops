import { describe, expect, it } from 'vitest';
import { parse } from 'csv-parse/sync';
import { codes, compare, resultsCsv, schedule } from './scoring';
import { readDecisions } from './importLists';
import { createReviewCsv } from '../features/photoRetakes';

describe('pilot scoring and export', () => {
  it('counterbalances tool and batch order across four participants', () => {
    expect(
      [1, 2, 3, 4, 5].map((i) =>
        schedule(i).map(({ batch, tool }) => batch + tool[0]),
      ),
    ).toEqual([
      ['A平', 'BV'],
      ['AV', 'B平'],
      ['B平', 'AV'],
      ['BV', 'A平'],
      ['A平', 'BV'],
    ]);
  });
  it('counts misses and false retakes by code, scores only correct nonblank retake notes', () => {
    const decisions = readDecisions(
      '文件编号,补拍要求\nA01,\nA07,错退\nA04,拍清表盘',
      'A',
      '平时的看图工具',
    );
    const expected = Object.fromEntries(
      codes('A').map((c) => [c, ['A01', 'A02', 'A04'].includes(c)]),
    );
    expect(compare('A', expected, decisions, { A01: true, A07: true })).toEqual(
      {
        pending: 1,
        counts: { misses: 1, falseRetakes: 1, correct: 2, actionable: 0 },
      },
    );
    expect(compare('A', expected, decisions, { A04: true })).toEqual({
      pending: 0,
      counts: { misses: 1, falseRetakes: 1, correct: 2, actionable: 1 },
    });
  });
  it('reads the real workbench export in reverse order and excludes original details from anonymous records', () => {
    const csv = createReviewCsv(
      codes('B')
        .reverse()
        .map((code, i) => ({
          decision: i === 7 ? 'retake' : 'usable',
          filename: code + '.webp',
          number: i + 1,
          issues: [],
          quality: { meanLuma: 30, darkPercent: 80, blurScore: 10 },
          note: '私有\r\n原始备注',
        })),
      '已复核 8/8',
    );
    const decisions = readDecisions(csv, 'B', 'VisionOps');
    const reference = Object.fromEntries(
      codes('B').map((c) => [c, c === 'B01']),
    );
    const { counts } = compare('B', reference, decisions, { B01: true });
    expect(counts).toEqual({
      misses: 0,
      falseRetakes: 0,
      correct: 1,
      actionable: 1,
    });
    const report = resultsCsv(
      1,
      [
        { seconds: 112, judged: null, failed: 1, incident: '读取故障' },
        { seconds: 103, judged: 8, failed: 0, incident: '私有', counts },
      ],
      '私有',
      '会继续使用',
    );
    expect(report).not.toMatch(/备注原文|私有|webp|B01|原始/);
    const rows = parse(report, { bom: true });
    expect(rows[1]).toEqual([
      'P01',
      '1',
      'A',
      '平时的看图工具',
      '',
      '否',
      '112',
      '',
      '',
      '',
      '',
      '1',
      '读取故障',
      '',
    ]);
    expect(rows[2]).toEqual([
      'P01',
      '2',
      'B',
      'VisionOps',
      '8',
      '是',
      '103',
      '0',
      '0',
      '1',
      '1',
      '0',
      '',
      '使用意愿 会继续使用',
    ]);
  });
  it('omits the actionable count when no correct retake exists', () => {
    const csv = resultsCsv(2, [
      {
        seconds: 21,
        judged: 8,
        failed: 0,
        incident: '',
        counts: { misses: 2, correct: 0, falseRetakes: 0, actionable: 0 },
      },
    ]);
    expect(parse(csv)[1][10]).toBe('');
  });
  it('does not accept inconsistent photo counts', () => {
    expect(() =>
      resultsCsv(1, [
        { seconds: 11, judged: 8, failed: 1, incident: '设备故障' },
      ]),
    ).toThrow();
  });
});
