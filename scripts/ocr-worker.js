/* global TesseractCore */
// Vite inlines both files. Decode locally without resolving a URL or using fetch.
function inlineBytes(uri) {
  if (!uri.startsWith('data:') || !uri.includes(';base64,')) {
    throw new Error('Missing bundled OCR resource');
  }
  const data = atob(uri.slice(uri.indexOf(',') + 1));
  const bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
  return bytes;
}

self.onmessage = async ({ data: { image, wasm, english } }) => {
  try {
    const model = new Response(inlineBytes(english)).body.pipeThrough(
      new DecompressionStream('gzip'),
    );
    const [core, language] = await Promise.all([
      TesseractCore({ wasmBinary: inlineBytes(wasm) }),
      new Response(model).arrayBuffer(),
    ]);
    core.FS.writeFile('/eng.traineddata', new Uint8Array(language));
    core.FS.writeFile('/input', new Uint8Array(image));
    const api = new core.TessBaseAPI();
    if (api.Init('/', 'eng', 1) !== 0)
      throw new Error('OCR initialization failed');
    api.SetPageSegMode(7); // PSM_SINGLE_LINE
    if (api.SetImageFile() !== 0 || api.Recognize(null) !== 0) {
      throw new Error('OCR recognition failed');
    }
    const text = api.GetUTF8Text().trim();
    const confidence = text
      ? Math.min(100, Math.max(0, api.MeanTextConf()))
      : 0;
    self.postMessage({ text, confidence });
  } catch {
    self.postMessage(null);
  }
};
