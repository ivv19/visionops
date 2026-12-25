// node scripts/verify-unreadable.mjs [path/to/VisionOps.html]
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
const photos = ['equipment-01.webp', 'equipment-02.webp'];
const benchmark = 'scripts/benchmark-ocr-lines.json';
const lines = JSON.parse(
  await readFile(new URL('../' + benchmark, import.meta.url), 'utf8'),
);
const line = lines.find(
  ({ file, field }) => file === photos[1] && field === '电压数值',
);
assert.ok(line, '缺少第二张照片的电压数值选区');
const values = ['x', 'y', 'width', 'height'].map((key) =>
  Number((line.region[key] * 100).toFixed(2)),
);
const range = ['左', '上', '宽', '高']
  .map((name, i) => `${name} ${values[i]}%`)
  .join('、');
const field = '电压';
const note = '正对铭牌拍清电压整行';
const progress = '已复核 2/2';
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function checkWidth(page, stage) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(
    width <= page.viewportSize().width,
    `${stage} 页面宽度为 ${width}px`,
  );
  return width;
}

async function download(page, control, filename) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 90_000 }),
    control.tap(),
  ]);
  assert.equal(file.suggestedFilename(), filename);
  assert.equal(await file.failure(), null);
  return readFile(await file.path());
}

async function checkCsv(page) {
  const filename = 'VisionOps-补拍清单.csv';
  const bytes = await download(page, button(page, '导出补拍清单'), filename);
  const rows = parse(bytes, { bom: true, columns: true });
  assert.equal(rows.length, 1, '仅第二张照片需要补拍');
  const [row] = rows;
  assert.equal(row.队列序号, '2');
  assert.equal(row.文件名, photos[1]);
  assert.equal(row.复核结论, '需要补拍');
  assert.equal(row.补拍备注, note);
  assert.equal(row.测量范围, range, '补拍清单应保留原识别选区');
  assert.equal(row.本批复核进度, progress);
  return {
    filename,
    rows: rows.length,
    file: row.文件名,
    note,
    range,
    progress,
  };
}

async function checkCard(page) {
  await button(page, '图文补拍单').tap();
  const dialog = page.getByRole('dialog', { name: '图文补拍单' });
  await dialog.getByText(progress, { exact: true }).waitFor();
  assert.equal(await dialog.getByRole('article').count(), 1);
  const card = dialog.getByRole('article', { name: '补拍 ' + photos[1] });
  await card.getByText(photos[1], { exact: true }).waitFor();
  await card.getByText(note, { exact: true }).waitFor();
  await card.getByText('测量范围 · ' + range, { exact: true }).waitFor();
  const toggle = dialog.getByRole('checkbox', { name: '附上缩略图' });
  assert.equal(await toggle.isChecked(), false);
  assert.equal(await card.locator('img').count(), 0);
  await toggle.tap();
  await card.getByRole('img', { name: '队列第 2 张原图缩略图' }).waitFor();
  const filename = 'VisionOps-补拍单-02.png';
  const link = card.getByRole('link', { name: '下载图片' });
  const bytes = await download(page, link, filename);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const pixels = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, width, height);
    let dark = 0;
    let amber = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      if (r + g + b < 300 && data[i + 3] === 255) dark++;
      if (r === 255 && g === 189 && b === 53) amber++;
    }
    return { width, height, dark, amber };
  }, bytes.toString('base64'));
  assert.equal(pixels.width, 960);
  assert.ok(pixels.dark > 100_000, '缺少低照度铭牌缩略图');
  assert.ok(pixels.amber > 1000, '缺少选区边框');
  return { filename, bytes: bytes.length, ...pixels };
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
        photos.map((name) => fileURLToPath(new URL(name, directory))),
      );
    await page.getByText('2 张待复核', { exact: true }).first().waitFor();
    await page.getByRole('heading', { name: photos[0], exact: true }).waitFor();
    await button(page, '确认可用').tap();
    await button(page, '下一张待复核').tap();
    await page.getByRole('heading', { name: photos[1], exact: true }).waitFor();
    await button(page, '识别文字').tap();
    const inputs = page.locator('.vb-region-fields input');
    for (const [index, value] of values.entries()) {
      await inputs.nth(index).fill(String(value));
    }
    await button(page, '识别选中单行').tap();
    const dialog = page.getByRole('dialog');
    const result = dialog.locator('.vo-ocr-result');
    await result.waitFor({ state: 'visible', timeout: 120_000 });
    const warning = await result.getAttribute('data-error');
    assert.ok(!warning, warning || '识别引擎异常');
    const candidate = await result.getAttribute('data-text');
    const score = await result.getAttribute('data-confidence');
    assert.notEqual(candidate, null);
    assert.ok(score && Number(score) >= 0 && Number(score) <= 100);
    const widths = [await checkWidth(page, '识别结果')];
    await dialog.getByRole('textbox', { name: /字段名称/ }).fill(field);
    await button(dialog, '看不清，需补拍').tap();
    const request = dialog.getByRole('textbox', { name: /补拍要求/ });
    const suggested = await request.inputValue();
    assert.ok(suggested.includes(field), '补拍要求应包含字段名称');
    await request.fill(note);
    widths.push(await checkWidth(page, '填写补拍要求'));
    await button(dialog, '确认标记补拍').tap();
    await dialog.waitFor({ state: 'hidden' });
    const csv = await checkCsv(page);
    const readingExports = await button(page, '导出读数表').count();
    assert.equal(readingExports, 0, '未确认的读数不得导出');
    widths.push(await checkWidth(page, '补拍清单'));
    const png = await checkCard(page);
    widths.push(await checkWidth(page, '图文补拍单'));
    assert.deepEqual(errors, [], '检测到页面异常');
    assert.deepEqual(requests, [], '检测到外部网络请求');
    return {
      version: browser.version(),
      viewport: page.viewportSize(),
      touch: true,
      maxScrollWidth: Math.max(...widths),
      externalRequests: requests.length,
      field,
      candidate,
      confidence: Number(score),
      suggested,
      readingExports,
      csv,
      png,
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
        '离线触屏模拟，验证识别选区转为补拍任务、修改补拍要求和导出带框缩略图。补拍决定用于流程演练，不代表样片实际无法辨认。',
      html: basename(fileURLToPath(html)),
      sha256: createHash('sha256')
        .update(await readFile(html))
        .digest('hex'),
      sources: 'public/demo/field-cases/sources.json',
      photos,
      benchmark,
      region: line.region,
      runs,
    },
    null,
    2,
  ),
);
