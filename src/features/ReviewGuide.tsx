import { Layers, Moon, Play, UserRound } from 'lucide-react';
import { Button } from '../components/ui';

export function focusSection(id: string) {
  const section = document.getElementById(id);
  if (!section) return;
  section.focus({ preventScroll: true });
  section.scrollIntoView?.({
    block: 'start',
    behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}

const examples = [
  { id: 'demo-person', label: '人员进入', description: '查看限制区域内的人影', icon: UserRound },
  { id: 'demo-lights', label: '夜间低照度', description: '对比装卸区提亮前后', icon: Moon },
  { id: 'demo-depth', label: '深度缺失', description: '判断现有 RGB 证据是否足够', icon: Layers },
];

export function ReviewGuide({
  selectedId,
  onSelect,
  ready,
}: {
  selectedId?: string;
  onSelect: (id: string) => void;
  ready: boolean;
}) {
  return (
    <section className="review-guide" aria-labelledby="review-guide-title">
      <div className="review-guide-heading">
        <div>
          <h1 id="review-guide-title">复核一条巡检事件</h1>
          <p>选一个合成案例，看证据并留下结论。</p>
        </div>
        <Button
          variant="primary"
          className="review-start"
          disabled={!ready}
          onClick={() => focusSection('review-evidence')}
        >
          <Play size={16} aria-hidden="true" />
          开始复核样例
        </Button>
      </div>
      <ol className="review-stages" aria-label="复核流程">
        {['选案例', '看证据', '留结论'].map((label) => <li key={label}>{label}</li>)}
      </ol>
      <div className="review-examples" role="group" aria-label="选择巡检案例">
        {examples.map(({ id, label, description, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={selectedId === id}
            className="review-example"
            onClick={() => onSelect(id)}
          >
            <Icon size={17} aria-hidden="true" />
            <strong>{label}</strong>
            <span>{description}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
