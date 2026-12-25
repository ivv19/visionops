import { codes, type Answers, type Batch, type Decisions } from './scoring';

const retakes = ['A02', 'A05', 'B03', 'B07'];
export const practiceAnswers: Answers = Object.fromEntries(
  [...codes('A'), ...codes('B')].map((code) => [code, retakes.includes(code)]),
);

const requests: Record<string, string> = {
  A02: '避开反光，正对铭牌拍清型号整行',
  A06: '补拍仪表读数',
  B03: '看不清',
  B07: '靠近右侧压力表，拍全读数和单位',
};

export function practiceDecisions(batch: Batch): Decisions {
  return Object.fromEntries(
    codes(batch).map((code) => [
      code,
      { retake: code in requests, note: requests[code] ?? '' },
    ]),
  );
}
