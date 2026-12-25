// node scripts/verify-trials.mjs [path/to/VisionOps.html]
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
const sources = 'public/demo/field-cases/sources.json';
const catalog = JSON.parse(
  await readFile(new URL('../' + sources, import.meta.url), 'utf8'),
);
const warehouse = ['仓库夜间入口.png', '仓库通道.webp', '夜间装卸区.webp'].map(
  (name) => ({ name }),
);
const trials = [
  ['夜间仓储', warehouse],
  ['设备铭牌与仪表', catalog.equipment],
  ['户外设施巡检', catalog.infrastructure],
  ['砌体外观验收', catalog.masonry],
];
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function checkWidth(page, state) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(
    width <= page.viewportSize().width,
    `${state} 页面宽度为 ${width}px`,
  );
  return width;
}

async function checkSource(page, photo, activate) {
  const details = page.locator('.vb-source');
  await activate(details.getByText('照片来源与许可', { exact: true }));
  const source = details.getByRole('link', {
    name: '原图：' + photo.title,
    exact: true,
  });
  const license = details.getByRole('link', {
    name: photo.license,
    exact: true,
  });
  for (const [link, url] of [
    [source, photo.sourceUrl],
    [license, photo.licenseUrl],
  ]) {
    await link.waitFor();
    assert.match(url, /^https:\/\//);
    assert.equal(await link.getAttribute('href'), url, photo.name);
  }
  assert.ok((await details.innerText()).includes(photo.credit), photo.name);
}

async function checkCsv(page, activate, title, report, expected) {
  const filename = `VisionOps-${title}-${report}.csv`;
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90_000 }),
    activate(button(page, '导出' + report)),
  ]);
  assert.equal(download.suggestedFilename(), filename);
  assert.equal(await download.failure(), null);
  const rows = parse(await readFile(await download.path()), {
    columns: true,
    bom: true,
  });
  assert.equal(rows.length, expected.length, filename);
  for (const [index, row] of rows.entries()) {
    for (const [key, value] of Object.entries(expected[index]))
      assert.equal(row[key], value, `${filename} 第 ${index + 1} 条的${key}`);
  }
  return { filename, rows: rows.length };
}

async function checkTrial(page, activate, [title, photos]) {
  assert.ok(photos?.length, `${title} 缺少照片`);
  await activate(button(page, '试用样例'));
  const dialog = page.getByRole('dialog', { name: '选择试用案例' });
  await dialog.waitFor();
  await checkWidth(page, '选择试用案例');
  await activate(dialog.getByRole('button', { name: title }));
  await dialog.waitFor({ state: 'hidden' });
  const count = photos.length;
  await page
    .locator('.vb-queue-foot')
    .getByText(`${count} 张待复核`, { exact: true })
    .waitFor();
  assert.deepEqual(
    await page.locator('.vb-file strong').allTextContents(),
    photos.map(({ name }) => name),
  );

  const tasks = [];
  const rows = [];
  let maxScrollWidth = 0;
  for (const [index, photo] of photos.entries()) {
    if (index) await activate(button(page, '下一张待复核'));
    const name = photo.name;
    await page.getByRole('heading', { name, exact: true }).waitFor();
    await page
      .getByRole('img', { name: '原始照片' })
      .evaluate((image) => image.decode());
    const task = page.locator('.vb-task');
    await task.waitFor();
    const guide = (await task.innerText()).trim();
    assert.ok(guide && !tasks.includes(guide), `${name} 指引为空或重复`);
    tasks.push(guide);
    if (photos !== warehouse) await checkSource(page, photo, activate);
    let note = '';
    if (!index) {
      await activate(button(page, '标记补拍'));
      const input = page.getByRole('textbox', { name: /补拍备注/ });
      assert.equal(await input.inputValue(), '');
      await activate(button(page, '填入补拍建议'));
      note = await input.inputValue();
      assert.ok(note.trim().length >= 8, `${name} 未填入具体补拍建议`);
    } else {
      await activate(button(page, '确认可用'));
    }
    maxScrollWidth = Math.max(maxScrollWidth, await checkWidth(page, name));
    rows.push({
      队列序号: String(index + 1),
      文件名: name,
      复核结论: index ? '已确认可用' : '需要补拍',
      补拍备注: note,
      测量范围: '整张原图',
      本批复核进度: `已复核 ${count}/${count}`,
    });
  }
  const csv = [
    await checkCsv(page, activate, title, '复核记录', rows),
    await checkCsv(page, activate, title, '补拍清单', [rows[0]]),
  ];
  return {
    title,
    photos: count,
    guides: tasks.length,
    sourcePairs: photos === warehouse ? 0 : count,
    suggestion: rows[0].补拍备注,
    maxScrollWidth,
    csv,
  };
}

async function verify(engine) {
  const touch = engine === 'webkit';
  const browser = await playwright[engine].launch({
    executablePath: touch ? undefined : process.env.CHROMIUM_BIN,
  });
  try {
    const page = await browser.newPage({
      offline: true,
      acceptDownloads: true,
      ...(touch
        ? { viewport: { width: 390, height: 844 }, hasTouch: true }
        : {}),
    });
    const activate = (control) => (touch ? control.tap() : control.click());
    const errors = [];
    const requests = [];
    const confirmations = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.context().on('request', (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    page.on('dialog', async (dialog) => {
      if (
        dialog.type() === 'confirm' &&
        dialog.message().includes('切换案例')
      ) {
        confirmations.push(dialog.message());
        await dialog.accept();
      } else {
        errors.push(dialog.message());
        await dialog.dismiss();
      }
    });
    await page.goto(html.href);
    const cases = [];
    for (const [index, trial] of trials.entries()) {
      cases.push(await checkTrial(page, activate, trial));
      assert.equal(confirmations.length, index, trial[0] + ' 切换确认次数异常');
      assert.deepEqual(errors, [], '检测到页面异常');
      assert.deepEqual(requests, [], '检测到外部网络请求');
    }
    assert.equal(
      new Set(cases.map(({ suggestion }) => suggestion)).size,
      cases.length,
      '各案例的首张照片应有独立的补拍建议',
    );
    return {
      version: browser.version(),
      viewport: page.viewportSize(),
      touch,
      confirmedSwitches: confirmations.length,
      externalRequests: requests.length,
      cases,
    };
  } finally {
    await browser.close();
  }
}

const runs = [];
for (const engine of ['chromium', 'webkit']) {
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
        '离线逐张验证四组试用案例。首张标记补拍，其余确认可用，验证指引、来源、建议与下载内容。复核选择仅用于测试。',
      html: basename(fileURLToPath(html)),
      sha256: createHash('sha256')
        .update(await readFile(html))
        .digest('hex'),
      sources,
      runs,
    },
    null,
    2,
  ),
);
