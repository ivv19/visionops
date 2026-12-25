// node scripts/benchmark-photo-engines.mjs [path/to/VisionOps.html]
// Requires Playwright and its three engines. PLAYWRIGHT_DIR can point to the
// installed playwright package, and CHROMIUM_BIN can override its Chromium.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const playwright = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_DIR || 'playwright',
);
const html = process.argv[2]
  ? pathToFileURL(process.argv[2])
  : new URL('../dist-pilot/VisionOps.html', import.meta.url);
const directory = new URL('../public/demo/field-cases/', import.meta.url);
const catalog = JSON.parse(
  await readFile(new URL('sources.json', directory), 'utf8'),
);
const photos = [...catalog.equipment, ...catalog.infrastructure].map(
  ({ file }) => file,
);
if (photos.length !== 8 || new Set(photos).size !== 8)
  throw new Error('预期 8 张不同的开放照片。');

async function metrics(page) {
  const fields = page.locator('.vb-metrics dd');
  await fields.first().waitFor();
  const [mean, dark, sharpness] = await fields.allTextContents();
  const meanLuma = parseFloat(mean);
  const darkPercent = parseFloat(dark);
  const blurScore = sharpness === '无法测量' ? null : Number(sharpness);
  if (![meanLuma, darkPercent, blurScore ?? 0].every(Number.isFinite)) {
    throw new Error('质检结果缺少有效数值。');
  }
  const hint = await page.locator('.vb-insight strong').innerText();
  return { meanLuma, darkPercent, blurScore, hint };
}

async function measureStripes(page, input) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 800;
    const context = canvas.getContext('2d');
    for (let x = 0; x < canvas.width; x += 16) {
      context.fillStyle = x % 32 ? '#eee' : '#111';
      context.fillRect(x, 0, 16, canvas.height);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await input.setInputFiles({
    name: 'stripes.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
  await page.getByRole('heading', { name: 'stripes.png' }).waitFor();
  const regions = [];
  for (const heightPercent of [1, 10]) {
    const name = heightPercent === 1 ? '框选区域' : '调整区域';
    await page.getByRole('button', { name, exact: true }).click();
    const form = page.getByRole('form', { name: '框选区域' });
    for (const [label, value] of Object.entries({
      左侧位置: 0,
      顶部位置: 0,
      宽度: 100,
      高度: heightPercent,
    })) {
      await form.getByLabel(label).fill(String(value));
    }
    await form.getByRole('button', { name: '测量区域' }).click();
    await page
      .getByText(`选中区域 · 左 0%、上 0%、宽 100%、高 ${heightPercent}%`, {
        exact: true,
      })
      .waitFor();
    regions.push({ heightPercent, ...(await metrics(page)) });
  }
  const [thin, wide] = regions;
  const passed =
    thin.blurScore === null &&
    thin.hint.includes('清晰度样本不足') &&
    wide.blurScore !== null &&
    !regions.some(({ hint }) => hint.includes('疑似模糊'));
  return { regions, passed };
}

async function measure(engine) {
  const executablePath =
    engine === 'chromium' ? process.env.CHROMIUM_BIN : undefined;
  const browser = await playwright[engine].launch({ executablePath });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(html.href);
    const input = page.locator('input[type=file]');
    await input.setInputFiles(
      photos.map((file) => fileURLToPath(new URL(file, directory))),
    );
    const results = {};
    for (const file of photos) {
      await page.locator('.vb-file').filter({ hasText: file }).click();
      await page.getByRole('heading', { name: file, exact: true }).waitFor();
      results[file] = await metrics(page);
    }
    const stripes = await measureStripes(page, input);
    return { engine, version: browser.version(), photos: results, stripes };
  } finally {
    await browser.close();
  }
}

const runs = [];
for (const engine of ['chromium', 'firefox', 'webkit'])
  runs.push(await measure(engine));
const differentHints = photos.filter(
  (file) => new Set(runs.map((run) => run.photos[file].hint)).size > 1,
);
console.log(
  JSON.stringify(
    {
      scope:
        '离线工作台导入 8 张开放照片，比较界面显示的指标与提示。无现场可用性标签，无法据此估计准确率。',
      sources: 'public/demo/field-cases/sources.json',
      control:
        '4000 × 800 PNG，交替宽 16 px 的 #111 与 #eee 竖条纹。测量顶部全宽 1% 和 10% 高度。',
      differentHints,
      runs,
    },
    null,
    2,
  ),
);
if (runs.some((run) => !run.stripes.passed)) process.exitCode = 1;
