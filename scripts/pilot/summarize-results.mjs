import { readFile } from 'node:fs/promises';
import { summarizeCsvs } from './summary-core.mjs';

const inputs = process.argv.slice(2);
try {
  if (!inputs.length)
    throw new Error(
      '用法：node scripts/pilot/summarize-results.mjs <试用记录.csv> [更多记录.csv ...]',
    );
  const csvTexts = [];
  for (const [index, input] of inputs.entries()) {
    const source = index + 1;
    const csv = await readFile(input, 'utf8').catch(() => {
      throw new Error(`第 ${source} 份，无法读取结果文件。`);
    });
    csvTexts.push(csv);
  }
  console.log(JSON.stringify(summarizeCsvs(csvTexts), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
