// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Recorder } from './Recorder';

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function button(name: string) {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

function click(name: string) {
  fireEvent.click(button(name));
}

function startPracticeRound() {
  click('开始计时');
  click('停止计时');
  click('完成交接');
  click('载入模拟清单');
}

it('keeps both practice rounds out of live records and restores the setup', () => {
  render(<Recorder />);
  fireEvent.change(screen.getByLabelText('匿名编号'), {
    target: { value: '33' },
  });
  click('A08');
  click('先演练一次');
  expect(screen.getByText(/模拟数据不计入试用/)).toBeTruthy();
  startPracticeRound();
  expect(document.querySelector('input[type=file]')).toBeNull();
  expect(button('记下本轮').disabled).toBe(true);
  click('是');
  click('记下本轮');
  expect(screen.getByText(/漏补 1 · 误退 1/)).toBeTruthy();
  expect(screen.queryByText('导出单轮记录')).toBeNull();
  click('进入第二轮');
  startPracticeRound();
  for (const [id, rating] of [
    ['B03', '否'],
    ['B07', '是'],
  ]) {
    const group = screen.getByRole('group', { name: id + ' 备注可执行性' });
    fireEvent.click(within(group).getByRole('button', { name: rating }));
  }
  click('记下本轮');
  expect(screen.getByText(/可执行备注 1\/2/)).toBeTruthy();
  expect(screen.queryByText(/导出|多人汇总|下一位/)).toBeNull();
  click('完成演练');
  expect(screen.getByDisplayValue('33')).toBeTruthy();
  expect(button('A08').getAttribute('aria-pressed')).toBe('true');
  expect(button('A02').getAttribute('aria-pressed')).toBe('false');
  expect(button('锁定参考答案').disabled).toBe(true);
});

it('rejects an overlong number without silently assigning a shorter one', () => {
  render(<Recorder />);
  const input = screen.getByLabelText('匿名编号');
  expect(input.hasAttribute('maxlength')).toBe(false);
  fireEvent.change(input, { target: { value: '10000' } });
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByRole('alert').textContent).toContain('9999');
  expect(button('锁定参考答案').disabled).toBe(true);
});

it('allows cancel or replacement of one round without timing it again', () => {
  const { container } = render(<Recorder />);
  fireEvent.click(screen.getByRole('checkbox'));
  click('锁定参考答案');
  const partial = (count: string) => {
    click('未完成');
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: select.options[1].value } });
    fireEvent.change(screen.getByLabelText('已判定张数'), {
      target: { value: count },
    });
  };
  for (const n of ['1', '2']) {
    if (n === '2') click('进入第二轮');
    click('开始计时');
    click('停止计时');
    partial(n);
    click('记下本轮');
  }
  const times = () =>
    Array.from(
      container.querySelectorAll('.record .line span'),
      (e) => e.textContent,
    );
  const previous = times();
  expect(previous).toHaveLength(2);
  click('更正第1轮');
  partial('5');
  click('取消更正');
  expect(screen.getByText(/已判定 1 /)).toBeTruthy();
  click('更正第1轮');
  partial('6');
  click('确认更正');
  expect(times()).toEqual(previous);
  expect(screen.getByText(/已判定 6 /)).toBeTruthy();
  expect(screen.getByText(/已判定 2 /)).toBeTruthy();
  expect(button('导出匿名记录').disabled).toBe(false);
});
