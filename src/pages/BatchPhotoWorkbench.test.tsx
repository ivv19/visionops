// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { parse } from 'csv-parse/sync';
import { afterEach, expect, it, vi } from 'vitest';
import { renderRetakeCard } from '../features/retakeCard';
import { trialTasks } from '../features/trialTasks';
import { BatchPhotoWorkbench } from './BatchPhotoWorkbench';

vi.mock('../features/retakeCard', () => ({
  renderRetakeCard: vi.fn(
    async () => new Blob(['card'], { type: 'image/png' }),
  ),
}));

vi.mock('../features/photoProcessing', () => ({
  inspectPhoto: async (file: File) => {
    if (file.name === 'broken.png') throw new Error('照片已损坏');
    return {
      width: 640,
      height: 480,
      type: 'image/png',
      quality: {
        meanLuma: 45,
        darkPercent: file.name === 'dark.png' ? 80 : 30,
        blurScore: 120,
      },
      thumbnail: 'data:image/png;base64,iVBORw0KGgo=',
    };
  },
  enhancePhoto: async (file: File) => ({ blob: file }),
}));

vi.mock('../features/photoObjectUrl', () => ({
  photoFilename: (file: File) => file.name,
  usePhotoUrl: () => undefined,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function importBatch(...names: string[]) {
  const { container } = render(<BatchPhotoWorkbench />);
  const input = container.querySelector('input[type="file"]');
  if (!input) throw new Error('File picker missing');
  const add = (...files: string[]) =>
    fireEvent.change(input, {
      target: { files: files.map((name) => new File([name], name)) },
    });
  // Flush the mocked decode chain before querying the rendered queue.
  await act(async () => {
    add(...names);
  });
  return add;
}

function clickButton(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it('keeps bundled requirements and suggestions out of user files with matching names', async () => {
  await importBatch('masonry-04.jpg', '门侧墙面裂缝.jpg');
  for (let i = 0; i < 2; i++) {
    if (i) clickButton('下一张待复核');
    clickButton('标记补拍');
    expect(screen.queryByText('验收要求')).toBeNull();
    expect(screen.queryByText('填入补拍建议')).toBeNull();
    expect(screen.queryByText('照片来源与许可')).toBeNull();
  }
});

function ensureDialogSupport() {
  if (!HTMLDialogElement.prototype.showModal) {
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.open = true;
      },
      close(this: HTMLDialogElement) {
        this.open = false;
      },
    });
  }
}

async function previewManifest(...rows: string[]) {
  ensureDialogSupport();
  clickButton('验收清单');
  const dialog = screen.getByRole('dialog', { name: '验收清单' });
  const input = dialog.querySelector('input[type="file"]');
  if (!input) throw new Error('Manifest picker missing');
  const csv = ['文件名,验收要求,补拍建议', ...rows].join('\r\n');
  const file = new File([csv], '验收清单.csv', { type: 'text/csv' });
  // jsdom 26 lacks File.text().
  if (!file.text) Object.assign(file, { text: async () => csv });
  fireEvent.change(input, { target: { files: [file] } });
  await within(dialog).findByRole('button', { name: '应用清单' });
  return dialog;
}

function openCards() {
  ensureDialogSupport();
  clickButton('图文补拍单');
  return screen.getByRole('dialog', { name: '图文补拍单' });
}

function openFollowup() {
  ensureDialogSupport();
  clickButton('补拍验收');
  return screen.getByRole('dialog', { name: /补拍验收/ });
}

async function uploadFollowup(name: string) {
  const dialog = openFollowup();
  const input = dialog.querySelector('input[type="file"]');
  if (!input) throw new Error('Follow-up picker missing');
  const file = new File([name], name, { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  return within(dialog).findByRole('textbox', { name: '验收意见' });
}

async function downloadCard(dialog: HTMLElement, index = 0) {
  const renderCard = vi.mocked(renderRetakeCard);
  const article = within(dialog).getAllByRole('article')[index];
  const link = await within(article).findByRole('link', { name: '下载图片' });
  const entry = [...renderCard.mock.calls]
    .reverse()
    .find(([card]) => card.index === index + 1)?.[0];
  if (!entry) throw new Error('Card missing');
  expect(link.getAttribute('download')).toContain(
    String(entry.number).padStart(2, '0') + '.png',
  );
  return entry;
}

function captureDownloads() {
  const blobs = new Map<string, Blob>();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL(blob: Blob) {
        const url = `blob:download/${blobs.size}`;
        blobs.set(url, blob);
        return url;
      }
      static revokeObjectURL() {}
    },
  );
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});
  return async (button: string, filename: string) => {
    click.mockClear();
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    clickButton(button);
    vi.useRealTimers();
    expect(click).toHaveBeenCalledTimes(1);
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe(filename);
    const blob = blobs.get(anchor.href);
    if (!blob) throw new Error('Missing download');
    const csv = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    return { csv, rows: parse(csv, { bom: true, columns: true }) };
  };
}

it('requires a rejection reason and undoes only the latest follow-up after confirmation', async () => {
  await importBatch('lamp.png');
  const download = captureDownloads();
  clickButton('标记补拍');
  const opinion = await uploadFollowup('first.png');
  clickButton('退回重拍');
  expect(screen.getByRole('alert').textContent).toContain('请写明还要补拍什么');
  expect(document.activeElement).toBe(opinion);
  fireEvent.change(opinion, { target: { value: '拍清灯号' } });
  clickButton('退回重拍');
  const cards = openCards();
  expect((await downloadCard(cards)).note).toContain('退回意见 · 拍清灯号');
  expect(within(cards).queryByText('修改备注')).toBeNull();
  clickButton('关闭补拍单');
  await uploadFollowup('second.png');
  clickButton('验收通过');
  expect(screen.queryByRole('button', { name: '图文补拍单' })).toBeNull();

  const dialog = within(openFollowup());
  clickButton('第 1 轮 · 需重拍');
  expect(dialog.queryByRole('button', { name: '撤销最近一次验收' })).toBeNull();
  clickButton('第 2 轮 · 已通过');
  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  clickButton('撤销最近一次验收');
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(dialog.getByText('second.png')).toBeTruthy();
  clickButton('撤销最近一次验收');
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('dialog')).toBeNull();
  const expected = [
    {
      原文件名: 'lamp.png',
      轮次: '1',
      补拍文件名: 'first.png',
      本轮结论: '需重拍',
      验收意见: '拍清灯号',
    },
  ];
  for (const title of ['补拍验收记录', '待补拍清单']) {
    const report = await download('导出' + title, `VisionOps-${title}.csv`);
    expect(report.rows).toMatchObject(expected);
  }
});

it('protects accepted follow-ups when changing the original decision', async () => {
  await importBatch('door.png');
  const download = captureDownloads();
  clickButton('标记补拍');
  await uploadFollowup('wide.png');
  clickButton('验收通过');
  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  clickButton('确认可用');
  expect(confirm).toHaveBeenCalledTimes(1);
  const kept = await download('导出补拍验收记录', 'VisionOps-补拍验收记录.csv');
  expect(kept.rows).toMatchObject([
    { 原文件名: 'door.png', 补拍文件名: 'wide.png', 本轮结论: '已通过' },
  ]);
  clickButton('确认可用');
  expect(confirm).toHaveBeenCalledTimes(2);
  const review = await download('导出复核记录', 'VisionOps-复核记录.csv');
  expect(review.rows).toMatchObject([
    { 文件名: 'door.png', 复核结论: '已确认可用' },
  ]);
  clickButton('标记补拍');
  const reset = within(openFollowup());
  expect(reset.queryByRole('group', { name: '验收历史' })).toBeNull();
  expect(reset.getByRole('button', { name: '选择补拍照片' })).toBeTruthy();
});

it('keeps follow-up history until a change to its requirement is confirmed', async () => {
  await importBatch('lamp.png');
  await previewManifest('lamp.png,灯号可读,对焦灯号');
  clickButton('应用清单');
  clickButton('标记补拍');
  await uploadFollowup('clear.png');
  clickButton('验收通过');

  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  await previewManifest('lamp.png,核对灯色,拍清颜色');
  clickButton('应用清单');
  expect(confirm).toHaveBeenCalledTimes(1);
  clickButton('关闭验收清单');
  const kept = within(openFollowup());
  expect(kept.getByText('灯号可读')).toBeTruthy();
  expect(kept.getByText('clear.png')).toBeTruthy();
  clickButton('关闭补拍验收');
  await previewManifest('lamp.png,核对灯色,拍清颜色');
  clickButton('应用清单');
  expect(confirm).toHaveBeenCalledTimes(2);
  clickButton('标记补拍');
  const reset = within(openFollowup());
  expect(reset.getByText('核对灯色')).toBeTruthy();
  expect(reset.queryByRole('group', { name: '验收历史' })).toBeNull();
});

it('applies a manifest before photos arrive and reopens a missing item on removal', async () => {
  const add = await importBatch();
  const download = captureDownloads();
  await previewManifest(
    'door.png,拍全入口,退后取景',
    'lamp.png,灯号可读,对焦灯号',
  );
  clickButton('应用清单');
  const status = within(screen.getByRole('region', { name: '收图核对' }));
  expect(status.getByText('缺件 2')).toBeTruthy();
  await act(async () => {
    add('door.png', 'lamp.png');
  });
  expect(status.getByText('文件名已对齐')).toBeTruthy();
  clickButton('标记补拍');
  clickButton('填入补拍建议');
  clickButton('下一张待复核');
  clickButton('确认可用');
  expect(screen.getByRole('button', { name: '导出复核记录' })).toBeTruthy();

  vi.spyOn(window, 'confirm').mockReturnValue(true);
  clickButton('移除当前照片');
  expect(status.getByText('缺件 1')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '导出复核记录' })).toBeNull();
  const diff = await download('导出收图差异', 'VisionOps-收图差异.csv');
  expect(diff.rows).toEqual([
    { 文件名: 'lamp.png', 收图状态: '缺件', 验收要求: '灯号可读' },
  ]);
  const partial = await download(
    '导出部分补拍清单',
    'VisionOps-部分补拍清单.csv',
  );
  expect(partial.rows).toMatchObject([
    {
      文件名: 'door.png',
      补拍备注: '退后取景',
      本批复核进度: expect.stringContaining('缺件 1'),
    },
  ]);
});

it('leaves a reviewed task intact on cancellation and unbinds ambiguous names on approval', async () => {
  const add = await importBatch('lamp.png');
  await previewManifest('lamp.png,灯号可读,');
  clickButton('应用清单');
  clickButton('标记补拍');
  expect(screen.queryByText('填入补拍建议')).toBeNull();
  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  await act(async () => {
    add('LAMP.PNG');
  });
  expect(screen.getByText('已标记补拍')).toBeTruthy();
  expect(screen.getByText('导出复核记录')).toBeTruthy();
  await act(async () => {
    add('LAMP.PNG');
  });
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('验收要求')).toBeNull();
  expect(screen.queryByText('导出复核记录')).toBeNull();
  expect(screen.getByText(/同名多份，请只保留/)).toBeTruthy();
  clickButton('移除当前照片');
  expect(screen.getByText('文件名已对齐')).toBeTruthy();
  expect(screen.getByText('标记补拍')).toBeTruthy();
});

it('rejects a bad replacement without losing the active list or its decisions', async () => {
  await importBatch('lamp.png');
  await previewManifest('lamp.png,灯号可读,对焦灯号');
  clickButton('应用清单');
  clickButton('确认可用');
  const dialog = await previewManifest('lamp.png,核对灯色,');
  const invalid = new File(['bad'], 'bad.csv');
  if (!invalid.text) Object.assign(invalid, { text: async () => 'bad' });
  fireEvent.change(dialog.querySelector('input[type=file]')!, {
    target: { files: [invalid] },
  });
  await within(dialog).findByRole('alert');
  expect(within(dialog).queryByText('应用清单')).toBeNull();
  clickButton('关闭验收清单');
  expect(screen.getByText('导出复核记录')).toBeTruthy();
  expect(screen.getByText(/灯号可读/)).toBeTruthy();
});

it('keeps the old manifest on cancel and reopens only changed requirements without losing notes', async () => {
  await importBatch('door.png', 'lamp.png');
  const download = captureDownloads();
  await previewManifest(
    'door.png,拍全入口,退后取景',
    'lamp.png,灯号可读,对焦灯号',
  );
  clickButton('应用清单');
  clickButton('确认可用');
  clickButton('下一张待复核');
  clickButton('标记补拍');
  fireEvent.change(screen.getByRole('textbox', { name: /补拍备注/ }), {
    target: { value: '补拍右侧指示灯' },
  });

  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  const replacement = [
    'lamp.png,核对灯色,拍清颜色',
    'door.png,拍全入口,退后取景',
  ];
  const dialog = await previewManifest(...replacement);
  clickButton('应用清单');
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(dialog.hasAttribute('open')).toBe(true);
  clickButton('关闭验收清单');
  const before = await download('导出复核记录', 'VisionOps-复核记录.csv');
  expect(before.rows).toMatchObject([
    { 文件名: 'door.png', 复核结论: '已确认可用' },
    {
      文件名: 'lamp.png',
      验收要求: '灯号可读',
      复核结论: '需要补拍',
      补拍备注: '补拍右侧指示灯',
    },
  ]);

  await previewManifest(...replacement);
  clickButton('应用清单');
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: '导出复核记录' })).toBeNull();
  expect(
    screen.getByRole('button', { name: 'door.png 已确认可用' }),
  ).toBeTruthy();
  clickButton('lamp.png 待人工确认');
  clickButton('标记补拍');
  expect(screen.getByDisplayValue('补拍右侧指示灯')).toBeTruthy();
  const after = await download('导出复核记录', 'VisionOps-复核记录.csv');
  expect(after.rows).toMatchObject([
    { 文件名: 'door.png', 验收要求: '拍全入口', 复核结论: '已确认可用' },
    { 文件名: 'lamp.png', 验收要求: '核对灯色', 补拍备注: '补拍右侧指示灯' },
  ]);
});

it('isolates a user manifest from a same-name trial photo in both directions', async () => {
  const name = '仓库夜间入口.png';
  const add = await importBatch(name);
  await previewManifest(name + ',核对内部编号,拍清右下角编号');
  clickButton('应用清单');
  expect(screen.getByText('核对内部编号')).toBeTruthy();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.stubGlobal('fetch', async () => ({
    ok: true,
    blob: async () => new Blob(['trial'], { type: 'image/png' }),
  }));
  clickButton('试用样例');
  fireEvent.click(screen.getByRole('button', { name: /夜间仓储/ }));
  const task = trialTasks['warehouse-original.png'];
  await screen.findByText(task.requirement);
  expect(screen.queryByRole('region', { name: '收图核对' })).toBeNull();
  expect(screen.queryByText('核对内部编号')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: '标记补拍' }));
  clickButton('填入补拍建议');
  expect(screen.getByDisplayValue(task.suggestion)).toBeTruthy();

  await act(async () => {
    add(name);
  });
  expect(screen.queryByText('验收要求')).toBeNull();
  clickButton('标记补拍');
  expect(screen.queryByText('填入补拍建议')).toBeNull();
});

it('keeps the reviewed photo editable until advancing from the flagged filter', async () => {
  await importBatch('dark.png', 'clear.png');
  screen.getByRole('button', { name: 'clear.png 待人工确认' });
  fireEvent.click(screen.getByRole('button', { name: '有提示' }));
  fireEvent.click(screen.getByRole('button', { name: '标记补拍' }));

  const preview = screen.getByRole('region', { name: '照片预览' });
  expect(
    within(preview).getByRole('heading', { name: 'dark.png' }),
  ).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: /补拍备注/ }), {
    target: { value: '补拍铭牌' },
  });

  fireEvent.click(screen.getByRole('button', { name: '下一张待复核' }));
  expect(
    screen.getByRole('button', { name: '待复核' }).getAttribute('aria-pressed'),
  ).toBe('true');
  expect(
    within(screen.getByRole('region', { name: '照片预览' })).getByRole(
      'heading',
      { name: 'clear.png' },
    ),
  ).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '补拍' }));
  expect(
    (screen.getByRole('textbox', { name: /补拍备注/ }) as HTMLTextAreaElement)
      .value,
  ).toBe('补拍铭牌');
});

it('marks incomplete handovers in both the filename and CSV, even after reviewing every readable photo', async () => {
  await importBatch('dark.png', 'clear.png', 'broken.png');
  screen.getByRole('button', { name: 'broken.png 读取失败' });
  const download = captureDownloads();
  clickButton('标记补拍');
  expect(screen.getByText(/已复核 1 \/ 3 张/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: '导出复核记录' })).toBeNull();
  const { csv, rows } = await download(
    '导出部分补拍清单',
    'VisionOps-部分补拍清单.csv',
  );
  expect(csv).toContain('部分');
  expect(csv).toContain('1/3');
  expect(csv).toContain('读取失败');
  expect(rows).toMatchObject([{ 文件名: 'dark.png', 复核结论: '需要补拍' }]);

  clickButton('下一张待复核');
  clickButton('确认可用');
  expect(screen.getByText(/已复核 2 \/ 3 张/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: '导出复核记录' })).toBeNull();
  expect(screen.getByRole('button', { name: '导出部分补拍清单' })).toBeTruthy();
});

it('exports the full batch and retake subset separately, then withdraws the full report on undo', async () => {
  await importBatch('dark.png', 'clear.png');
  screen.getByRole('button', { name: 'clear.png 待人工确认' });
  const download = captureDownloads();
  clickButton('标记补拍');
  fireEvent.change(screen.getByRole('textbox', { name: /补拍备注/ }), {
    target: { value: '补光拍清型号' },
  });
  clickButton('下一张待复核');
  clickButton('确认可用');
  const retake = {
    文件名: 'dark.png',
    复核结论: '需要补拍',
    补拍备注: '补光拍清型号',
  };
  const subset = await download('导出补拍清单', 'VisionOps-补拍清单.csv');
  expect(subset.rows).toMatchObject([retake]);
  const report = await download('导出复核记录', 'VisionOps-复核记录.csv');
  expect(report.rows).toMatchObject([
    retake,
    { 文件名: 'clear.png', 复核结论: '已确认可用' },
  ]);

  clickButton('已确认可用');
  expect(screen.queryByRole('button', { name: '导出复核记录' })).toBeNull();
  expect(screen.getByRole('button', { name: '导出部分补拍清单' })).toBeTruthy();
});

it('exports an all-usable batch without leaking a superseded retake note', async () => {
  await importBatch('dark.png');
  screen.getByRole('button', { name: '标记补拍' });
  const download = captureDownloads();
  clickButton('标记补拍');
  fireEvent.change(screen.getByRole('textbox', { name: /补拍备注/ }), {
    target: { value: '此前误判的内部备注' },
  });
  clickButton('确认可用');
  const { csv, rows } = await download(
    '导出复核记录',
    'VisionOps-复核记录.csv',
  );
  expect(rows).toMatchObject([{ 文件名: 'dark.png', 复核结论: '已确认可用' }]);
  expect(csv).not.toContain('此前误判的内部备注');
});

it('invalidates a completed report as soon as a new photo joins the batch', async () => {
  const add = await importBatch('dark.png');
  screen.getByRole('button', { name: '标记补拍' });
  clickButton('标记补拍');
  expect(screen.getByRole('button', { name: '导出复核记录' })).toBeTruthy();

  add('clear.png');
  expect(screen.queryByRole('button', { name: '导出复核记录' })).toBeNull();
  await screen.findByRole('button', { name: 'clear.png 待人工确认' });
  expect(screen.queryByRole('button', { name: '导出复核记录' })).toBeNull();
  expect(screen.getByText(/已复核 1 \/ 2 张/)).toBeTruthy();
  clickButton('确认可用');
  expect(screen.getByRole('button', { name: '导出复核记录' })).toBeTruthy();
});

it('keeps partial cards in sync with the CSV and requires explicit thumbnail consent', async () => {
  await importBatch('clear.png', 'dark.png', 'later.png', 'broken.png');
  const download = captureDownloads();
  expect(screen.queryByRole('button', { name: '图文补拍单' })).toBeNull();
  clickButton('确认可用');
  clickButton('下一张待复核');
  clickButton('标记补拍');
  fireEvent.change(screen.getByRole('textbox', { name: /补拍备注/ }), {
    target: { value: '补光拍清电机型号' },
  });
  const { rows } = await download(
    '导出部分补拍清单',
    'VisionOps-部分补拍清单.csv',
  );
  const dialog = openCards();
  const thumbnails = within(dialog).getByRole('checkbox', {
    name: /附上缩略图/,
  }) as HTMLInputElement;
  expect(thumbnails.checked).toBe(false);
  expect(dialog.textContent).toContain('部分');
  expect(dialog.textContent).not.toMatch(/clear\.png|later\.png|broken\.png/);
  expect(within(dialog).getAllByRole('article')).toHaveLength(1);
  const card = await downloadCard(dialog);
  expect(card).toMatchObject({
    filename: 'dark.png',
    number: 2,
    index: 1,
    total: 1,
    note: '补光拍清电机型号',
    progress: (rows[0] as Record<string, string>).本批复核进度,
  });
  expect(card.progress).toMatch(/部分.*2\/4.*1 张待复核.*1 张读取失败/);
  expect(card.thumbnail).toBeUndefined();
  fireEvent.click(thumbnails);
  expect((await downloadCard(dialog)).thumbnail).toBe(
    'data:image/png;base64,iVBORw0KGgo=',
  );
  const previous = within(dialog).getByRole('link').getAttribute('href');
  const revoke = vi.spyOn(URL, 'revokeObjectURL');
  fireEvent.click(thumbnails);
  expect(revoke).toHaveBeenCalledWith(previous);
  expect(within(dialog).queryByRole('link')).toBeNull();
  expect((await downloadCard(dialog)).thumbnail).toBeUndefined();
});

it('keeps same-name photos distinct in filtered queues, printed sheets and downloads', async () => {
  await importBatch('IMG_007.webp', 'img_007.WEBP', 'third.png');
  const download = captureDownloads();
  const setId = (value: string) =>
    fireEvent.change(screen.getByLabelText('交接标识'), { target: { value } });
  expect(
    screen.getByRole('button', { name: '2 张同名照片待区分' }),
  ).toBeTruthy();
  setId('东区 2 号泵');
  clickButton('确认可用');
  clickButton('下一张待复核');
  clickButton('标记补拍');
  clickButton('补拍');
  const incomplete = await download(
    '导出部分补拍清单',
    'VisionOps-部分补拍清单.csv',
  );
  expect(incomplete.rows).toMatchObject([
    { 队列序号: '2', 交接标识: '同名未区分' },
  ]);
  setId(' 东区  ２ 号泵');
  expect(
    screen.getByRole('button', { name: '2 张同名照片待区分' }),
  ).toBeTruthy();
  const conflict = await download(
    '导出部分补拍清单',
    'VisionOps-部分补拍清单.csv',
  );
  expect(conflict.csv).toContain('同名标识重复');
  setId('西区 1 号泵');
  expect(screen.queryByText(/张同名照片待区分/)).toBeNull();
  clickButton('下一张待复核');
  clickButton('确认可用');
  const full = await download('导出复核记录', 'VisionOps-复核记录.csv');
  expect(full.rows).toMatchObject([
    { 交接标识: '东区 2 号泵', 文件名: 'IMG_007.webp' },
    { 交接标识: '西区 1 号泵', 文件名: 'img_007.WEBP' },
    { 交接标识: '' },
  ]);
  const dialog = openCards();
  expect(await downloadCard(dialog)).toMatchObject({
    number: 2,
    identifier: '西区 1 号泵',
  });
  expect(document.querySelector('.rs-print')?.textContent).toContain(
    '西区 1 号泵',
  );
  expect(dialog.textContent).not.toContain('东区');
});

it('detects conflicts after an append and protects formula-like identifiers', async () => {
  const add = await importBatch('lamp.jpg');
  const download = captureDownloads();
  clickButton('标记补拍');
  await act(async () => {
    add('ＬＡＭＰ.JPG');
  });
  fireEvent.change(screen.getByLabelText('交接标识'), {
    target: { value: '  =A2' },
  });
  clickButton('确认可用');
  const full = await download('导出复核记录', 'VisionOps-复核记录.csv');
  expect(full.rows).toMatchObject([
    { 交接标识: '同名未区分' },
    { 交接标识: "'=A2" },
  ]);
});

it('rebuilds cards after reclassification without leaking superseded notes', async () => {
  await importBatch('first.png', 'clear.png', 'third.png');
  captureDownloads();
  clickButton('标记补拍');
  fireEvent.change(screen.getByRole('textbox', { name: /补拍备注/ }), {
    target: { value: '此前误判的内部备注' },
  });
  clickButton('下一张待复核');
  clickButton('确认可用');
  clickButton('下一张待复核');
  clickButton('标记补拍');
  fireEvent.change(screen.getByRole('textbox', { name: /补拍备注/ }), {
    target: { value: '靠近拍清表盘' },
  });
  const initial = openCards();
  expect(await downloadCard(initial, 1)).toMatchObject({
    number: 3,
    index: 2,
    total: 2,
    filename: 'third.png',
    progress: '已复核 3/3',
  });
  clickButton('关闭补拍单');
  fireEvent.click(screen.getByRole('button', { name: /^first\.png/ }));
  clickButton('确认可用');
  const reopened = openCards();
  expect(reopened.textContent).not.toMatch(/first\.png|此前误判的内部备注/);
  expect(within(reopened).getAllByRole('article')).toHaveLength(1);
  expect(await downloadCard(reopened)).toMatchObject({
    number: 3,
    index: 1,
    total: 1,
    filename: 'third.png',
    note: '靠近拍清表盘',
    progress: '已复核 3/3',
  });
});
