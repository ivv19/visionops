import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, RotateCcw, Undo2, X, ZoomIn } from 'lucide-react';
import {
  assertNewPhoto,
  isResolved,
  type Followup,
} from '../features/photoFollowup';
import { inspectPhoto } from '../features/photoProcessing';
import { usePhotoUrl } from '../features/photoObjectUrl';
import { getPhotoIssues, type PhotoQuality } from '../features/photoQuality';
import { issueLabels } from '../features/photoRetakes';
import './FollowupDialog.css';

type Picture = { file: File; type: string; quality: PhotoQuality };
function Evidence({ label, photo }: { label: string; photo: Picture }) {
  const blob = useMemo(
    () => photo.file.slice(0, photo.file.size, photo.type),
    [photo.file, photo.type],
  );
  const url = usePhotoUrl(blob);
  const issues = getPhotoIssues(photo.quality).map(
    (issue) => issueLabels[issue],
  );
  return (
    <section className="vf-evidence" aria-label={label}>
      <h3>
        {label} <bdi title={photo.file.name}>{photo.file.name}</bdi>
      </h3>
      <a
        className="vf-image"
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={'查看原尺寸' + label}
        title="查看原尺寸"
      >
        {url && <img alt={label} src={url} />}
        <ZoomIn size={18} aria-hidden="true" />
      </a>
      <p>
        整图亮度 {photo.quality.meanLuma.toFixed(1)}{' '}
        <span className={issues.length ? 'vb-warn' : 'vb-good'}>
          {issues.join('、') || '未触发质检提示'}
        </span>
      </p>
    </section>
  );
}

type Props = {
  original: Picture;
  number: number;
  identifier: string;
  requirement?: string;
  note: string;
  history: Followup[];
  close: () => void;
  save: (next: Followup[]) => void;
};
export function FollowupDialog({
  original,
  number,
  identifier,
  requirement,
  note,
  history,
  close,
  save,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const opinion = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [candidate, setCandidate] = useState<Picture>();
  const [comment, setComment] = useState('');
  const [past, setPast] = useState<number | undefined>(
    history.length ? history.length - 1 : undefined,
  );
  const previous = past === undefined ? undefined : history[past];
  const resolved = isResolved(history);
  const latest = history[history.length - 1];
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      request.current?.abort();
      node?.close();
    };
  }, []);

  function cancel() {
    if (comment.trim() && !window.confirm('放弃尚未提交的验收意见？')) return;
    close();
  }

  async function read(file: File) {
    if (
      comment.trim() &&
      !window.confirm('更换补拍照片会清除未提交的验收意见。继续吗？')
    )
      return;
    request.current?.abort();
    const control = new AbortController();
    request.current = control;
    setError('');
    setComment('');
    setPast(undefined);
    setCandidate(undefined);
    setBusy(true);
    try {
      const { type, quality } = await inspectPhoto(file, control.signal);
      await assertNewPhoto(
        file,
        [original.file, ...history.map((round) => round.file)],
        control.signal,
      );
      if (!control.signal.aborted) setCandidate({ file, type, quality });
    } catch (reason) {
      if (!control.signal.aborted)
        setError(
          reason instanceof Error ? reason.message : '补拍照片读取失败。',
        );
    } finally {
      if (!control.signal.aborted) setBusy(false);
    }
  }
  function decide(decision: Followup['decision']) {
    if (!candidate || busy || resolved) return;
    if (decision === 'rejected' && !comment.trim()) {
      setError('请写明还要补拍什么。');
      opinion.current?.focus();
      return;
    }
    save([
      ...history,
      { ...candidate, decision, note: comment.trim(), reviewedAt: Date.now() },
    ]);
  }
  const choose = !resolved && (
    <button
      type="button"
      className={candidate ? 'vb-button vf-replace' : 'vb-button'}
      aria-label={candidate ? '更换照片' : undefined}
      title={candidate ? '更换照片' : undefined}
      disabled={busy}
      onClick={() => input.current?.click()}
    >
      <Camera size={17} aria-hidden="true" />
      <span>
        {busy ? '正在核对…' : candidate ? '更换照片' : '选择补拍照片'}
      </span>
    </button>
  );
  return (
    <dialog
      className="vb-case-dialog vf-dialog"
      ref={dialog}
      aria-labelledby="vf-title"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <header>
        <h2 id="vf-title">
          补拍验收{' '}
          <small>
            #{String(number).padStart(2, '0')} {identifier}
          </small>
        </h2>
        <button
          type="button"
          aria-label="关闭补拍验收"
          title="关闭"
          onClick={cancel}
          className="vb-icon-button"
        >
          <X size={19} />
        </button>
      </header>
      {requirement && (
        <p className="vf-line">
          <strong>验收要求</strong>
          {requirement}
        </p>
      )}
      {note && (
        <p className="vf-line">
          <strong>补拍备注</strong>
          {note}
        </p>
      )}
      {latest?.decision === 'rejected' && !previous && (
        <p className="vf-line">
          <strong>上次退回</strong>
          {latest.note}
        </p>
      )}
      {history.length > 0 && (
        <div className="vf-rounds" role="group" aria-label="验收历史">
          {history.map((entry, index) => (
            <button
              key={index}
              type="button"
              className="vb-button"
              disabled={busy}
              aria-pressed={index === past}
              onClick={() => {
                if (
                  comment.trim() &&
                  !window.confirm('放弃尚未提交的验收意见？')
                )
                  return;
                setPast(index);
                setCandidate(undefined);
                setError('');
                setComment('');
              }}
            >
              第 {index + 1} 轮 ·{' '}
              {entry.decision === 'accepted' ? '已通过' : '需重拍'}
            </button>
          ))}
        </div>
      )}
      {!resolved && (
        <input
          ref={input}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void read(file);
          }}
        />
      )}
      <div className="vf-compare">
        <Evidence label="首轮原图" photo={original} />
        {previous || candidate ? (
          <Evidence
            label={
              previous ? '第 ' + ((past ?? 0) + 1) + ' 轮补拍' : '本次补拍'
            }
            photo={previous ?? candidate!}
          />
        ) : (
          <div className="vf-empty">
            {choose}
            <small>JPG、PNG、WebP · 20 MB 以内</small>
          </div>
        )}
      </div>
      {error && (
        <p className="vb-warn" role="alert">
          {error}
        </p>
      )}
      {previous && (
        <div className="vf-verdict">
          <strong
            className={previous.decision === 'accepted' ? 'vb-good' : 'vb-warn'}
          >
            {previous.decision === 'accepted' ? '验收通过' : '退回重拍'}
          </strong>
          <time dateTime={new Date(previous.reviewedAt).toISOString()}>
            {new Date(previous.reviewedAt).toLocaleString('zh-CN')}
          </time>
          {previous.note && <p>{previous.note}</p>}
        </div>
      )}
      {candidate && (
        <label className="vb-note vf-note">
          验收意见
          <textarea
            ref={opinion}
            maxLength={240}
            rows={2}
            placeholder="退回时请写清要补拍的细节"
            value={comment}
            onChange={(e) => {
              setComment(e.currentTarget.value);
              setError('');
            }}
          />
        </label>
      )}
      {(previous || candidate) && (
        <div className="vf-actions">
          {choose}
          {candidate && (
            <>
              <button
                type="button"
                className="vb-button vf-reject"
                onClick={() => decide('rejected')}
              >
                <RotateCcw size={16} aria-hidden="true" />
                退回重拍
              </button>
              <button
                type="button"
                className="vb-button vb-primary"
                onClick={() => decide('accepted')}
              >
                <Check size={17} aria-hidden="true" />
                验收通过
              </button>
            </>
          )}
          {previous && previous === latest && (
            <button
              type="button"
              className="vb-button"
              onClick={() => {
                if (
                  window.confirm('撤销最近一次验收并移除这次的补拍照片和意见？')
                )
                  save(history.slice(0, -1));
              }}
            >
              <Undo2 size={16} aria-hidden="true" />
              撤销最近一次验收
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}
