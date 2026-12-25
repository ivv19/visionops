// node scripts/verify-handover.mjs [path/to/VisionOps.html]
// PLAYWRIGHT_DIR may point to an external playwright package. CHROMIUM_BIN
// overrides the Chromium executable. Downloads live only in the test context.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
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
const photos = [1, 2, 3, 4].map((i) => `equipment-0${i}.webp`);
const notes = [
  '',
  '补拍铭牌,看清"编号"\n请打开补光灯',
  '对焦表盘刻度后补拍',
  '',
];
const region = '左 15%、上 38%、宽 80%、高 27%';
const partial = '部分清单 · 已复核 2/4 · 2 张待复核';
const complete = '已复核 4/4';
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function download(page, control, filename) {
  const timeout = 90_000;
  await control.waitFor({ timeout });
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout }),
    control.click({ timeout }),
  ]);
  assert.equal(file.suggestedFilename(), filename);
  assert.equal(await file.failure(), null);
  return readFile(await file.path());
}

async function verifyCsv(page, title, expected, progress) {
  const filename = `VisionOps-${title}.csv`;
  const data = await download(page, button(page, '导出' + title), filename);
  const rows = parse(data, { bom: true, columns: true });
  assert.deepEqual(
    rows,
    expected.map((row) => ({ ...row, 本批复核进度: progress })),
    filename,
  );
  return { filename, rows: rows.length, progress };
}

async function verifyPng(page, container, name, filename) {
  const link = container.getByRole('link', { name, exact: true });
  const data = await download(page, link, filename);
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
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
    let brightness = 0;
    let dark = 0;
    let amber = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      brightness += (r + g + b) / 3;
      if (r + g + b < 300 && data[i + 3] === 255) dark++;
      // The measurement frame uses #ffbd35, distinct from the note border.
      if (r === 255 && g === 189 && b === 53) amber++;
    }
    return {
      width,
      height,
      brightness: brightness / (width * height),
      dark,
      amber,
    };
  }, data.toString('base64'));
  return { filename, bytes: data.length, ...pixels };
}

async function verifyCards(page) {
  await button(page, '图文补拍单').click();
  const dialog = page.getByRole('dialog', { name: '图文补拍单' });
  await dialog.getByText(complete, { exact: true }).waitFor();
  const tasks = dialog.getByRole('article');
  assert.equal(await tasks.count(), 2);
  const task = dialog.getByRole('article', { name: '补拍 ' + photos[1] });
  await task.getByText(notes[1], { exact: true }).waitFor();
  await task.getByText('测量范围 · ' + region, { exact: true }).waitFor();
  const toggle = dialog.getByRole('checkbox', { name: '附上缩略图' });
  assert.equal(await toggle.isChecked(), false);
  assert.equal(await dialog.locator('img').count(), 0);
  const card = () =>
    verifyPng(page, task, '下载图片', 'VisionOps-补拍单-02.png');
  const textOnly = await card();
  assert.equal(textOnly.width, 960);
  assert.equal(textOnly.amber, 0);
  assert.ok(textOnly.dark > 1000, '文字任务卡为空');
  assert.ok(
    textOnly.dark < textOnly.width * textOnly.height * 0.2,
    '文字任务卡混入深色照片',
  );

  await toggle.check();
  await task.getByRole('img', { name: '队列第 2 张原图缩略图' }).waitFor();
  const withImage = await card();
  assert.equal(withImage.width, textOnly.width);
  assert.ok(withImage.height > textOnly.height, '带图任务卡缺少缩略图空间');
  assert.ok(withImage.dark > textOnly.dark + 100_000, '缺少低照度铭牌照片');
  assert.ok(withImage.amber > 1000, '缺少测量区域边框');
  await button(dialog, '关闭补拍单').click();
  return { textOnly, withImage };
}

async function review(page, index) {
  const file = photos[index];
  await page.getByRole('heading', { name: file, exact: true }).waitFor();
  if (index === 1) {
    await button(page, '提亮').click();
    await button(page, '框选区域').click();
    const form = page.getByRole('form', { name: '框选区域' });
    const values = { 左侧位置: 15, 顶部位置: 38, 宽度: 80, 高度: 27 };
    for (const [label, value] of Object.entries(values))
      await form.getByLabel(label).fill(String(value));
    await button(form, '测量区域').click();
    await page.getByText('选中区域 · ' + region, { exact: true }).waitFor();
  }
  const [mean, dark, sharpness] = await page
    .locator('.vb-metrics dd')
    .allTextContents();
  assert.match(mean, /^\d+\.\d\s*\/\s*255$/);
  assert.match(dark, /^\d+\.\d%$/);
  assert.match(sharpness, /^\d+\.\d$/);
  const hint = await page.locator('.vb-insight strong').innerText();
  const note = notes[index];
  await button(page, note ? '标记补拍' : '确认可用').click();
  if (note) await page.getByRole('textbox', { name: /补拍备注/ }).fill(note);
  return {
    队列序号: String(index + 1),
    文件名: file,
    复核结论: note ? '需要补拍' : '已确认可用',
    算法提示: hint === '未触发质检提示' ? '' : hint,
    补拍备注: note,
    平均亮度: mean.split('/')[0].trim(),
    '暗像素占比 (%)': dark.replace('%', ''),
    清晰度指标: sharpness,
    测量范围: index === 1 ? region : '整张原图',
  };
}

async function verifySameNames(page) {
  await page.reload();
  const name = 'IMG_001.webp';
  const files = [];
  for (const file of photos.slice(0, 2)) {
    files.push({
      name,
      mimeType: 'image/webp',
      buffer: await readFile(new URL(file, directory)),
    });
  }
  await page.locator('input[type=file]').setInputFiles(files);
  const unresolved = button(page, '2 张同名照片待区分');
  await unresolved.waitFor();
  const label = page.getByLabel('交接标识');
  await label.fill('东区 2 号泵');
  await button(page, '确认可用').click();
  await button(page, '下一张待复核').click();
  await label.fill('东区 ２ 号泵');
  await unresolved.waitFor();
  await label.fill('西区 1 号泵');
  assert.equal(await unresolved.count(), 0);
  await button(page, '标记补拍').click();
  await page
    .getByRole('textbox', { name: /补拍备注/ })
    .fill('请补光并正对拍清型号整行');
  const data = await download(
    page,
    button(page, '导出补拍清单'),
    'VisionOps-补拍清单.csv',
  );
  const rows = parse(data, { bom: true, columns: true });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].文件名, name);
  assert.equal(rows[0].队列序号, '2');
  assert.equal(rows[0].交接标识, '西区 1 号泵');
  assert.equal(rows[0].本批复核进度, '已复核 2/2');
  const enhanced = await verifyPng(
    page,
    page,
    '下载增强图',
    'IMG_001-02-增强.png',
  );
  await button(page, '图文补拍单').click();
  const dialog = page.getByRole('dialog', { name: '图文补拍单' });
  const content = await dialog.innerText();
  assert.ok(content.includes(rows[0].交接标识) && !content.includes('东区'));
  assert.equal(await dialog.getByRole('article').count(), 1);
  assert.equal(await dialog.locator('img').count(), 0);
  return {
    name,
    count: files.length,
    retake: rows[0].队列序号,
    identifier: rows[0].交接标识,
    enhanced: enhanced.filename,
  };
}

async function verify(engine) {
  const executablePath =
    engine === 'chromium' ? process.env.CHROMIUM_BIN : undefined;
  const browser = await playwright[engine].launch({ executablePath });
  try {
    const page = await browser.newPage({
      offline: true,
      acceptDownloads: true,
      ...(engine === 'webkit'
        ? { viewport: { width: 390, height: 844 }, hasTouch: true }
        : {}),
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (/^https?:/.test(request.url())) errors.push(request.url());
    });
    await page.goto(html.href);
    await page
      .locator('input[type=file]')
      .setInputFiles(
        photos.map((file) => fileURLToPath(new URL(file, directory))),
      );
    await page.getByText('4 张待复核', { exact: true }).first().waitFor();
    const rows = [];
    const retakes = () => rows.filter((row) => row.复核结论 === '需要补拍');
    const csv = [];
    let enhanced;
    for (const index of photos.keys()) {
      if (index) await button(page, '下一张待复核').click();
      rows.push(await review(page, index));
      if (index === 1) {
        assert.equal(await button(page, '导出复核记录').count(), 0);
        csv.push(await verifyCsv(page, '部分补拍清单', retakes(), partial));
        enhanced = await verifyPng(
          page,
          page,
          '下载增强图',
          'equipment-02-增强.png',
        );
        assert.equal(enhanced.width, 960);
        assert.equal(enhanced.height, 720);
        assert.ok(
          enhanced.brightness > 30 && enhanced.brightness < 255,
          '提亮结果异常',
        );
      }
    }
    csv.push(await verifyCsv(page, '补拍清单', retakes(), complete));
    csv.push(await verifyCsv(page, '复核记录', rows, complete));
    const cards = await verifyCards(page);
    const sameNames = await verifySameNames(page);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, [], '检测到页面异常或外部网络请求');
    return {
      version: browser.version(),
      viewport: page.viewportSize(),
      csv,
      enhanced,
      cards,
      sameNames,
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
        '离线浏览器工程验收，使用开放图库照片和虚构的交接标识。WebKit 使用触屏视口。仅验证文件与流程，未测量现场收益。',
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
