import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileImage, Pencil, Printer, X } from 'lucide-react';
import { describePhotoRegion } from '../features/photoRegion';
import { renderRetakeCard, type RetakeCard } from '../features/retakeCard';
import './RetakeSheet.css';

function Task({ entry }: { entry: RetakeCard }) {
  const { number, filename, note, region, thumbnail, source } = entry;
  return (
    <>
      <div className="rs-task">
        {thumbnail && (
          <div className="rs-frame">
            <img src={thumbnail} alt={`队列第 ${number} 张原图缩略图`} />
            {region && (
              <span
                className="rs-mark"
                style={{
                  left: region.x * 100 + '%',
                  top: region.y * 100 + '%',
                  width: region.width * 100 + '%',
                  height: region.height * 100 + '%',
                }}
              />
            )}
          </div>
        )}
        <div className="rs-text">
          <div className="rs-file">
            <span>#{String(number).padStart(2, '0')}</span>
            <bdi>{filename}</bdi>
          </div>
          {entry.identifier && (
            <p>
              交接标识 · <bdi>{entry.identifier}</bdi>
            </p>
          )}
          {note.trim() ? (
            <p dir="auto">{note}</p>
          ) : (
            <p className="rs-warn">未填写补拍要求</p>
          )}
          {region && <small>测量范围 · {describePhotoRegion(region)}</small>}
        </div>
      </div>
      {thumbnail && source && (
        <div className="rs-credit">
          {source.title} · {source.credit} · {source.changes} · 缩略图
          {region ? '加注测量框' : ''} · {source.license}
          <div>
            {source.sourceUrl} · {source.licenseUrl}
          </div>
        </div>
      )}
    </>
  );
}

export function RetakeSheet({
  entries,
  complete,
  onEdit,
  onClose,
}: {
  entries: RetakeCard[];
  complete: boolean;
  onEdit: (index: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [images, setImages] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [cards, setCards] = useState<{ entry: RetakeCard; url?: string }[]>([]);
  const { sample, progress } = entries[0];
  const report = useMemo(
    () =>
      images
        ? entries
        : entries.map((entry) => ({
            ...entry,
            thumbnail: undefined,
            source: undefined,
          })),
    [entries, images],
  );
  const title = (complete ? '' : '部分') + '补拍单';
  const summary = (sample ? '样例 · ' + sample + ' · ' : '') + progress;
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    async function prepare() {
      setCards([]);
      for (const entry of report) {
        if (entry.thumbnail)
          await new Promise((resolve) => setTimeout(resolve, 0));
        if (!active) return;
        let url: string | undefined;
        try {
          const png = await renderRetakeCard(entry);
          if (!active) return;
          url = URL.createObjectURL(png);
          urls.push(url);
        } catch {
          if (!active) return;
        }
        setCards((current) => [...current, { entry, url }]);
      }
    }
    void prepare();
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [report, attempt]);

  return (
    <>
      <dialog
        className="vb-case-dialog rs-dialog"
        ref={dialog}
        aria-labelledby="rs-title"
        onCancel={onClose}
      >
        <header>
          <div>
            <h2 id="rs-title">图文补拍单</h2>
            <p className={complete ? '' : 'rs-warn'}>{summary}</p>
          </div>
          <button
            type="button"
            aria-label="关闭补拍单"
            title="关闭补拍单"
            className="vb-icon-button"
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="rs-tools">
          <label>
            <input
              type="checkbox"
              checked={images}
              onChange={(e) => {
                setImages(e.target.checked);
              }}
            />
            附上缩略图
          </label>
          <button
            type="button"
            className="vb-button vb-primary"
            onClick={() => window.print()}
          >
            <Printer size={17} aria-hidden="true" />
            打印补拍单
          </button>
        </div>
        <p className="rs-privacy">
          {images
            ? '含文件名、交接信息和现场画面，请确认已获分享授权。'
            : '含文件名和交接信息，不含照片。'}
        </p>
        <div className="rs-scroll">
          {report.map((entry, i) => (
            <article key={entry.number} aria-label={'补拍 ' + entry.filename}>
              <Task entry={entry} />
              <div className="rs-actions">
                <span>
                  {entry.index} / {entry.total}
                </span>
                {!entry.reviewed && (
                  <button
                    type="button"
                    className="vb-button"
                    onClick={() => onEdit(i)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                    {entry.note.trim() ? '修改备注' : '补写备注'}
                  </button>
                )}
                {cards[i]?.entry !== entry ? (
                  <span role="status">生成中…</span>
                ) : cards[i].url ? (
                  <a
                    className="vb-button"
                    href={cards[i].url}
                    download={`VisionOps-${sample ? '样例-' : ''}${title}-${String(entry.number).padStart(2, '0')}.png`}
                  >
                    <FileImage size={16} aria-hidden="true" />
                    下载图片
                  </a>
                ) : (
                  <button
                    type="button"
                    className="vb-button"
                    onClick={() => setAttempt((v) => v + 1)}
                  >
                    生成失败，重试
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </dialog>
      {createPortal(
        <div className="rs-print" aria-hidden="true">
          <h1>
            VisionOps · {title} · {entries.length} 张
          </h1>
          {report.map((entry) => (
            <article key={entry.number}>
              <div className="rs-stamp">
                <span>
                  □ 补拍 {entry.index} / {entry.total}
                </span>
                {summary}
              </div>
              <Task entry={entry} />
            </article>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
