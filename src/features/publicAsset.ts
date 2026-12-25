/// <reference types="vite/client" />

type EmbeddedAssets = Record<string, [mime: string, base64: string]>;

const payload =
  typeof document !== 'undefined' &&
  document.getElementById('visionops-assets');
const embedded: EmbeddedAssets | undefined = payload
  ? JSON.parse(payload.textContent ?? '{}')
  : undefined;
export const standalone = Boolean(embedded);

// These URLs belong to the document. Reuse them when navigating between cases.
const urls = new Map<string, string>();
export function publicAsset(path: string) {
  if (!embedded) return import.meta.env.BASE_URL + path;
  const known = urls.get(path);
  if (known) return known;
  const asset = embedded[path];
  if (!asset) throw new Error('离线文件缺少资源，请重新获取完整的工作台。');
  const [type, encoded] = asset;
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  urls.set(path, url);
  return url;
}
