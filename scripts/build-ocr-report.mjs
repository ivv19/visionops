// node scripts/build-ocr-report.mjs <output.html>
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const out = process.argv[2];
assert.ok(out && /\.html?$/i.test(out), '请指定输出 HTML 文件');
const source = new URL('../docs/ocr-holdout.json', import.meta.url);
const data = JSON.parse(
  (await readFile(source, 'utf8')).replace(/^\uFEFF/, ''),
);
const { photos, runs, sha256 } = data;
const engines = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' };
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const blank = (r) => !r.text.trim();
const incorrect = (r) => r.prefilled && !r.exact;
const spacing = (r) =>
  r.text !== r.expected &&
  r.text.replace(/\s+/gu, '') === r.expected.replace(/\s+/gu, '');
assert.match(sha256, /^[0-9a-f]{64}$/i);
assert.deepEqual(runs.map((r) => r.engine).sort(), Object.keys(engines).sort());
const cases = runs[0].results;
assert.ok(cases?.length, '没有逐行评估结果');
const files = photos.map((p) => p.file);
assert.equal(new Set(files).size, files.length);
for (const run of runs) {
  assert.ok(
    run.passed && run.results?.length === cases.length,
    run.engine + ' 缺少完整评估结果',
  );
  const { results } = run;
  for (const [i, r] of results.entries()) {
    const key = ({ file, field, region, expected }) => ({
      file,
      field,
      region,
      expected,
    });
    assert.deepEqual(key(r), key(cases[i]), run.engine + ' 选区顺序不一致');
    assert.ok(
      files.includes(r.file) &&
        typeof r.prefilled === 'boolean' &&
        typeof r.exact === 'boolean',
      r.file + ' 缺少记录',
    );
  }
  // The prefill decision belongs to the measured build. Never infer it from a score.
  const totals = {
    total: results.length,
    literalMatches: results.filter((r) => r.text === r.expected).length,
    exactMatches: results.filter((r) => r.exact).length,
    empty: results.filter(blank).length,
    prefilled: results.filter((r) => r.prefilled).length,
    incorrectPrefills: results.filter(incorrect).length,
  };
  for (const [key, count] of Object.entries(totals))
    assert.equal(run[key], count, run.engine + ' ' + key);
}

const images = [];
for (const p of photos) {
  assert.match(p.file, /^[\w.-]+\.jpe?g$/i);
  const bytes = await readFile(
    new URL('./ocr-holdout/' + p.file, import.meta.url),
  );
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    p.sha256.toLowerCase(),
    p.file,
  );
  images.push('data:image/jpeg;base64,' + bytes.toString('base64'));
}

function summary(r) {
  const pct = ((100 * r.exactMatches) / r.total).toFixed(1);
  return `<section>
  <h2>${engines[r.engine]} <small>${esc(r.version)}</small></h2>
  <div class="rate"><b>${pct}%</b> 规范化匹配 ${r.exactMatches} / ${r.total}</div>
  <div class="track"><div style="width:${pct}%"></div></div>
  <div class="stats">
    <span>逐字一致<b>${r.literalMatches}</b></span>
    <span>空结果<b>${r.empty}</b></span>
    <span>已预填<b>${r.prefilled}</b></span>
    <span>误填<b class="${r.incorrectPrefills ? 'bad' : ''}">${r.incorrectPrefills}</b></span>
  </div>
  <small class="spacing">预填中仅空格有差异 ${r.results.filter((line) => line.prefilled && spacing(line)).length} 条</small>
 </section>`;
}

function result(r, engine) {
  const status = blank(r)
    ? '空结果'
    : r.text === r.expected
      ? '逐字一致'
      : spacing(r) ? '仅空格差异' : r.exact
        ? '规范化匹配'
        : '未匹配';
  const flags = [
    !r.exact && 'miss',
    blank(r) && 'empty',
    r.prefilled && 'fill',
    incorrect(r) && 'wrong',
    spacing(r) && 'space',
    spacing(r) && r.prefilled && 'filled-space',
    r.exact && r.text !== r.expected && 'normalized',
  ]
    .filter(Boolean)
    .join(' ');
  return `<div class="result" data-flags="${flags}" data-engine="${engine}">
  <div class="cell-top">${engines[engine]} <span>置信分 ${r.confidence == null || r.confidence === '' ? '未提供' : esc(r.confidence)}</span></div>
  <code>${blank(r) ? '未读出文字' : esc(r.text)}</code>
  <div class="state"><span class="${r.text === r.expected ? 'good' : 'warn'}">${status}</span>
  <strong class="${incorrect(r) ? 'bad' : ''}">${incorrect(r) ? '误填' : r.prefilled ? '已预填' : '未预填'}</strong></div>
 </div>`;
}

function row(c, i) {
  const photo = files.indexOf(c.file);
  const { x, y, width, height } = c.region;
  assert.ok(
    x >= 0 &&
      y >= 0 &&
      width > 0 &&
      height > 0 &&
      x + width <= 1.000001 &&
      y + height <= 1.000001,
    '无效选区 ' + c.file,
  );
  return `<article data-photo="${photo}">
  <div class="truth">
    <div class="cell-top">${esc(c.field)} <small>${esc(c.file)}</small></div>
    <div class="crop"><canvas role="img" aria-label="${esc(c.file)} · ${esc(c.field)} 原图选区" data-box="${[x, y, width, height].join(',')}"></canvas></div>
    <div class="answer"><span>人工标注</span><code>${esc(c.expected)}</code></div>
  </div>
  ${runs.map((r) => result(r.results[i], r.engine)).join('')}
 </article>`;
}

function sourceInfo(p) {
  return `<section class="credit">
   <h3>${esc(p.file)} · ${esc(p.title)}</h3>
   <div>${esc(p.credit)} · ${esc(p.license)} · ${esc(p.changes)}</div>
   <p>来源 ${esc(p.sourceUrl)}</p><p>许可 ${esc(p.licenseUrl)}</p>
   <p>SHA-256 <code>${esc(p.sha256)}</code></p>
 </section>`;
}

function displayReport() {
  const controls = document.querySelector('form');
  const rows = Array.from(document.querySelectorAll('article'));
  const { sample, engine, status } = controls.elements;
  function filter() {
    let count = 0;
    for (const row of rows) {
      const selected = Array.from(row.querySelectorAll('.result')).filter(
        (el) => !engine.value || el.dataset.engine === engine.value,
      );
      row.hidden =
        Boolean(sample.value && sample.value !== row.dataset.photo) ||
        Boolean(
          status.value &&
          !selected.some((el) =>
            el.dataset.flags.split(' ').includes(status.value),
          ),
        );
      if (!row.hidden) count++;
    }
    document.querySelector('output').textContent =
      `${count} / ${rows.length} 行`;
    document.getElementById('empty').hidden = Boolean(count);
  }
  controls.addEventListener('change', filter);
  controls.addEventListener('reset', (event) => {
    event.preventDefault();
    for (const select of [sample, engine, status]) select.value = '';
    filter();
  });
  filter();

  // Decode one source at a time and retain only its selected pixel regions.
  async function previews() {
    const photos = document.querySelectorAll('script[type="image/jpeg"]');
    for (const [index, source] of photos.entries()) {
      const img = new Image();
      const crops = document.querySelectorAll(
        `article[data-photo="${index}"] canvas`,
      );
      try {
        img.src = source.textContent;
        await img.decode();
        const w = img.naturalWidth,
          h = img.naturalHeight;
        for (const canvas of crops) {
          const [x, y, width, height] = canvas.dataset.box
            .split(',')
            .map(Number);
          const left = Math.round(x * w),
            top = Math.round(y * h);
          const cw = Math.round((x + width) * w) - left,
            ch = Math.round((y + height) * h) - top;
          canvas.width = cw;
          canvas.height = ch;
          canvas.title = `原图 ${cw} × ${ch} 像素`;
          canvas
            .getContext('2d')
            .drawImage(img, left, top, cw, ch, 0, 0, cw, ch);
        }
      } catch {
        for (const canvas of crops) canvas.replaceWith('选区预览载入失败');
      } finally {
        img.removeAttribute('src');
        source.remove();
      }
    }
  }
  void previews();
}

const page = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>VisionOps · 设备文字识别评估</title>
<style>
:root{color-scheme:dark;--ink:#f1f1e9;--muted:#adbcb6;--line:#30413f;--mint:#9ce5ce;--panel:#172323;--bg:#111a1a}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Microsoft YaHei","PingFang SC",system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
main,header>div{max-width:1440px;margin:auto;padding:0 32px}
header{border-bottom:1px solid var(--line)}
header>div,.top,.cell-top,.state,.answer,.rate,h2{display:flex;align-items:center;justify-content:space-between;gap:8px}
header>div{min-height:60px;color:var(--mint)}
header b{font-size:21px;color:var(--ink)}
h1,h2,h3,p{margin:0}
.top{margin:24px 0 16px}
h1{font-size:26px}
h2{font-size:18px}
h3{font-size:16px}
small,.cell-top span,.state,.answer span,.stats,.rate{font-size:13px}
small,p,.cell-top span,.state,.answer span,.stats,.rate{font-weight:400;color:var(--muted)}
.good,summary,output,.rate b{color:var(--mint)}
.warn{color:#ffd083}
.bad,.stats b.bad{color:#ffa9a1}
code{font:16px/1.4 Consolas,monospace;white-space:pre-wrap}
.top code,.credit code,details p code{font-size:13px}
.overview{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid var(--line);background:var(--panel);border-radius:6px}
.overview section{padding:15px 20px}
.overview section+section,.result{border-left:1px solid var(--line)}
.rate{margin:9px 0 5px}
.rate b{font-size:26px}
.track{background:#354844;height:5px}
.track>div{background:var(--mint);height:100%}
.stats{display:flex;justify-content:space-between;gap:5px;margin-top:12px}
.stats b{display:block;color:var(--ink);font-size:17px}
.spacing{display:block;margin-top:5px;grid-column:1/-1}
details{border-bottom:1px solid var(--line);padding:10px 0}
summary{cursor:pointer;padding:5px 0}
details p{margin:6px 0;font-size:14px}
form{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px 0}
select,button{cursor:pointer;font:inherit;color:var(--ink);border:1px solid #4d6462;background:var(--panel);min-height:42px;padding:6px 12px;border-radius:5px}
:is(select,button,summary):focus-visible{outline:2px solid var(--mint);outline-offset:2px}
select:hover,button:hover{border-color:var(--mint)}
output{margin-left:auto}
article{display:grid;grid-template-columns:1.2fr repeat(3,1fr);border-top:1px solid var(--line);background:var(--panel)}
article[hidden]{display:none}
article:last-child{border-bottom:1px solid var(--line)}
article:hover{background:#1b2b29}
.truth,.result{padding:14px 16px;display:flex;flex-direction:column;gap:9px;justify-content:space-between}
.truth{background:#132020}
.crop{display:grid;place-items:center;height:50px;background:#0d1516}
canvas{display:block;width:100%;height:50px;object-fit:contain}
.answer{justify-content:flex-start;gap:12px}
.answer span{flex-shrink:0}
.answer code,.result code{font-weight:600}
.result[data-flags~="wrong"]{background:#382728;box-shadow:inset 3px 0 #ffa9a1}
#empty{padding:36px 0;text-align:center}
.credit{padding:16px 0;border-top:1px solid var(--line)}
.credit h3{margin-bottom:5px}
footer{padding:16px 0 48px}
@media(max-width:1000px){
main,header>div{padding:0 18px}
.overview section,.truth,.result{padding:12px}
article{grid-template-columns:repeat(3,1fr)}
.truth{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;align-items:center}
.crop{grid-area:1/1/3/2}
.result{border-top:1px solid var(--line)}
.result:nth-child(2){border-left:0}
.rate{flex-wrap:wrap}
.stats{font-size:12px}
}
@media(max-width:760px){
.top{align-items:flex-start;flex-direction:column;gap:3px;margin:16px 0}
h1{font-size:22px}
.overview,article{display:block}
.overview section+section,.result{border-top:1px solid var(--line);border-left:0}
.overview section{display:grid;grid-template-columns:1fr auto;gap:8px 12px;padding:12px}
h2{display:block}
h2 small{display:block}
.rate{margin:0;display:block;text-align:right}
.rate b{display:block;font-size:20px}
.track,.stats{grid-column:1/-1}
.stats{margin:0;font-size:13px}
.stats b{display:inline;font-size:14px;margin-left:5px}
form{display:grid;grid-template-columns:1fr 1fr;gap:8px}
select,button{font-size:14px;padding:5px}
output{grid-column:1/-1;margin:0}
article{margin-bottom:16px;border:1px solid var(--line)}
.truth{display:flex;align-items:stretch}
.result{display:grid;grid-template-columns:1fr auto;align-items:center;gap:3px 10px}
.cell-top{grid-column:1/-1}
.state{gap:9px;font-size:12px}
.result code{font-size:15px}
}
</style></head>
<body>
<header><div><b>VisionOps</b><span>离线评估存档</span></div></header>
<main>
<div class="top"><div><h1>设备文字识别评估</h1>
<p>${photos.length} 张独立样片 · 每个引擎识别 ${cases.length} 个单行选区</p></div>
<small>受测版本 <code>${sha256.slice(0, 12)}</code></small></div>
<div class="overview">${runs.map(summary).join('')}</div>
<details><summary>统计口径与受测版本</summary>
<p>逐字一致要求字符、大小写和空白完全相同。规范化匹配先按 NFKC 规范化，再移除全部空白并忽略大小写。空结果计入总数。</p>
<p>预填状态来自受测版本当时的实际记录。已预填且规范化后仍未匹配的结果计为误填。置信分由识别引擎提供。结果只代表本组样片。</p>
<p>受测文件 ${esc(data.html)} · SHA-256 <code>${sha256}</code></p>
${runs.map((r) => `<p>${engines[r.engine]} ${esc(r.version)} · 视口 ${esc(r.viewport.width)} × ${esc(r.viewport.height)} · 外部请求 ${esc(r.externalRequests)} 次</p>`).join('')}
</details>
<form aria-label="筛选识别结果">
<select name="status" aria-label="结果状态">
<option value="">全部结果</option><option value="wrong">误填</option>
<option value="empty">空结果</option><option value="miss">未匹配</option>
<option value="fill">已预填</option><option value="normalized">仅规范化匹配</option>
<option value="space">仅空格差异</option><option value="filled-space">预填空格差异</option></select>
<select name="engine" aria-label="筛选引擎"><option value="">任一引擎符合</option>${runs.map((r) => `<option value="${r.engine}">${engines[r.engine]} 符合</option>`).join('')}</select>
<select name="sample" aria-label="样片"><option value="">全部样片</option>${files.map((f, i) => `<option value="${i}">${esc(f)}</option>`).join('')}</select>
<button type="reset">清除筛选</button><output aria-live="polite"></output>
</form>
<p id="empty" hidden>当前筛选条件下没有记录。</p>
<div id="readings">${cases.map(row).join('')}</div>
<footer><details><summary>样片来源、作者与许可</summary>${photos.map(sourceInfo).join('')}</details></footer>
</main>
${images.map((img) => `<script type="image/jpeg">${img}</script>`).join('\n')}
<script>(${displayReport.toString()})();</script>
</body></html>`;
await writeFile(out, page, 'utf8');
