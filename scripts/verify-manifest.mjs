// node scripts/verify-manifest.mjs [path/to/VisionOps.html]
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
const manifest = [
  ['equipment-01.webp', '电压与频率可读', '避开反光，拍清 V 和 Hz 两栏'],
  ['equipment-02.webp', '铭牌型号可读', '正对铭牌补光，拍清型号整行'],
  ['equipment-03.webp', '表盘刻度清晰', '靠近表盘并对焦刻度'],
];
const photos = manifest.map(([name]) => name);
const paths = photos.map((name) => fileURLToPath(new URL(name, directory)));
const csv = [
  '文件名,验收要求,补拍建议',
  ...manifest.map((row) => row.join(',')),
].join('\r\n');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, index) =>
  page.getByRole('heading', { name: photos[index], exact: true }).waitFor();

async function checkWidth(page, stage) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(
    width <= page.viewportSize().width,
    `${stage} 页面宽度为 ${width}px`,
  );
  return width;
}

async function download(page, title, columns = true) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 90_000 }),
    button(page, '导出' + title).tap(),
  ]);
  assert.equal(file.suggestedFilename(), `VisionOps-${title}.csv`);
  assert.equal(await file.failure(), null);
  return parse(await readFile(await file.path()), { bom: true, columns });
}

function checkRow(row, index) {
  const [name, requirement, suggestion] = manifest[index];
  assert.equal(row.文件名, name);
  assert.equal(row.验收要求, requirement, name);
  assert.equal(row.复核结论, index === 1 ? '需要补拍' : '已确认可用', name);
  assert.equal(row.补拍备注, index === 1 ? suggestion : '', name);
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
    const input = page.locator('input[type=file][multiple]');
    await input.setInputFiles(paths.slice(0, 2));
    await page.getByText('2 张待复核', { exact: true }).first().waitFor();
    await button(page, '验收清单').tap();
    const dialog = page.getByRole('dialog');
    await dialog.locator('input[type=file]').setInputFiles({
      name: '设备验收清单.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    const apply = button(dialog, '应用清单');
    await apply.waitFor();
    const widths = [await checkWidth(page, '清单预览')];
    await apply.tap();
    await dialog.waitFor({ state: 'hidden' });

    await heading(page, 0);
    await button(page, '确认可用').tap();
    await button(page, '下一张待复核').tap();
    await heading(page, 1);
    await button(page, '标记补拍').tap();
    const note = page.getByRole('textbox', { name: /补拍备注/ });
    assert.equal(await note.inputValue(), '');
    await button(page, '填入补拍建议').tap();
    assert.equal(await note.inputValue(), manifest[1][2]);
    widths.push(await checkWidth(page, '缺件'));
    assert.equal(await button(page, '导出复核记录').count(), 0);
    const partial = await download(page, '部分补拍清单');
    assert.equal(partial.length, 1);
    checkRow(partial[0], 1);
    const progress = partial[0].本批复核进度;
    assert.match(progress, /缺件 1(?!\d)/);
    const differences = await download(page, '收图差异', false);
    assert.deepEqual(differences, [
      ['文件名', '收图状态', '验收要求'],
      [photos[2], '缺件', manifest[2][1]],
    ]);

    await input.setInputFiles(paths[2]);
    await heading(page, 2);
    assert.equal(await button(page, '导出复核记录').count(), 0);
    await button(page, '确认可用').tap();
    const report = await download(page, '复核记录');
    assert.equal(report.length, manifest.length);
    report.forEach(checkRow);
    widths.push(await checkWidth(page, '复核完成'));
    assert.deepEqual(errors, [], '检测到页面异常');
    assert.deepEqual(requests, [], '检测到外部网络请求');
    return {
      version: browser.version(),
      viewport: page.viewportSize(),
      touch: true,
      maxScrollWidth: Math.max(...widths),
      externalRequests: requests.length,
      partialProgress: progress,
      missing: differences[1][0],
      reviewed: report.length,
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
        '离线触屏模拟，验证清单导入、缺件与补拍交接、追加照片和整批复核导出。验收要求与复核结论仅用于测试。',
      html: basename(fileURLToPath(html)),
      sha256: createHash('sha256')
        .update(await readFile(html))
        .digest('hex'),
      sources: 'public/demo/field-cases/sources.json',
      photos,
      runs,
    },
    null,
    2,
  ),
);
