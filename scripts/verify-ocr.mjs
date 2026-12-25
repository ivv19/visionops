// node scripts/verify-ocr.mjs [path/to/VisionOps.html] [--holdout]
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
const holdout = process.argv.includes('--holdout');
const filename = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const html = filename
  ? pathToFileURL(filename)
  : new URL('../dist-pilot/VisionOps.html', import.meta.url);
const directory = new URL(
  holdout ? './ocr-holdout/' : '../public/demo/field-cases/',
  import.meta.url,
);
const sources = holdout
  ? ['scripts/ocr-holdout/plates.json', 'scripts/ocr-holdout/meters.json']
  : 'public/demo/field-cases/sources.json';
const benchmark = holdout ? sources : 'scripts/benchmark-ocr-lines.json';
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const read = (path) => readFile(new URL('../' + path, import.meta.url));
const fixture = Array.isArray(benchmark)
  ? await Promise.all(benchmark.map(read))
  : await read(benchmark);
const catalog = Array.isArray(fixture)
  ? fixture.flatMap((bytes) => JSON.parse(bytes.toString('utf8')))
  : Object.values(JSON.parse(await read(sources))).flat();
const cases = holdout
  ? catalog.flatMap(({ file, lines }) =>
      lines.map((line) => ({ ...line, file })),
    )
  : JSON.parse(fixture.toString('utf8'));
assert.ok(Array.isArray(cases) && cases.length, 'OCR 测试区域为空');
const files = [...new Set(cases.map(({ file }) => file))];
const photos = [];
for (const file of files) {
  const source = catalog.find((item) => item.file === file);
  assert.ok(
    source?.sourceUrl && source.credit && source.license,
    file + ' 缺少来源',
  );
  const hash = sha256(await readFile(new URL(file, directory)));
  if (holdout || source.sha256)
    assert.equal(hash, source.sha256?.toLowerCase(), file);
  if (holdout) {
    assert.ok(source.imageUrl && source.licenseUrl && source.lines.length);
    assert.ok(
      !photos.some((photo) => photo.sha256 === hash),
      '重复文件 ' + file,
    );
  }
  const { lines, ...metadata } = source;
  photos.push({ ...metadata, sha256: hash });
}
if (holdout) {
  assert.equal(photos.length, catalog.length);
  const known = JSON.parse(await read('public/demo/field-cases/sources.json'));
  const previous = Object.values(known).flat();
  for (const photo of photos)
    assert.ok(
      !previous.some((p) => p.sourceUrl === photo.sourceUrl),
      '来源与试用样例重复',
    );
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const normalize = (value) =>
  value.normalize('NFKC').replace(/\s+/gu, '').toUpperCase();

async function checkWidth(page, stage) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(
    width <= page.viewportSize().width,
    `${stage} 页面宽度为 ${width}px`,
  );
  return width;
}

async function recognize(page, line) {
  const { file, region, expected } = line;
  assert.ok(normalize(expected), file + ' 缺少标注文本');
  await page.locator('.vb-file').filter({ hasText: file }).tap();
  await page.getByRole('heading', { name: file, exact: true }).waitFor();
  await page.getByRole('button', { name: /^(框选区域|调整区域)$/ }).tap();
  const inputs = page.locator('.vb-region-fields input');
  const values = [region.x, region.y, region.width, region.height];
  for (const [index, value] of values.entries()) {
    await inputs.nth(index).fill(String(Number((value * 100).toFixed(2))));
  }
  await button(page, '测量区域').tap();
  await button(page, '识别文字').tap();
  const result = page.getByRole('dialog').locator('.vo-ocr-result');
  await result.waitFor({ state: 'visible', timeout: 120_000 });
  const text = await result.getAttribute('data-text');
  const confidence = await result.getAttribute('data-confidence');
  const warning = await result.getAttribute('data-error');
  const noContrast = warning === '选区对比度不足';
  assert.ok(!warning || noContrast, file + ' / ' + line.field + ' ' + warning);
  assert.ok(
    noContrast || (confidence && Number.isFinite(Number(confidence))),
    '识别引擎未返回分数',
  );
  assert.notEqual(text, null, '未提供 data-text');
  assert.notEqual(confidence, null, '未提供 data-confidence');
  const prefilled = await page
    .getByRole('dialog')
    .getByRole('textbox', { name: '核对读数' })
    .inputValue();
  assert.equal(
    prefilled,
    Number(confidence) >= 85 ? text : '',
    '预填门槛与界面不一致',
  );
  return {
    ...line,
    ...(warning ? { warning } : {}),
    prefilled: Boolean(prefilled),
    text,
    confidence,
    exact: normalize(text) === normalize(expected),
  };
}

async function confirmAndExport(page, dialog, file) {
  const field = '手工核对值';
  const value = 'TEST-007';
  await dialog.getByRole('textbox', { name: /字段名称/ }).fill(field);
  await dialog.getByRole('textbox', { name: /核对读数/ }).fill(value);
  await button(dialog, '确认读数').tap();
  await dialog.waitFor({ state: 'hidden' });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90_000 }),
    button(page, '导出读数表').tap(),
  ]);
  const filename = 'VisionOps-读数表.csv';
  assert.equal(download.suggestedFilename(), filename);
  assert.equal(await download.failure(), null);
  const rows = parse(await readFile(await download.path()), {
    bom: true,
    columns: true,
  });
  assert.equal(rows.length, 1, '只应导出最后一条人工确认的读数');
  assert.equal(rows[0].文件名, file);
  assert.equal(rows[0].字段名称, field);
  assert.equal(rows[0].确认读数, value);
  return { filename, rows: rows.length, file, field, value };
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
    await page.goto(html.href, { timeout: 120_000 });
    await page
      .locator('input[type=file][multiple]')
      .setInputFiles(
        files.map((file) => fileURLToPath(new URL(file, directory))),
      );
    const pending = page
      .locator('.vb-queue-foot')
      .getByText(`${files.length} 张待复核`, { exact: true });
    await pending.waitFor();
    const dialog = page.getByRole('dialog');
    const exportButton = page
      .locator('button')
      .filter({ hasText: '导出读数表' });
    const widths = [await checkWidth(page, '导入照片')];
    const results = [];
    for (const [index, line] of cases.entries()) {
      assert.equal(await exportButton.count(), 0, '未确认读数时出现导出入口');
      results.push(await recognize(page, line));
      widths.push(await checkWidth(page, line.file + ' ' + line.field));
      assert.equal(await exportButton.count(), 0, '识别结果未经确认就可导出');
      if (index < cases.length - 1) {
        await button(dialog, '关闭文字识别').tap();
        await dialog.waitFor({ state: 'hidden' });
      }
    }
    const csv = await confirmAndExport(page, dialog, cases.at(-1).file);
    assert.ok(
      await pending.isVisible(),
      '文字识别或确认读数改变了照片复核状态',
    );
    assert.equal(await button(page, '已确认可用').count(), 0);
    widths.push(await checkWidth(page, '导出读数表'));
    assert.deepEqual(errors, [], '检测到页面异常');
    assert.deepEqual(requests, [], '检测到外部网络请求');
    const failures = results.filter((line) => !line.exact);
    return {
      version: browser.version(),
      viewport: page.viewportSize(),
      touch: true,
      maxScrollWidth: Math.max(...widths),
      externalRequests: requests.length,
      total: results.length,
      prefilled: results.filter((line) => line.prefilled).length,
      incorrectPrefills: failures.filter((line) => line.prefilled).length,
      literalMatches: results.filter((line) => line.text === line.expected)
        .length,
      exactMatches: results.length - failures.length,
      empty: results.filter((line) => !normalize(line.text)).length,
      failures,
      results,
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
        '离线触屏模拟，按标注区域逐行识别。NFKC 规范化后移除空白并忽略大小写，空结果计入总数。通过标记仅表示流程验收通过，识别统计仅适用于这些样片。人工修改值仅用于验证导出。',
      html: basename(fileURLToPath(html)),
      dataset: holdout ? 'holdout' : 'development',
      sha256: sha256(await readFile(html)),
      sources,
      photos,
      benchmark,
      benchmarkSha256: Array.isArray(fixture)
        ? fixture.map(sha256)
        : sha256(fixture),
      runs,
    },
    null,
    2,
  ),
);
