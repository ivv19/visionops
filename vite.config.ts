import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'ocr-licenses',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/ocr.txt',
          source: [
            'scripts/ocr-NOTICE.txt',
            'node_modules/tesseract.js-core/LICENSE',
          ]
            .map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'))
            .join('\n'),
        });
      },
    },
  ],
  server: { port: 5193, strictPort: true },
  build: { sourcemap: false },
});
