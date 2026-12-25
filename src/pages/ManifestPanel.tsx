import { useEffect, useRef, useState } from 'react';
import { Check, ClipboardList, Download, FileUp, X } from 'lucide-react';
import {
  manifestDifferences,
  manifestKey,
  manifestTemplate,
  matchManifest,
  parseManifest,
  type ManifestEntry,
} from '../features/photoManifest';
import './ManifestPanel.css';

type Match = ReturnType<typeof matchManifest>;

export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function mismatchSummary(result?: Match) {
  if (!result || result.aligned) return '';
  const { missing, ambiguous, extra } = result;
  return [
    missing.length && '缺件 ' + missing.length,
    ambiguous.length && '同名多份 ' + ambiguous.length + ' 组',
    extra.length && '清单外 ' + extra.length,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function ManifestStatus({
  result,
  count,
  open,
}: {
  result: Match;
  count: number;
  open: () => void;
}) {
  const first =
    result.missing[0]?.filename ?? result.ambiguous[0] ?? result.extra[0];
  return (
    <section className="vm-status" aria-label="收图核对">
      <div className="vm-summary">
        <ClipboardList size={18} aria-hidden="true" />
        <strong>
          应收 {count} 张 · 已匹配 {result.matched.filter(Boolean).length} 张
        </strong>
        <span className={result.aligned ? 'vb-good' : 'vb-warn'}>
          {mismatchSummary(result) || '文件名已对齐'}
        </span>
      </div>
      {!result.aligned && (
        <>
          <button className="vm-detail" type="button" onClick={open}>
            <bdi title={first}>{first}</bdi>
            <span>查看差异</span>
          </button>
          <button
            className="vb-button"
            type="button"
            onClick={() =>
              downloadCsv('VisionOps-收图差异.csv', manifestDifferences(result))
            }
          >
            <Download size={16} aria-hidden="true" />
            导出收图差异
          </button>
        </>
      )}
    </section>
  );
}

export function ManifestDialog({
  filenames,
  current,
  close,
  apply,
}: {
  filenames: string[];
  current?: ManifestEntry[];
  close: () => void;
  apply: (entries?: ManifestEntry[]) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ManifestEntry[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const entries = preview ?? current;
  const result = entries && matchManifest(entries, filenames);
  const conflicts = new Set(result?.ambiguous.map(manifestKey));
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  async function read(file: File) {
    setBusy(true);
    setError('');
    setPreview(undefined);
    try {
      if (file.size > 128 * 1024)
        throw new Error('清单超过 128 KB，请检查文件。');
      const text = await file.text().catch(() => {
        throw new Error('文件读取失败，请重新选择。');
      });
      setPreview(parseManifest(text));
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法读取验收清单。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      className="vb-case-dialog vm-dialog"
      ref={ref}
      aria-labelledby="vm-title"
      onCancel={close}
    >
      <header>
        <h2 id="vm-title">验收清单</h2>
        <button
          type="button"
          className="vb-icon-button"
          aria-label="关闭验收清单"
          title="关闭验收清单"
          onClick={close}
        >
          <X size={19} />
        </button>
      </header>
      <div className="vm-tools">
        <button
          type="button"
          className="vb-button vb-primary"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <FileUp size={17} aria-hidden="true" />
          {busy ? '读取中…' : '选择 CSV'}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          disabled={busy}
          accept=".csv,text/csv"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) void read(file);
          }}
        />
        <button
          type="button"
          className="vb-button"
          onClick={() =>
            downloadCsv(
              'VisionOps-验收清单模板.csv',
              manifestTemplate(filenames),
            )
          }
        >
          <Download size={16} aria-hidden="true" />
          下载模板
        </button>
      </div>
      <p className="vm-caption">
        UTF-8 CSV · 文件名、验收要求、补拍建议（选填）
      </p>
      {error && (
        <p role="alert" className="vb-warn">
          {error}
        </p>
      )}
      {entries && result ? (
        <>
          <p className="vm-count" role="status">
            {preview ? '导入预览' : '当前清单'} · 应收 {entries.length} 张 ·
            已匹配 {result.matched.filter(Boolean).length} 张
          </p>
          <div
            className="vm-scroll"
            role="region"
            aria-label="验收明细"
            tabIndex={0}
          >
            {entries.map((entry) => {
              const matched = result.matched.includes(entry);
              return (
                <div className="vm-row" key={entry.filename}>
                  <div>
                    <strong>
                      <bdi>{entry.filename}</bdi>
                    </strong>
                    <p>{entry.requirement}</p>
                    {entry.suggestion && (
                      <small>补拍建议 · {entry.suggestion}</small>
                    )}
                  </div>
                  <span className={matched ? 'vb-good' : 'vb-warn'}>
                    {matched
                      ? '已匹配'
                      : conflicts.has(manifestKey(entry.filename))
                        ? '同名多份'
                        : '缺件'}
                  </span>
                </div>
              );
            })}
            {result.extra.map((name, i) => (
              <div className="vm-row" key={i}>
                <bdi>{name}</bdi>
                <span className="vb-warn">清单外</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="vm-example">
          <strong>格式示例</strong>
          <p>A01.jpg,核对铭牌上的完整型号,正对铭牌补光，拍清型号整行</p>
          <small>每行一张 · 含扩展名 · 文件名唯一 · 最多 24 张</small>
        </div>
      )}
      {(current || preview) && (
        <div className="vm-footer">
          {current && (
            <button
              type="button"
              className="vb-button"
              onClick={() => apply(undefined)}
            >
              移除清单
            </button>
          )}
          {preview && (
            <button
              className="vb-button vb-primary"
              type="button"
              onClick={() => apply(preview)}
            >
              <Check size={17} aria-hidden="true" />
              应用清单
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}
