// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { GroupReport } from './GroupReport';
import { resultsCsv } from './scoring';

afterEach(cleanup);

it('keeps practice separate from imports and clears stale counts when a selection fails', async () => {
  const { container } = render(<GroupReport onClose={() => {}} />);
  const input = container.querySelector('input');
  if (!input) throw new Error('File chooser missing');
  const upload = (...texts: string[]) =>
    fireEvent.change(input, {
      target: {
        files: texts.map((t) => ({ size: t.length, text: async () => t })),
      },
    });
  const button = (name: string) => screen.queryByRole('button', { name });
  fireEvent.click(screen.getByRole('button', { name: '查看模拟报告' }));
  expect(screen.getByText(/模拟数据/)).toBeTruthy();
  expect(screen.getByRole('table')).toBeTruthy();
  expect(button('导出 JSON')).toBeNull();
  expect(button('打印')).toBeNull();
  const partial = resultsCsv(1, [
    { seconds: 15, judged: 2, failed: 1, incident: '读取故障' },
  ]);
  upload(partial);
  await screen.findByText(/暂无两轮均完成/);
  expect(screen.queryByText(/模拟数据/)).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  expect(button('导出 JSON')).toBeTruthy();
  expect(button('打印')).toBeTruthy();
  upload(partial, partial);
  expect((await screen.findByRole('alert')).textContent).toMatch(/重复/);
  expect(screen.queryByText('参与情况')).toBeNull();
  expect(button('导出 JSON')).toBeNull();
});
