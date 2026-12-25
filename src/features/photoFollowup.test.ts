// @vitest-environment jsdom
import { parse } from 'csv-parse/sync';
import { describe, expect, it, vi } from 'vitest';
import {
  assertNewPhoto,
  createFollowupCsv,
  isResolved,
  type Followup,
  type FollowupTask,
} from './photoFollowup';

const rejected: Followup = {
  file: new File(['first'], 'first.jpg'),
  type: 'image/jpeg',
  quality: { meanLuma: 122.56, darkPercent: 0, blurScore: null },
  decision: 'rejected',
  note: '补光,拍清"型号"\n避开反光',
  reviewedAt: Date.UTC(2026, 0, 1),
};
const accepted: Followup = {
  ...rejected,
  file: new File(['second'], 'second.png'),
  type: 'image/png',
  quality: { meanLuma: 148, darkPercent: 0.23, blurScore: 123.45 },
  decision: 'accepted',
  note: '可读',
  reviewedAt: Date.UTC(2026, 0, 2),
};
const task: FollowupTask = {
  number: 3,
  filename: '原件.jpg',
  identifier: '东区',
  requirement: '型号可读',
  note: '拍清整行',
  history: [rejected, accepted],
};
const pending: FollowupTask = {
  number: 8,
  filename: '表盘.png',
  note: '对准表盘',
  history: [],
};

describe('isResolved', () => {
  it('uses only the final decision', () => {
    expect(isResolved()).toBe(false);
    expect(isResolved([])).toBe(false);
    expect(isResolved([accepted, rejected])).toBe(false);
    expect(isResolved([rejected, accepted])).toBe(true);
  });
});

describe('createFollowupCsv', () => {
  it('keeps every round in task order and includes tasks awaiting a first photo', () => {
    const csv = createFollowupCsv([task, pending], '已复核 8/8', 'all');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const rows = parse(csv, { columns: true, bom: true });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      队列序号: '3',
      原文件名: task.filename,
      交接标识: task.identifier,
      验收要求: task.requirement,
      补拍备注: task.note,
      轮次: '1',
      补拍文件名: 'first.jpg',
      本轮结论: '需重拍',
      验收意见: rejected.note,
      验收时间: '2026-01-01T00:00:00.000Z',
      补拍平均亮度: '122.6',
      '补拍暗像素占比 (%)': '0.0',
      补拍清晰度指标: '无法测量',
      本批复核进度: '已复核 8/8',
    });
    expect(rows[1]).toMatchObject({
      队列序号: '3',
      轮次: '2',
      本轮结论: '已通过',
      补拍文件名: 'second.png',
      验收意见: '可读',
      补拍清晰度指标: '123.5',
    });
    expect(rows[2]).toMatchObject({
      队列序号: '8',
      轮次: '0',
      本轮结论: '待交回',
      交接标识: '',
      验收要求: '',
      补拍文件名: '',
      验收意见: '',
      验收时间: '',
      补拍清晰度指标: '',
    });
  });

  it('exports the latest unresolved round with its original number', () => {
    const csv = createFollowupCsv(
      [task, pending, { ...task, number: 11, history: [accepted, rejected] }],
      '部分',
      'open',
    );
    expect(parse(csv, { columns: true, bom: true })).toMatchObject([
      { 队列序号: '8', 本轮结论: '待交回', 轮次: '0' },
      {
        队列序号: '11',
        本轮结论: '需重拍',
        轮次: '2',
        验收意见: rejected.note,
      },
    ]);
    expect(
      parse(createFollowupCsv([task], '', 'open'), {
        columns: true,
        bom: true,
      }),
    ).toEqual([]);
  });

  it('protects both original and follow-up fields against spreadsheet formulas', () => {
    const csv = createFollowupCsv(
      [
        {
          ...task,
          filename: '=1.jpg',
          identifier: '@区域',
          requirement: '＋提醒',
          note: '-补光',
          history: [
            { ...rejected, file: new File([], '+A.jpg'), note: '  =1' },
          ],
        },
      ],
      '全部',
      'all',
    );
    expect(parse(csv, { columns: true, bom: true })[0]).toMatchObject({
      原文件名: "'=1.jpg",
      交接标识: "'@区域",
      验收要求: "'＋提醒",
      补拍备注: "'-补光",
      补拍文件名: "'+A.jpg",
      验收意见: "'  =1",
    });
  });
});

describe('assertNewPhoto', () => {
  it('rejects a renamed original or any identical earlier submission', async () => {
    const original = new File(['origin'], 'a.jpg');
    const previous = [original, rejected.file, accepted.file];
    for (const contents of ['origin', 'first', 'second']) {
      const copy = new File([contents], 'other.png', { type: 'image/png' });
      await expect(
        assertNewPhoto(copy, previous, new AbortController().signal),
      ).rejects.toThrow('内容相同');
    }
  });

  it('checks later chunks before accepting a same-name, same-size replacement', async () => {
    const common = new Uint8Array(600_000);
    const original = new File([common, 'a'], 'photo.jpg');
    const changed = new File([common, 'b'], 'photo.jpg');
    const slice = vi.spyOn(original, 'slice');
    await expect(
      assertNewPhoto(changed, [original], new AbortController().signal),
    ).resolves.toBeUndefined();
    expect(slice.mock.calls.length).toBeGreaterThan(1);
  });

  it('skips files of different sizes and stops at a duplicate', async () => {
    const skipped = vi.spyOn(rejected.file, 'slice');
    const later = new File(['123456'], 'later.jpg');
    const unused = vi.spyOn(later, 'slice');
    await expect(
      assertNewPhoto(
        accepted.file,
        [rejected.file, accepted.file, later],
        new AbortController().signal,
      ),
    ).rejects.toThrow('内容相同');
    expect(skipped).not.toHaveBeenCalled();
    expect(unused).not.toHaveBeenCalled();
  });

  it('honors cancellation before and during a read', async () => {
    const controller = new AbortController();
    const check = assertNewPhoto(
      accepted.file,
      [accepted.file],
      controller.signal,
    );
    controller.abort();
    await expect(check).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      assertNewPhoto(accepted.file, [], controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
