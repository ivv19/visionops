import template from '../../docs/pilot-results-template.csv?raw';
import type { readDecisions } from './importLists';
import {
  difficulties,
  intentions,
  incidents,
} from '../../scripts/pilot/summary-core.mjs';

export type Batch = 'A' | 'B';
export type Tool = 'VisionOps' | '平时的看图工具';
export type Round = { batch: Batch; tool: Tool };
export type Decisions = ReturnType<typeof readDecisions>;
export type Answers = Record<string, boolean>;
export type Counts = {
  misses: number;
  falseRetakes: number;
  correct: number;
  actionable: number;
};
export type Result = {
  seconds: number;
  judged: number | null;
  failed: number;
  incident: string;
  counts?: Counts;
};

export const codes = (batch: Batch) =>
  Array.from({ length: 8 }, (_, i) => batch + '0' + (i + 1));

export function schedule(id: number): Round[] {
  if (!Number.isInteger(id) || id < 1 || id > 9999)
    throw new Error('编号应为 1 到 9999 的整数。');
  const group = (id - 1) % 4;
  const first = group < 2 ? 'A' : 'B';
  return [
    { batch: first, tool: group % 2 ? 'VisionOps' : '平时的看图工具' },
    {
      batch: first === 'A' ? 'B' : 'A',
      tool: group % 2 ? '平时的看图工具' : 'VisionOps',
    },
  ];
}
export const nameFor = (id: number) => 'P' + String(id).padStart(2, '0');
export const outcome = (reference: boolean, retake: boolean) =>
  reference ? (retake ? '正确补拍' : '漏补') : retake ? '误退' : '正确可用';

export function compare(
  batch: Batch,
  reference: Answers,
  decisions: Decisions,
  ratings: Answers,
) {
  const counts: Counts = {
    misses: 0,
    falseRetakes: 0,
    correct: 0,
    actionable: 0,
  };
  let pending = 0;
  for (const code of codes(batch)) {
    if (reference[code] === undefined || !decisions[code])
      throw new Error('当前批次的参考答案或判定缺失。');
    const { retake, note } = decisions[code];
    switch (outcome(reference[code], retake)) {
      case '漏补':
        counts.misses++;
        break;
      case '误退':
        counts.falseRetakes++;
        break;
      case '正确补拍':
        counts.correct++;
        if (note.trim()) {
          if (ratings[code] === undefined) pending++;
          else if (ratings[code]) counts.actionable++;
        }
        break;
    }
  }
  return { counts, pending };
}

export { difficulties, intentions, incidents };

export function resultsCsv(
  id: number,
  results: Result[],
  difficulty = '',
  intention = '',
) {
  const rounds = schedule(id);
  if (!results.length || results.length > 2) throw new Error('没有有效轮次。');
  const feedback = [
    difficulties.includes(difficulty) && '卡点 ' + difficulty,
    intentions.includes(intention) && '使用意愿 ' + intention,
  ]
    .filter(Boolean)
    .join(' / ');
  const rows = results.map(
    ({ seconds, judged, failed, incident, counts }, index) => {
      const { tool, batch } = rounds[index];
      if (
        !Number.isFinite(seconds) ||
        seconds < 0 ||
        (counts && (!seconds || failed || judged !== 8)) ||
        (judged !== null && (!Number.isInteger(judged) || judged < 0)) ||
        !Number.isInteger(failed) ||
        failed < 0 ||
        (judged ?? 0) + failed > 8
      ) {
        throw new Error('请检查已判定、读取失败张数和用时。');
      }
      return [
        nameFor(id),
        index + 1,
        batch,
        tool,
        judged,
        counts ? '是' : '否',
        seconds,
        counts?.misses,
        counts?.falseRetakes,
        counts?.correct,
        counts?.correct ? counts.actionable : '',
        failed,
        incidents.includes(incident) ? incident : '',
        index === 1 ? feedback : '',
      ].join(',');
    },
  );
  return (
    '\uFEFF' +
    [template.split(/\r?\n/)[0].replace(/^\uFEFF/, ''), ...rows, ''].join(
      '\r\n',
    )
  );
}
