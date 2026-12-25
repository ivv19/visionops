import type { PhotoQuality } from './photoQuality';
import { csvField } from './photoRetakes';

export type Followup = {
  file: File;
  type: string;
  quality: PhotoQuality;
  decision: 'accepted' | 'rejected';
  note: string;
  reviewedAt: number;
};

export type FollowupTask = {
  number: number;
  filename: string;
  identifier?: string;
  requirement?: string;
  note: string;
  history: Followup[];
};

export function isResolved(history?: Followup[]): boolean {
  return history?.at(-1)?.decision === 'accepted';
}

export function createFollowupCsv(
  tasks: FollowupTask[],
  progress: string,
  scope: 'all' | 'open',
): string {
  const rows = [
    [
      '队列序号',
      '原文件名',
      '交接标识',
      '验收要求',
      '补拍备注',
      '轮次',
      '补拍文件名',
      '本轮结论',
      '验收意见',
      '验收时间',
      '补拍平均亮度',
      '补拍暗像素占比 (%)',
      '补拍清晰度指标',
      '本批复核进度',
    ],
  ];

  for (const task of tasks) {
    const { history } = task;
    if (scope === 'open' && isResolved(history)) continue;
    const firstRound =
      scope === 'open' ? history.length : Math.min(1, history.length);
    // Round zero keeps a task visible while waiting for the first submission.
    for (let round = firstRound; round <= history.length; round++) {
      const review = history[round - 1];
      const quality = review?.quality;
      rows.push([
        String(task.number),
        task.filename,
        task.identifier ?? '',
        task.requirement ?? '',
        task.note,
        String(round),
        review?.file.name ?? '',
        !review
          ? '待交回'
          : review.decision === 'accepted'
            ? '已通过'
            : '需重拍',
        review?.note ?? '',
        review ? new Date(review.reviewedAt).toISOString() : '',
        quality?.meanLuma.toFixed(1) ?? '',
        quality?.darkPercent.toFixed(1) ?? '',
        quality ? (quality.blurScore?.toFixed(1) ?? '无法测量') : '',
        progress,
      ]);
    }
  }
  return `\uFEFF${rows.map((row) => row.map(csvField).join(',')).join('\r\n')}\r\n`;
}

function readBytes(blob: Blob, signal: AbortSignal): Promise<ArrayBuffer> {
  if (typeof FileReader === 'undefined') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => reader.abort();
    reader.onabort = () => reject(signal.reason);
    reader.onerror = () => reject(new Error('无法读取照片，请重新选择。'));
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    reader.readAsArrayBuffer(blob);
  });
}

const chunkSize = 256 * 1024;

async function sameBytes(file: File, other: File, signal: AbortSignal) {
  if (file.size !== other.size) return false;
  for (let start = 0; start < file.size; start += chunkSize) {
    const end = start + chunkSize;
    const first = new Uint8Array(
      await readBytes(file.slice(start, end), signal),
    );
    signal.throwIfAborted();
    const second = new Uint8Array(
      await readBytes(other.slice(start, end), signal),
    );
    signal.throwIfAborted();
    for (let i = 0; i < first.length; i++) {
      if (first[i] !== second[i]) return false;
    }
  }
  return true;
}

export async function assertNewPhoto(
  file: File,
  previous: File[],
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  for (const other of previous) {
    const duplicate = await sameBytes(file, other, signal);
    signal.throwIfAborted();
    if (duplicate) {
      throw new Error('与原图或此前交回的照片内容相同，请选择新拍的照片。');
    }
  }
}
