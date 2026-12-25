import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { summarizeCsvs } from './summary-core.mjs';

const template = fileURLToPath(
  new URL('../../docs/pilot-results-template.csv', import.meta.url),
);
const command = fileURLToPath(
  new URL('./summarize-results.mjs', import.meta.url),
);
const header = readFileSync(template, 'utf8').split(/\r?\n/)[0];

function runWithFiles(...csvs) {
  const folder = mkdtempSync(join(tmpdir(), 'visionops-pilot-test-'));
  try {
    const files = csvs.map((csv, i) => {
      const file = join(folder, 'private-' + i + '.csv');
      if (csv !== null) writeFileSync(file, csv, 'utf8');
      return file;
    });
    return spawnSync(process.execPath, [command, ...files], {
      encoding: 'utf8',
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function runWithRows(...files) {
  return runWithFiles(...files.map((rows) => [header, ...rows].join('\r\n')));
}

function expectRejection(result, location, reason) {
  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain(location);
  expect(result.stderr).toContain(reason);
  expect(result.stderr).not.toMatch(
    /private|P\d{2,}|\.csv|visionops-pilot-test/i,
  );
}

it('reports an empty template without inventing a rate or time', () => {
  const summary = JSON.parse(
    execFileSync(process.execPath, [command, template], { encoding: 'utf8' }),
  );
  expect(summary.coverage.participants).toBe(0);
  expect(summary.time.medianPairedSecondsSaved).toBeNull();
  expect(summary.visionOps.missedRetakes.rate).toBeNull();
  expect(summary.feedback).toEqual({
    difficulties: {},
    intentions: {},
    unfinishedReasons: {},
  });
});

it('reports paired times and denominators while excluding incomplete trials and private text', () => {
  const result = runWithRows([
    'P01,1,A,平时的看图工具,8,是,85,1,1,2,1,0,,"private,\r\nnote"',
    'P01,2,B,VisionOps,8,是,72,0,0,2,2,0,,',
    'P02,1,A,VisionOps,8,是,100,1,0,2,1,0,,',
    'P02,2,B,平时的看图工具,8,是,96,1,0,1,0,0,,',
    'P03,1,A,平时的看图工具,5,否,100,,,,,1,,',
    'P03,2,B,VisionOps,8,是,90,0,0,2,1,0,,',
    'P04,1,B,VisionOps,8,是,90,0,0,2,1,0,,',
  ]);
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  expect(result.stdout).not.toMatch(/P01|private|note"/);
  const summary = JSON.parse(result.stdout);
  expect(summary.coverage).toMatchObject({
    participants: 4,
    pairedParticipants: 2,
    incompleteRounds: 1,
    participantsMissingRound: 1,
  });
  expect(summary.time).toEqual({
    medianPairedSecondsSaved: 4.5,
    visionOpsFaster: 1,
    tied: 0,
    visionOpsSlower: 1,
  });
  expect(summary.comparison.missedRetakes).toEqual({
    count: 2,
    total: 5,
    rate: 0.4,
  });
  expect(summary.comparison.falseRetakes).toEqual({
    count: 1,
    total: 11,
    rate: 1 / 11,
  });
  expect(summary.visionOps.actionableNotes).toEqual({
    count: 3,
    total: 4,
    rate: 0.75,
  });
});

it('rejects contradictory and duplicate data without echoing participant IDs', () => {
  const valid = 'P01,1,A,平时的看图工具,8,是,85,1,1,2,1,0,,';
  const duplicate = runWithRows([valid, valid]);
  expect(duplicate.status).toBe(1);
  expect(duplicate.stderr).toMatch(/重复/);
  expect(duplicate.stderr).not.toContain('P01');
  const contradictory = runWithRows(['P02,1,A,VisionOps,8,是,100,1,0,2,3,0,,']);
  expect(contradictory.status).toBe(1);
  expect(contradictory.stderr).toMatch(/矛盾/);
});

const firstRound = 'P01,1,A,平时的看图工具,8,是,85,1,1,2,1,0,,private';

it('pairs separate CSVs as one cohort and keeps the single-file schema', () => {
  const first = [
    firstRound,
    'P02,1,A,VisionOps,8,是,100,1,0,2,1,0,,',
    'P03,1,A,VisionOps,,否,0,,,,,0,,',
  ];
  const second = [
    'P02,2,B,平时的看图工具,8,是,96,1,0,1,0,0,,',
    'p01,2,B,VisionOps,8,是,72,0,0,2,2,0,,',
  ];
  const result = runWithRows(first, second);
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  expect(result.stdout).toBe(runWithRows([...first, ...second]).stdout);
  expect(result.stdout).not.toMatch(/private|P\d{2,}|\.csv/i);
  const summary = JSON.parse(result.stdout);
  expect(summary.schemaVersion).toBe(1);
  expect(summary.coverage).toMatchObject({
    participants: 3,
    recordedRounds: 5,
    pairedParticipants: 2,
    incompleteRounds: 1,
    participantsMissingRound: 1,
  });
  expect(summary.time.medianPairedSecondsSaved).toBe(4.5);
});

it('checks duplicated rounds, batches and tools across CSV files', () => {
  for (const row of [
    'p01,1,B,VisionOps,8,是,72,0,0,2,2,0,,',
    'P01,2,A,VisionOps,8,是,72,0,0,3,2,0,,',
    'P01,2,B,平时的看图工具,8,是,72,0,0,2,2,0,,',
  ]) {
    expectRejection(
      runWithRows([firstRound], ['P02,1,A,VisionOps,5,否,92,,,,,0,,', row]),
      '第 2 份，第 3 行',
      '重复',
    );
  }
});

it('checks the same reference total across files, even before pairs are complete', () => {
  const mismatch = 'P02,1,A,VisionOps,8,是,72,0,0,2,2,0,,"private\r\ntext"';
  expectRejection(
    runWithRows([firstRound], [mismatch]),
    '第 2 份，第 3 行',
    '参考补拍张数不一致',
  );
});

it('requires all four quality fields to be blank for an incomplete round', () => {
  for (const index of [7, 8, 9, 10]) {
    const row = 'P02,1,A,VisionOps,5,否,92,,,,,0,,private'.split(',');
    row[index] = '0';
    expectRejection(
      runWithRows([firstRound], [row.join(',')]),
      '第 2 份，第 2 行',
      '未完成轮次',
    );
  }
});

it('validates every CSV separately and reports no private data on failure', () => {
  const valid = [header, firstRound].join('\r\n');
  expectRejection(
    runWithFiles(valid, header.replace('轮次', 'private')),
    '第 2 份，第 1 行',
    '表头',
  );
  expectRejection(
    runWithFiles(valid, header + '\r\nP01,private'),
    '第 2 份，第 2 行',
    'CSV 格式无效',
  );
  expectRejection(runWithFiles(valid, null), '第 2 份', '无法读取');
});

it('uses the same anonymous summary for the CLI and shared module across files', () => {
  const csvs = [
    [
      header,
      'P01,1,A,平时的看图工具,8,是,85,1,1,2,1,0,操作求助,卡点 判断补拍 / 使用意愿 会继续使用',
      'P02,1,A,VisionOps,3,否,61,,,,,1,读取故障,卡点 填写备注',
      'P03,1,A,VisionOps,3,否,27,,,,,0,时间不足,使用意愿 视情况使用',
    ].join('\r\n'),
    [
      header,
      'p01,2,B,VisionOps,8,是,72,0,0,2,2,0,,卡点 判断补拍 / 使用意愿 会继续使用',
      'P02,2,B,平时的看图工具,,否,44,,,,,0,读取故障,使用意愿 会继续使用',
    ].join('\n'),
  ];
  const summary = summarizeCsvs(csvs);
  expect(summary.coverage.pairedParticipants).toBe(1);
  expect(summary.feedback).toEqual({
    difficulties: { 判断补拍: 1, 填写备注: 1 },
    intentions: { 会继续使用: 2, 视情况使用: 1 },
    unfinishedReasons: { 读取故障: 2, 时间不足: 1 },
  });
  const result = runWithFiles(...csvs);
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  expect(JSON.parse(result.stdout)).toEqual(summary);
  expect(result.stdout).not.toMatch(/P\d{2,}|操作求助|private/i);
});

it('excludes only conflicting answers and ignores answer order across CSV files', () => {
  const first = [
    header,
    'P01,1,A,平时的看图工具,5,否,60,,,,,0,,卡点 定位细节 / 使用意愿 会继续使用',
    'P02,1,A,VisionOps,3,否,61,,,,,0,,卡点 判断补拍 / 使用意愿 不会继续使用',
  ].join('\n');
  const second = [
    header,
    'p01,2,B,VisionOps,2,否,19,,,,,0,,卡点 交接清单',
    'P02,2,B,平时的看图工具,3,否,20,,,,,0,,使用意愿 视情况使用',
  ].join('\n');
  const expected = {
    difficulties: { 判断补拍: 1 },
    intentions: { 会继续使用: 1 },
    unfinishedReasons: { 未归类: 4 },
  };
  expect(summarizeCsvs([first, second]).feedback).toEqual(expected);
  expect(summarizeCsvs([second, first]).feedback).toEqual(expected);
});

it('ignores free text and malformed feedback without leaking it or participant IDs', () => {
  const result = runWithRows([
    'P01,1,A,VisionOps,4,否,62,,,,,0,操作求助 private,卡点 导入照片 / 使用意愿 会继续使用 private',
    'P02,1,A,VisionOps,4,否,62,,,,,0,private,"卡点 没有卡点\r\nprivate"',
    'P03,1,A,VisionOps,4,否,62,,,,,0,,使用意愿 不会继续使用 / 卡点 其他',
    'P04,1,A,VisionOps,4,否,62,,,,,0,设备故障,卡点 其他 / 使用意愿 private',
    'P05,1,A,VisionOps,4,否,62,,,,,0,其他,卡点 导入照片 / 卡点 填写备注',
  ]);
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  expect(result.stdout).not.toMatch(/private|P\d{2,}|操作求助/i);
  expect(JSON.parse(result.stdout).feedback).toEqual({
    difficulties: {},
    intentions: {},
    unfinishedReasons: { 未归类: 3, 设备故障: 1, 其他: 1 },
  });
});
