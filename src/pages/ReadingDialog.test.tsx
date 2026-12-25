// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { recognizeLine } from '../features/ocrEngine';
import { cropTextLine } from '../features/photoProcessing';
import type { Reading } from '../features/photoReadings';
import { ReadingDialog, ReadingList } from './ReadingDialog';

vi.mock('../features/ocrEngine', () => ({ recognizeLine: vi.fn() }));
vi.mock('../features/photoProcessing', () => ({ cropTextLine: vi.fn() }));
vi.mock('../features/photoObjectUrl', () => ({
  usePhotoUrl: (blob?: Blob) => (blob ? 'blob:crop' : undefined),
}));

const file = new File(['plate'], 'plate.png', { type: 'image/png' });
const region = { x: 0.1, y: 0.2, width: 0.6, height: 0.1 };
const original = new Blob(['original']);
const png = new Blob(['contrast']);
const serial: Reading = {
  region,
  field: 'SN',
  value: 'AB01',
  text: 'ABO1',
  confidence: 76,
};
const voltage: Reading = { region, field: '电压', value: '220 V', text: '' };

beforeEach(() => {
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
  vi.mocked(cropTextLine).mockResolvedValue({ original, png });
  vi.mocked(recognizeLine).mockResolvedValue({
    text: '  AB\n  O1  ',
    confidence: 89,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function openDialog(
  readings: Reading[] = [],
  previous?: Reading,
  retake?: (note: string) => void,
  existingNote?: string,
) {
  const save = vi.fn();
  const close = vi.fn();
  render(
    <ReadingDialog
      file={file}
      region={region}
      readings={readings}
      previous={previous}
      retake={retake}
      existingNote={existingNote}
      save={save}
      close={close}
    />,
  );
  const field = await screen.findByRole('textbox', { name: '字段名称' });
  const value = screen.getByRole('textbox', { name: '核对读数' });
  const submit = screen.getByRole('button', { name: '确认读数' });
  return { field, value, submit, save, close };
}

function change(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

it('keeps both drafts while switching between reading and retake', async () => {
  const retake = vi.fn();
  const { field, value, save } = await openDialog([], undefined, retake);
  change(field, '电压');
  change(value, '110');
  const toggle = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));
  toggle('看不清，需补拍');
  expect(
    (screen.getByRole('textbox', { name: '补拍要求' }) as HTMLTextAreaElement)
      .value,
  ).toContain('电压');
  change(screen.getByRole('textbox', { name: '补拍要求' }), '拍全电压和单位');
  toggle('返回核对');
  expect(screen.getByDisplayValue('110')).toBeTruthy();
  toggle('看不清，需补拍');
  expect(screen.getByDisplayValue('拍全电压和单位')).toBeTruthy();
  toggle('确认标记补拍');
  expect(retake).toHaveBeenCalledWith('拍全电压和单位');
  expect(save).not.toHaveBeenCalled();
});

it('uses an existing note and rejects whitespace even after OCR failed', async () => {
  vi.mocked(recognizeLine).mockRejectedValueOnce(new Error('offline'));
  const retake = vi.fn();
  await openDialog([], undefined, retake, '避开反光');
  fireEvent.click(screen.getByRole('button', { name: '看不清，需补拍' }));
  change(screen.getByDisplayValue('避开反光'), '  ');
  fireEvent.click(screen.getByRole('button', { name: '确认标记补拍' }));
  expect(retake).not.toHaveBeenCalled();
});

it('does not reclassify when editing confirmed readings', async () => {
  await openDialog([serial], serial, vi.fn());
  expect(screen.queryByText('看不清，需补拍')).toBeNull();
});

it('allows manual entry when OCR fails and never saves a blank reading', async () => {
  vi.mocked(recognizeLine).mockRejectedValueOnce(new Error('worker failed'));
  const { field, value, submit, save } = await openDialog();
  expect(screen.getByRole('status').textContent).toContain('本机识别失败');
  expect(screen.getByRole('img', { name: '原图文字选区' })).toBeTruthy();
  change(field, ' 电压 ');
  change(value, '  ');
  expect(submit.hasAttribute('disabled')).toBe(true);
  fireEvent.click(submit);
  expect(save).not.toHaveBeenCalled();
  change(value, ' 220 V ');
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledWith([voltage]);
});

it('skips OCR when contrast is too low but keeps manual entry available', async () => {
  vi.mocked(cropTextLine).mockResolvedValueOnce({ original });
  const { field, value, submit, save } = await openDialog();
  expect(recognizeLine).not.toHaveBeenCalled();
  expect(screen.getByRole('status').textContent).toContain('选区对比度不足');
  change(field, '电压');
  change(value, '220 V');
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledWith([voltage]);
});

it('saves the corrected reading separately from the normalized OCR candidate', async () => {
  const { field, value, submit, save } = await openDialog([voltage]);
  expect(cropTextLine).toHaveBeenCalledWith(
    file,
    region,
    expect.any(AbortSignal),
  );
  expect(recognizeLine).toHaveBeenCalledWith(png, expect.any(AbortSignal));
  expect(screen.getByDisplayValue('AB O1')).toBe(value);
  expect(save).not.toHaveBeenCalled();
  change(field, 'SN');
  change(value, 'AB01');
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledWith([
    voltage,
    { ...serial, text: 'AB O1', confidence: 89 },
  ]);
});

it('blocks equivalent field names and clears the error on rename', async () => {
  const { field, value, submit, save } = await openDialog([serial]);
  for (const name of [' ＳＮ ', 'sn']) {
    change(field, name);
    fireEvent.click(submit);
    expect(screen.getByRole('alert').textContent).toContain('同名字段');
  }
  expect(save).not.toHaveBeenCalled();
  change(field, '电压');
  expect(screen.queryByRole('alert')).toBeNull();
  change(value, '220 V');
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledWith([
    serial,
    { ...voltage, text: 'AB O1', confidence: 89 },
  ]);
});

it('keeps edits when discard is cancelled and closes without saving on confirmation', async () => {
  const { value, save, close } = await openDialog();
  change(value, 'AB01');
  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: '关闭文字识别' }));
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('AB01')).toBe(value);
  fireEvent(
    screen.getByRole('dialog'),
    new Event('cancel', { cancelable: true }),
  );
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(close).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
});

it('closes an untouched candidate without a discard prompt', async () => {
  const { save, close } = await openDialog();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: '关闭文字识别' }));
  expect(confirm).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
});

it('edits only the selected reading without running OCR again', async () => {
  const readings = [serial, voltage];
  const edit = vi.fn();
  render(<ReadingList readings={readings} edit={edit} />);
  fireEvent.click(screen.getByRole('button', { name: /SN.*AB01/ }));
  expect(edit.mock.calls[0][0]).toBe(serial);
  const { field, value, submit, save } = await openDialog(readings, serial);
  expect(recognizeLine).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('AB01')).toBe(value);
  change(field, '电压');
  fireEvent.click(submit);
  expect(save).not.toHaveBeenCalled();
  change(field, 'SN');
  change(value, 'AB07');
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledWith([{ ...serial, value: 'AB07' }, voltage]);
});

it('removes only the edited reading after explicit confirmation', async () => {
  const { save } = await openDialog([serial, voltage], serial);
  const remove = screen.getByRole('button', { name: '删除读数' });
  vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  fireEvent.click(remove);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(remove);
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith([voltage]);
});
