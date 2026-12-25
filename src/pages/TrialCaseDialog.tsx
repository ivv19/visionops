import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { trialCases } from '../features/trialCases';
import type { TrialCase } from '../features/trialCases';

export function TrialCaseDialog({
  active,
  onClose,
  onChoose,
}: {
  active?: TrialCase;
  onClose: () => void;
  onChoose: (id: TrialCase) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
    };
  }, []);

  return (
    <dialog
      className="vb-case-dialog"
      ref={dialog}
      aria-labelledby="vb-case-title"
      onCancel={onClose}
    >
      <header>
        <h2 id="vb-case-title">选择试用案例</h2>
        <button
          type="button"
          className="vb-icon-button"
          aria-label="关闭试用案例"
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <ul>
        {(Object.keys(trialCases) as TrialCase[]).map((id) => {
          const entry = trialCases[id];
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onChoose(id)}
                disabled={id === active}
              >
                <img src={entry.thumbnail} alt="" loading="lazy" />
                <span className="vb-case-copy">
                  <strong>{entry.title}</strong>
                  <span>{entry.task}</span>
                  <small>{id === active ? '当前案例' : entry.kind}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}
