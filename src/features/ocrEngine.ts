/// <reference types="vite/client" />
import core from 'tesseract.js-core/tesseract-core-lstm.js?raw';
import wasm from 'tesseract.js-core/tesseract-core-lstm.wasm?url&inline';
import english from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url&inline';
import workerCode from '../../scripts/ocr-worker.js?raw';

type Line = { text: string; confidence: number };

export async function recognizeLine(
  png: Blob,
  signal: AbortSignal,
): Promise<Line> {
  signal.throwIfAborted();
  if (
    !globalThis.Worker ||
    !globalThis.WebAssembly ||
    !globalThis.DecompressionStream
  ) {
    throw new Error('当前浏览器不支持离线识别，请手动核对原图。');
  }

  // A worker per request keeps the photo and the WASM heap alive only for this run.
  // Local file pages in WebKit can reject blob:null workers. Only the fixed
  // engine code is embedded in this URL. User input travels via postMessage.
  const image = await png.arrayBuffer();
  signal.throwIfAborted();
  const url =
    'data:text/javascript;charset=utf-8,' +
    encodeURIComponent(core + '\n' + workerCode);
  const worker = new Worker(url);
  let abort: (() => void) | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Line>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      const fail = () =>
        reject(new Error('离线识别失败，请重新框选一行文字或手动核对。'));
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = ({ data }: MessageEvent<Line | null>) => {
        if (data) resolve(data);
        else fail();
      };
      timeout = setTimeout(fail, 60_000);
      worker.postMessage({ image, wasm, english }, [image]);
    });
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
    clearTimeout(timeout);
    worker.terminate();
  }
}
