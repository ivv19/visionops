import { parse } from 'csv-parse/sync';

export const incidents = Object.freeze([
  '读取故障',
  '操作求助',
  '设备故障',
  '时间不足',
  '主动中止',
  '其他',
]);
export const difficulties = Object.freeze([
  '没有卡点',
  '导入照片',
  '定位细节',
  '判断补拍',
  '填写备注',
  '交接清单',
  '其他',
]);
export const intentions = Object.freeze([
  '会继续使用',
  '视情况使用',
  '不会继续使用',
]);

// Only exact recorder values can contribute labels to an anonymous report.
const feedbackOptions = new Map();
for (const difficulty of difficulties) {
  feedbackOptions.set('卡点 ' + difficulty, { difficulty });
  for (const intention of intentions) {
    feedbackOptions.set(`卡点 ${difficulty} / 使用意愿 ${intention}`, {
      difficulty,
      intention,
    });
  }
}
for (const intention of intentions) {
  feedbackOptions.set('使用意愿 ' + intention, { intention });
}

function summarizeFeedback(participants) {
  const counts = { difficulties: {}, intentions: {}, unfinishedReasons: {} };
  const add = (group, label) => {
    group[label] = (group[label] ?? 0) + 1;
  };
  for (const rounds of participants.values()) {
    const obstacles = new Set();
    const preferences = new Set();
    for (const round of rounds) {
      const { difficulty, intention } = round.feedback ?? {};
      if (difficulty) obstacles.add(difficulty);
      if (intention) preferences.add(intention);
      if (!round.completed) add(counts.unfinishedReasons, round.reason);
    }
    // Two conflicting answers cancel only that question for this participant.
    if (obstacles.size === 1) add(counts.difficulties, [...obstacles][0]);
    if (preferences.size === 1) add(counts.intentions, [...preferences][0]);
  }
  return counts;
}

const headers = [
  '试用编号',
  '轮次',
  '批次',
  '工具',
  '已判定张数',
  '完成（是或否）',
  '用时（秒）',
  '应补拍遗漏数',
  '可用图误退数',
  '正确补拍数',
  '可执行备注数',
  '读取失败张数',
  '异常或求助',
  '匿名反馈',
];
const tools = ['平时的看图工具', 'VisionOps'];
const batchSize = 8;

function rejectRecord(source, line, message) {
  throw new Error(`第 ${source} 份，第 ${line} 行结束的记录，${message}`);
}

function readRounds(csv, source) {
  let entries;
  try {
    // Count a Windows line break only once, including inside quoted feedback.
    entries = parse(csv.replace(/\r\n?/g, '\n'), {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      info: true,
    });
  } catch (error) {
    rejectRecord(source, error.lines || 1, 'CSV 格式无效。');
  }
  const [header, ...records] = entries;
  if (
    header?.record.length !== headers.length ||
    !headers.every((name, index) => header.record[index] === name)
  ) {
    rejectRecord(
      source,
      header?.info.lines ?? 1,
      '表头与试用结果模板不一致。请保留原表头和列顺序。',
    );
  }

  const rounds = [];
  for (const { record, info } of records) {
    const [
      id,
      round,
      batch,
      tool,
      judged,
      complete,
      time,
      misses,
      falseRetakes,
      correct,
      actionable,
      failed,
      incident,
      feedback,
    ] = record;
    if (
      record.every(
        (cell, index) =>
          cell === '' || (index === 1 && ['1', '2'].includes(cell)),
      )
    )
      continue;
    const invalid = (message) => rejectRecord(source, info.lines, message);
    if (!/^P\d{2,}$/i.test(id))
      invalid('匿名编号请使用字母 P 加至少两位数字。');
    if (
      !['1', '2'].includes(round) ||
      !['A', 'B'].includes(batch) ||
      !tools.includes(tool)
    )
      invalid('轮次、批次或工具不符合模板。');
    if (!['是', '否'].includes(complete)) invalid('完成列请填「是」或「否」。');
    if (!/^\d+(?:\.\d+)?$/.test(time) || !Number.isFinite(Number(time)))
      invalid('用时请填写实际秒数。');

    const count = (cell, label) => {
      if (!/^\d+$/.test(cell) || Number(cell) > batchSize)
        invalid(`${label}须为 0 到 ${batchSize} 的整数。`);
      return Number(cell);
    };
    const base = {
      source,
      feedback: feedbackOptions.get(feedback),
      id: id.toUpperCase(),
      round,
      batch,
      tool,
      time: Number(time),
      line: info.lines,
    };
    const readFailures = count(failed, '读取失败张数');
    const judgedCount =
      judged || complete === '是' ? count(judged, '已判定张数') : null;
    if ((judgedCount ?? 0) + readFailures > batchSize)
      invalid('已判定和读取失败张数超出批次总数。');
    if (complete === '否') {
      if (
        [misses, falseRetakes, correct, actionable].some((cell) => cell !== '')
      )
        invalid('未完成轮次的遗漏、误退、正确补拍和可执行备注四项请留空。');
      const reason = incidents.includes(incident) ? incident : '未归类';
      rounds.push({ ...base, completed: false, reason });
      continue;
    }
    if (judgedCount !== batchSize || readFailures !== 0 || base.time <= 0)
      invalid('完整轮次须判定 8 张、读取失败为 0，且用时大于 0。');
    const missedCount = count(misses, '应补拍遗漏数');
    const correctCount = count(correct, '正确补拍数');
    const falseCount = count(falseRetakes, '可用图误退数');
    const actionableCount =
      actionable === '' && correctCount === 0
        ? 0
        : count(actionable, '可执行备注数');
    const expectedRetakes = missedCount + correctCount;
    if (
      expectedRetakes + falseCount > batchSize ||
      actionableCount > correctCount
    )
      invalid('漏补、误退或备注张数互相矛盾。');
    rounds.push({
      ...base,
      completed: true,
      missedCount,
      correctCount,
      falseCount,
      actionableCount,
      expectedRetakes,
    });
  }
  return rounds;
}

function proportion(count, total) {
  return { count, total, rate: total ? count / total : null };
}

function toolSummary(rounds) {
  const total = (key) => rounds.reduce((sum, round) => sum + round[key], 0);
  const expected = total('expectedRetakes');
  return {
    missedRetakes: proportion(total('missedCount'), expected),
    falseRetakes: proportion(
      total('falseCount'),
      rounds.length * batchSize - expected,
    ),
    actionableNotes: proportion(
      total('actionableCount'),
      total('correctCount'),
    ),
  };
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarize(rounds) {
  const participants = new Map();
  const referenceTotals = new Map();
  for (const record of rounds) {
    const previous = participants.get(record.id) ?? [];
    if (
      previous.some(
        (row) =>
          row.round === record.round ||
          row.batch === record.batch ||
          row.tool === record.tool,
      )
    ) {
      rejectRecord(
        record.source,
        record.line,
        '同一参与者的轮次、批次或工具重复。',
      );
    }
    if (record.completed) {
      const expected = referenceTotals.get(record.batch);
      if (expected !== undefined && expected !== record.expectedRetakes)
        rejectRecord(
          record.source,
          record.line,
          '同一批次推算的参考补拍张数不一致。',
        );
      referenceTotals.set(record.batch, record.expectedRetakes);
    }
    participants.set(record.id, [...previous, record]);
  }

  const paired = [...participants.values()].filter(
    (pair) => pair.length === 2 && pair.every((round) => round.completed),
  );
  const byTool = tools.map((tool) =>
    paired.map((pair) => pair.find((round) => round.tool === tool)),
  );
  const differences = byTool[0].map((round, index) =>
    Number((round.time - byTool[1][index].time).toFixed(3)),
  );
  return {
    schemaVersion: 1,
    coverage: {
      participants: participants.size,
      recordedRounds: rounds.length,
      incompleteRounds: rounds.filter((round) => !round.completed).length,
      participantsMissingRound: [...participants.values()].filter(
        (pair) => pair.length < 2,
      ).length,
      pairedParticipants: paired.length,
      visionOpsFirst: byTool[1].filter((round) => round.round === '1').length,
      visionOpsBatchA: byTool[1].filter((round) => round.batch === 'A').length,
    },
    time: {
      medianPairedSecondsSaved: median(differences),
      visionOpsFaster: differences.filter((value) => value > 0).length,
      tied: differences.filter((value) => value === 0).length,
      visionOpsSlower: differences.filter((value) => value < 0).length,
    },
    comparison: toolSummary(byTool[0]),
    visionOps: toolSummary(byTool[1]),
    feedback: summarizeFeedback(participants),
  };
}

export function summarizeCsvs(csvTexts) {
  const rounds = csvTexts.flatMap((csv, index) => readRounds(csv, index + 1));
  return summarize(rounds);
}
