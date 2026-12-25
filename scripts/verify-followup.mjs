// node scripts/verify-followup.mjs [path/to/VisionOps.html]
// PLAYWRIGHT_DIR and CHROMIUM_BIN work as in verify-handover.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'csv-parse/sync';

const playwright = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_DIR || 'playwright',
);
const html = process.argv[2]
  ? pathToFileURL(process.argv[2])
  : new URL('../dist-pilot/VisionOps.html', import.meta.url);
const directory = new URL('../public/demo/field-cases/', import.meta.url);
const originals = ['equipment-02.webp', 'equipment-03.webp'];
const substitutes = ['equipment-01.webp', 'equipment-04.webp'];
const reason = '刻度仍不清晰，请对焦后重拍';
const photoPath = (name) => fileURLToPath(new URL(name, directory));
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function checkWidth(page, stage) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(
    width <= page.viewportSize().width,
    `${stage} 页面宽度为 ${width}px`,
  );
  return width;
}

async function checkCsv(page, title, expected) {
  const filename = `VisionOps-${title}.csv`;
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 90_000 }),
    button(page, '导出' + title).tap(),
  ]);
  assert.equal(file.suggestedFilename(), filename);
  assert.equal(await file.failure(), null);
  const rows = parse(await readFile(await file.path()), {
    bom: true,
    columns: true,
  });
  assert.equal(rows.length, expected.length, filename);
  for (const [index, row] of expected.entries()) {
    for (const [key, value] of Object.entries(row)) {
      assert.equal(
        rows[index][key],
        value,
        `${filename} 第 ${index + 1} 条的${key}`,
      );
    }
  }
  return { filename, rows: rows.length };
}

async function verify(engine) {
  const browser = await playwright[engine].launch({
    executablePath:
      engine === 'chromium' ? process.env.CHROMIUM_BIN : undefined,
  });
  try {
    const page = await browser.newPage({
      offline: true,
      acceptDownloads: true,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const errors = [];
    const requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.context().on('request', (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    page.on('websocket', (socket) => requests.push(socket.url()));
    await page.goto(html.href);
    await page
      .locator('input[type=file][multiple]')
      .setInputFiles(originals.map(photoPath));
    await page.getByText('2 张待复核', { exact: true }).first().waitFor();
    for (const [index, name] of originals.entries()) {
      if (index) await button(page, '下一张待复核').tap();
      await page.getByRole('heading', { name, exact: true }).waitFor();
      await button(page, '标记补拍').tap();
    }

    const dialog = page.getByRole('dialog');
    const input = dialog.locator('input[type=file]');
    await button(page, '补拍验收').tap();
    await input.setInputFiles(photoPath(originals[1]));
    await dialog.getByText(/内容相同/).waitFor();
    const widths = [await checkWidth(page, '重复原图')];
    await input.setInputFiles(photoPath(substitutes[0]));
    await dialog.getByRole('textbox', { name: /验收意见/ }).fill(reason);
    widths.push(await checkWidth(page, '退回重拍'));
    await button(dialog, '退回重拍').tap();
    await dialog.waitFor({ state: 'hidden' });

    const pending = {
      原文件名: originals[0],
      本轮结论: '待交回',
      验收意见: '',
    };
    const rejected = {
      原文件名: originals[1],
      本轮结论: '需重拍',
      验收意见: reason,
    };
    const csv = [await checkCsv(page, '待补拍清单', [pending, rejected])];
    await button(page, '补拍验收').tap();
    await input.setInputFiles(photoPath(substitutes[1]));
    await button(dialog, '验收通过').tap();
    await dialog.waitFor({ state: 'hidden' });
    widths.push(await checkWidth(page, '验收通过'));
    csv.push(
      await checkCsv(page, '补拍验收记录', [
        { ...pending, 队列序号: '1', 补拍文件名: '' },
        { ...rejected, 队列序号: '2', 轮次: '1', 补拍文件名: substitutes[0] },
        {
          队列序号: '2',
          原文件名: originals[1],
          轮次: '2',
          补拍文件名: substitutes[1],
          本轮结论: '已通过',
          验收意见: '',
        },
      ]),
      await checkCsv(page, '待补拍清单', [pending]),
      await checkCsv(
        page,
        '复核记录',
        originals.map((name) => ({
          文件名: name,
          复核结论: '需要补拍',
        })),
      ),
    );

    assert.deepEqual(errors, [], '检测到页面异常');
    assert.deepEqual(requests, [], '检测到外部网络请求');
    return {
      version: browser.version(),
      viewport: page.viewportSize(),
      touch: true,
      maxScrollWidth: Math.max(...widths),
      externalRequests: requests.length,
      duplicateRejected: true,
      csv,
    };
  } finally {
    await browser.close();
  }
}

const runs = [];
for (const engine of ['chromium', 'firefox', 'webkit']) {
  try {
    runs.push({ engine, passed: true, ...(await verify(engine)) });
  } catch (error) {
    runs.push({ engine, passed: false, error: error.stack });
    process.exitCode = 1;
  }
}
console.log(
  JSON.stringify(
    {
      scope:
        '离线触屏模拟，验证重复原图提示、退回重拍、二次验收及导出记录。两张替代照片来自开放图库，仅用于流程测试，不代表现场补拍或真实验收结论。',
      html: basename(fileURLToPath(html)),
      sha256: createHash('sha256')
        .update(await readFile(html))
        .digest('hex'),
      sources: 'public/demo/field-cases/sources.json',
      originals,
      substitutes,
      runs,
    },
    null,
    2,
  ),
);
