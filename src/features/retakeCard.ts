import { describePhotoRegion, isPhotoRegion } from './photoRegion';
import type { PhotoRegion } from './photoRegion';
import type { TrialSource } from './trialCases';

export type RetakeCard = {
  number: number;
  filename: string;
  identifier?: string;
  note: string;
  reviewed?: boolean;
  region?: PhotoRegion;
  thumbnail?: string;
  source?: TrialSource;
  progress: string;
  sample?: string;
  index: number;
  total: number;
};

const width = 960;
const margin = 52;
const contentWidth = width - 2 * margin;
const green = '#104b3b';
const ink = '#182e28';
const muted = '#486259';
const amber = '#985008';
const font = (size: number, weight = 400) =>
  `${weight} ${size}px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`;

async function loadImage(url: string) {
  if (!/^data:image\/(webp|png|jpeg);base64,/i.test(url))
    throw new Error('请使用照片的本地缩略图。');
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error('缩略图无法读取，请重试或导出文字任务卡。');
  }
  return image;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, available: number) {
  const lines: string[] = [];
  // Keep normal paragraph breaks without letting pasted blank lines dominate the card.
  const parts = text.split(/[\r\n]+/).filter((part) => part.trim());
  for (const part of parts.length > 12 ? [parts.join(' ')] : parts) {
    let line = '';
    for (const word of part.match(/[A-Za-z0-9]+|./gu) ?? []) {
      if (line && ctx.measureText(line + word).width > available) {
        lines.push(line);
        line = '';
      }
      if (ctx.measureText(word).width > available) {
        for (const char of word) {
          if (ctx.measureText(line + char).width > available) {
            lines.push(line);
            line = '';
          }
          line += char;
        }
      } else {
        line += word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export async function renderRetakeCard(card: RetakeCard): Promise<Blob> {
  const { thumbnail, source, region } = card;
  if (region && !isPhotoRegion(region)) throw new Error('补拍区域超出原图。');
  const image = thumbnail ? await loadImage(thumbnail) : undefined;
  const canvas = document.createElement('canvas');
  const drawing = canvas.getContext('2d');
  if (!drawing) throw new Error('当前浏览器无法生成补拍任务卡。');
  const ctx = drawing;

  // Measure first, then allocate just one canvas at its final height.
  const paint: (() => void)[] = [];
  let y = 142;
  function text(
    value: string,
    size: number,
    color: string,
    weight = 400,
    inset = 0,
  ) {
    const face = font(size, weight);
    ctx.font = face;
    const lines = wrap(ctx, value, contentWidth - inset);
    const top = y;
    const step = Math.ceil(size * 1.42);
    paint.push(() => {
      ctx.font = face;
      ctx.fillStyle = color;
      lines.forEach((line, i) =>
        ctx.fillText(line, margin + inset, top + (i + 0.5) * step),
      );
    });
    y += lines.length * step;
  }

  if (card.sample || source) {
    text(
      card.sample ? `试用样例 · ${card.sample}` : '试用样例',
      34,
      amber,
      600,
    );
    y += 8;
  }
  text(card.progress, 34, card.progress.includes('部分') ? amber : muted, 600);
  y += 32;
  text(`原文件 · 队列第 ${card.number} 张`, 32, muted);
  text(card.filename, 44, ink, 600);
  if (card.identifier) text('交接标识 · ' + card.identifier, 40, green, 600);

  y += 28;
  const noteTop = y;
  y += 22;
  text('补拍要求', 34, amber, 600, 28);
  y += 6;
  text(
    card.note.trim() || '未填写，请向复核人确认补拍要求。',
    46,
    ink,
    600,
    28,
  );
  y += 22;
  const noteHeight = y - noteTop;

  if (image) {
    y += 36;
    const top = y;
    const scale = Math.min(
      contentWidth / image.naturalWidth,
      780 / image.naturalHeight,
    );
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    const left = (width - w) / 2;
    paint.push(() => {
      ctx.drawImage(image, left, top, w, h);
      if (!region) return;
      const box = [
        left + region.x * w,
        top + region.y * h,
        region.width * w,
        region.height * h,
      ] as const;
      ctx.strokeStyle = '#212d24';
      ctx.lineWidth = 11;
      ctx.strokeRect(...box);
      ctx.strokeStyle = '#ffbd35';
      ctx.lineWidth = 6;
      ctx.strokeRect(...box);
    });
    y += h;
  }
  if (region) {
    y += 22;
    text(image ? '琥珀框内为测量区域' : '测量区域', 34, amber, 600);
    text(describePhotoRegion(region), 33, ink);
  }
  if (image && source) {
    y += 32;
    text(`图片 · ${source.title} · ${source.credit}`, 29, muted, 600);
    text(
      `${source.changes} · 缩略图${region ? '，加注测量框' : ''}`,
      28,
      muted,
    );
    text(`来源 ${source.sourceUrl}`, 26, muted);
    text(`${source.license} ${source.licenseUrl}`, 26, muted);
  }
  const height = Math.ceil(y + margin);
  if (height > 4096) throw new Error('任务卡过长，请精简备注后重试。');

  try {
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = green;
    ctx.fillRect(0, 0, width, 12);
    ctx.font = font(56, 700);
    ctx.textBaseline = 'middle';
    ctx.fillText('补拍任务卡', margin, 84);
    ctx.font = font(34, 600);
    ctx.textAlign = 'right';
    ctx.fillText(
      `VisionOps   ·   ${card.index} / ${card.total}`,
      width - margin,
      84,
    );
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff6e5';
    ctx.fillRect(margin, noteTop, contentWidth + 20, noteHeight);
    ctx.fillStyle = '#f0a625';
    ctx.fillRect(margin, noteTop, 8, noteHeight);
    paint.forEach((draw) => draw());

    if (image) {
      // For these bounded cards the idle PNG encoder can stall on Chromium.
      const encoded = canvas.toDataURL('image/png').split(',')[1];
      if (!encoded) throw new Error('任务卡无法保存，请重试。');
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: 'image/png' });
    }
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('任务卡无法保存，请重试。'));
      }, 'image/png'),
    );
  } finally {
    canvas.width = canvas.height = 0;
  }
}
