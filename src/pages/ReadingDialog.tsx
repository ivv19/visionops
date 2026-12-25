import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Pencil,
  ScanText,
  Trash2,
  X,
} from 'lucide-react';
import { cropTextLine } from '../features/photoProcessing';
import { usePhotoUrl } from '../features/photoObjectUrl';
import { describePhotoRegion, type PhotoRegion } from '../features/photoRegion';
import type { Reading } from '../features/photoReadings';
import './ReadingDialog.css';

// A convenience threshold for prefill, never an approval rule.
const prefill = (result?: { text: string; confidence?: number }) =>
  result && (result.confidence ?? 0) >= 85 ? result.text : '';

export function ReadingList({
  readings,
  edit,
}: {
  readings: Reading[];
  edit: (reading: Reading) => void;
}) {
  return (
    <section className="vr-list" aria-label="已确认读数">
      {readings.map((r, i) => (
        <button
          type="button"
          key={i}
          onClick={() => edit(r)}
          title={describePhotoRegion(r.region)}
        >
          <span>{r.field}</span>
          <bdi>{r.value}</bdi>
          <Pencil size={15} aria-hidden="true" />
        </button>
      ))}
    </section>
  );
}

type Props = {
  file: File;
  region: PhotoRegion;
  previous?: Reading;
  readings: Reading[];
  save: (next: Reading[]) => void;
  retake?: (note: string) => void;
  existingNote?: string;
  suggestion?: string;
  close: () => void;
};
export function ReadingDialog({
  file,
  region,
  previous,
  readings,
  save,
  retake,
  existingNote,
  suggestion,
  close,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<Blob>();
  const url = usePhotoUrl(preview);
  const [result, setResult] = useState<{
    text: string;
    confidence?: number;
    warning?: string;
  }>();
  const [field, setField] = useState(previous?.field ?? '');
  const [value, setValue] = useState(previous?.value ?? '');
  const [error, setError] = useState('');
  const [retaking, setRetaking] = useState(false);
  const [customNote, setCustomNote] = useState<string>();
  const suggestedNote =
    existingNote?.trim() ||
    (field.trim()
      ? '正对铭牌补光对焦，拍清「' + field.trim() + '」整行和单位。'
      : suggestion || '请对准标记区域补光对焦，拍清整行文字。');
  useEffect(() => {
    const dialog = ref.current;
    const controller = new AbortController();
    const { signal } = controller;
    dialog?.showModal();
    async function read() {
      try {
        const crop = await cropTextLine(file, region, signal);
        if (signal.aborted) return;
        setPreview(crop.original);
        if (previous) {
          setResult(previous);
          return;
        }
        if (!crop.png) {
          setResult({ text: '', warning: '选区对比度不足' });
          return;
        }
        const engine = await import('../features/ocrEngine');
        if (signal.aborted) return;
        const recognized = await engine.recognizeLine(crop.png, signal);
        if (signal.aborted) return;
        const text = recognized.text.replace(/\s+/gu, ' ').trim().slice(0, 160);
        setResult({ text, confidence: recognized.confidence });
        setValue(prefill({ text, confidence: recognized.confidence }));
      } catch {
        if (!signal.aborted)
          setResult(
            previous ?? { text: '', warning: '本机识别失败，可手动录入' },
          );
      }
    }
    void read();
    return () => {
      controller.abort();
      dialog?.close();
    };
  }, [file, previous, region]);
  function cancel() {
    const changed =
      (customNote !== undefined && customNote !== suggestedNote) ||
      field !== (previous?.field ?? '') ||
      value !== (previous?.value ?? prefill(result));
    if (!changed || window.confirm('放弃本次读数修改？')) close();
  }
  function confirm() {
    if (retaking && retake) {
      const note = (customNote ?? suggestedNote).trim();
      if (note) retake(note);
      return;
    }
    if (!result || !field.trim() || !value.trim()) return;
    const name = field.trim();
    if (
      readings.some(
        (r) =>
          r !== previous &&
          r.field.normalize('NFKC').toLowerCase() ===
            name.normalize('NFKC').toLowerCase(),
      )
    ) {
      setError('这张照片已有同名字段，请修改名称或编辑原读数。');
      return;
    }
    const next = {
      field: name,
      value: value.trim(),
      region,
      text: result.text,
      confidence: result.confidence,
    };
    save(
      previous
        ? readings.map((r) => (r === previous ? next : r))
        : [...readings, next],
    );
  }
  return (
    <dialog
      className="vb-case-dialog vr-dialog"
      aria-labelledby="vr-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <header>
        <h2 id="vr-title">
          {retaking ? (
            <Camera size={21} aria-hidden="true" />
          ) : (
            <ScanText size={21} aria-hidden="true" />
          )}
          {retaking ? '标记补拍' : '核对读数'}
        </h2>
        <button
          className="vb-icon-button"
          aria-label="关闭文字识别"
          title="关闭"
          type="button"
          onClick={cancel}
        >
          <X size={18} />
        </button>
      </header>
      <p className="vr-file">
        <bdi>{file.name}</bdi>
        <span>原图选区</span>
      </p>
      <div className="vr-crop">
        {url ? (
          <img alt="原图文字选区" src={url} />
        ) : (
          <span>{result ? '选区无法显示' : '读取选区…'}</span>
        )}
      </div>
      {result ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <div
            className="vo-ocr-result"
            data-text={result.text}
            data-confidence={result.confidence ?? ''}
            data-error={result.warning}
            role="status"
          >
            <div>
              <span>识别候选</span>
              <bdi>{result.text || '未读出文字'}</bdi>
            </div>
            <small className="vb-warn">
              {result.warning ??
                (result.confidence === undefined
                  ? '手动录入'
                  : '引擎置信分 ' + result.confidence + ' / 100')}{' '}
              ·{' '}
              {previous ? '已核对' : prefill(result) ? '需核对' : '请手动录入'}
            </small>
          </div>
          {retaking ? (
            <label className="vb-note vr-note">
              补拍要求
              <textarea
                rows={3}
                required
                maxLength={240}
                value={customNote ?? suggestedNote}
                onChange={(e) => setCustomNote(e.target.value)}
              />
            </label>
          ) : (
            <div className="vr-fields">
              <label>
                字段名称
                <input
                  value={field}
                  required
                  maxLength={40}
                  placeholder="例如，型号"
                  onChange={(e) => {
                    setField(e.target.value);
                    setError('');
                  }}
                />
              </label>
              <label>
                核对读数
                <input
                  dir="auto"
                  value={value}
                  required
                  spellCheck={false}
                  maxLength={160}
                  placeholder="按原图录入"
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
            </div>
          )}
          {!retaking && error && (
            <p role="alert" className="vb-warn">
              {error}
            </p>
          )}
          <footer>
            {retake && !previous && (
              <button
                className="vb-button"
                type="button"
                onClick={() => setRetaking(!retaking)}
              >
                {retaking ? (
                  <ArrowLeft size={17} aria-hidden="true" />
                ) : (
                  <Camera size={17} aria-hidden="true" />
                )}
                {retaking ? '返回核对' : '看不清，需补拍'}
              </button>
            )}
            {previous && (
              <button
                type="button"
                className="vb-button"
                onClick={() => {
                  if (window.confirm('删除这条已确认读数？'))
                    save(readings.filter((r) => r !== previous));
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                删除读数
              </button>
            )}
            <button
              type="submit"
              disabled={
                retaking
                  ? !(customNote ?? suggestedNote).trim()
                  : !field.trim() || !value.trim()
              }
              className="vb-button vb-primary"
            >
              <Check size={17} aria-hidden="true" />
              {retaking ? '确认标记补拍' : '确认读数'}
            </button>
          </footer>
        </form>
      ) : (
        <p className="vr-busy" role="status">
          正在本机识别英文和数字…
        </p>
      )}
    </dialog>
  );
}
