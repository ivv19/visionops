import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const workbench = process.argv.includes('--workbench');
const fileName = workbench ? 'VisionOps.html' : 'VisionOps-Recorder.html';
const assets = {};
if (workbench) {
  const catalog = 'demo/field-cases/sources.json';
  const sources = JSON.parse(
    await readFile(resolve(root, 'public', catalog), 'utf8'),
  );
  const photos = [
    ...sources.equipment,
    ...sources.infrastructure,
    ...sources.masonry,
  ].map(({ file }) => {
    if (
      !/^(?:(?:equipment|infrastructure)-\d+\.webp|masonry-\d+\.jpg)$/.test(
        file,
      )
    )
      throw new Error('Invalid catalog filename');
    return 'demo/field-cases/' + file;
  });
  const types = {
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
  };
  for (const path of [
    'favicon.svg',
    'demo/warehouse-original.png',
    'demo/warehouse-enhanced.png',
    'demo/depth-aisle.webp',
    'demo/lowlight-dock.webp',
    catalog,
    ...photos,
    'benchmark/photo-quality.json',
    'benchmark/photo-quality-real.json',
    'benchmark/photo-quality-regions.json',
    'benchmark/photo-quality-engines.json',
  ]) {
    assets[path] = [
      types[extname(path)],
      await readFile(resolve(root, 'public', path), 'base64'),
    ];
  }
}
const result = await build({
  root,
  configFile: false,
  plugins: workbench
    ? [
        react(),
        {
          name: 'inline-workbench-downloads',
          enforce: 'pre',
          transform(code, id) {
            if (id.endsWith('/PortfolioMethod.tsx'))
              return code.replaceAll('?url&no-inline', '?url&inline');
          },
        },
      ]
    : [],
  resolve: { alias: { 'csv-parse/sync': 'csv-parse/browser/esm/sync' } },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  esbuild: { jsx: 'automatic' },
  build: {
    write: false,
    lib: {
      entry: resolve(root, workbench ? 'src/main.tsx' : 'src/pilot/main.tsx'),
      formats: ['iife'],
      name: workbench ? 'VisionOps' : 'VisionOpsRecorder',
    },
  },
});
const files = [result].flat().flatMap((bundle) => bundle.output);
const js = files.find((file) => file.type === 'chunk');
const style = files.find((file) => file.fileName.endsWith('.css'));
if (!js || !style || files.length !== 2)
  throw new Error(
    'Unexpected standalone build assets: ' +
      files.map((f) => f.fileName).join(', '),
  );

const licenses = [];
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'csv-parse',
  ...(workbench
    ? ['@tanstack/react-query', '@tanstack/query-core', 'tesseract.js-core']
    : []),
]) {
  licenses.push(
    name,
    await readFile(resolve(root, 'node_modules', name, 'LICENSE'), 'utf8'),
  );
}
if (workbench) {
  licenses.push(
    await readFile(resolve(root, 'scripts/ocr-NOTICE.txt'), 'utf8'),
  );
}
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'${workbench ? " 'wasm-unsafe-eval'" : ''}; ${workbench ? 'worker-src data:; img-src data: blob:; connect-src blob:;' : ''} base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VisionOps · ${workbench ? '照片质检工作台' : '离线试用记录'}</title>
<style>${style.source}</style></head>
<body><div id="root"></div>
${workbench ? '<script id="visionops-assets" type="application/json">' + JSON.stringify(assets) + '</script>' : ''}
<script>${js.code.replace(/<\/script/gi, '<\\/script')}</script>
<!-- ${licenses.join('\n').replaceAll('-->', '-- >')} -->
</body></html>`;
const folder = resolve(root, 'dist-pilot');
await mkdir(folder, { recursive: true });
await writeFile(resolve(folder, fileName), html);
console.log('dist-pilot/' + fileName);
