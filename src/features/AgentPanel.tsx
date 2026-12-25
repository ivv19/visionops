import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, Circle, FileText, Send, Sparkles } from 'lucide-react';
import type { ChatResult, Evidence, Incident, List } from '../types';
import { ApiError, dateTime, errorMessage, post } from '../api';
import { Button, ErrorBanner, Modal, Status } from '../components/ui';
import { useApi } from '../hooks';
import './AgentPanel.css';

type ChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; mode: ChatResult['mode']; citations: Evidence[] };
type ReviewDecision = 'confirmed' | 'dismissed' | 'needs_evidence';
type ReviewInput = {
  decision: ReviewDecision;
  reason: string;
  note: string;
  version: number;
};
type ReviewRecord = Omit<ReviewInput, 'version'> & {
  id: string;
  actor: string;
  occurredAt: string;
};

const decisions: Record<ReviewDecision, { action: string; result: string; reasons: string[] }> = {
  confirmed: {
    action: '确认事件',
    result: '已确认',
    reasons: ['原始证据清晰', '与现场记录一致'],
  },
  dismissed: {
    action: '标记误报',
    result: '已排除',
    reasons: ['现场记录与告警不符', '属于正常作业'],
  },
  needs_evidence: {
    action: '需要补证',
    result: '待补证',
    reasons: ['原始资料不足', '需更多时间点画面'],
  },
};
const decisionKeys: ReviewDecision[] = ['confirmed', 'dismissed', 'needs_evidence'];
const caseReasons: Partial<Record<Incident['kind'], Record<ReviewDecision, string>>> = {
  intrusion: {
    confirmed: '目标位置与告警区域相符',
    dismissed: '目标在区域外',
    needs_evidence: '缺少现场进出记录',
  },
  darkness: {
    confirmed: '原图曝光不足',
    dismissed: '原图曝光正常',
    needs_evidence: '需核查补光与镜头',
  },
  depth_missing: {
    confirmed: '原始深度读数缺失',
    dismissed: '原始深度读数有效',
    needs_evidence: '需补采原始深度帧',
  },
};

export function AgentPanel({
  incident,
  canReview,
  onNext,
}: {
  incident: Incident;
  canReview: boolean;
  onNext?: () => void;
}) {
  const client = useQueryClient();
  const historyPath = `/incidents/${incident.id}/history`;
  const history = useApi<List<ReviewRecord>>(historyPath);
  const records = history.data?.items ?? [];
  const latest = records[0];
  const formRef = useRef<HTMLFormElement>(null);
  const historyRef = useRef<HTMLElement>(null);
  const [decision, setDecision] = useState<ReviewDecision | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [evidence, setEvidence] = useState<Evidence | null>(null);

  useEffect(() => {
    setDecision(null);
    setReason('');
    setNote('');
    setReviewError('');
    setReviewSuccess('');
    setMessages([]);
    setQuestion('');
    setEvidence(null);
  }, [incident.id]);

  const review = useMutation({
    mutationFn: (input: ReviewInput) => post<Incident>(`/incidents/${incident.id}/review`, input),
    onSuccess: (updated, input) => {
      client.setQueryData([`/incidents/${updated.id}`], updated);
      setDecision(null);
      setReason('');
      setNote('');
      setReviewSuccess(
        input.decision === 'needs_evidence' ? '已记录补证要求，事件仍待复核。' : '复核结果已保存',
      );
      const focused = document.activeElement;
      if (focused === document.body || formRef.current?.contains(focused)) historyRef.current?.focus();
      return client.invalidateQueries({
        predicate: ({ queryKey }) => String(queryKey[0]).startsWith('/incidents'),
      });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setDecision(null);
        setReason('');
        setReviewError('事件状态已变化。请核对最新证据后重新选择结论。');
        await client.invalidateQueries({
          predicate: ({ queryKey }) => String(queryKey[0]).startsWith('/incidents'),
        });
        return;
      }
      setReviewError(errorMessage(error));
    },
  });

  const chat = useMutation({
    mutationFn: (message: string) =>
      post<ChatResult>('/agent/chat', { incidentId: incident.id, message }),
    onSuccess: (result) =>
      setMessages((previous) => [
        ...previous,
        {
          role: 'assistant',
          content: result.answer,
          mode: result.mode,
          citations: result.citations,
        },
      ]),
  });

  function ask(value: string) {
    const message = value.trim();
    if (!message || chat.isPending) return;
    setMessages((previous) => [...previous, { role: 'user', content: message }]);
    setQuestion('');
    chat.mutate(message);
  }

  function selectDecision(next: ReviewDecision) {
    if (decision === next) return;
    setDecision(next);
    setReason('');
    setReviewError('');
    setReviewSuccess('');
  }

  function saveDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || review.isPending || incident.status !== 'pending' || !canReview) return;
    if (decision === 'needs_evidence' && !reason && !note.trim()) {
      setReviewError('请选一个补证原因，或填写需要补采的内容。');
      return;
    }
    setReviewError('');
    review.mutate({
      decision,
      reason,
      note: note.trim(),
      version: incident.version,
    });
  }

  const needsEvidence = incident.status === 'pending' && latest?.decision === 'needs_evidence';
  const showNext = onNext && (incident.status !== 'pending' || needsEvidence);
  const caseReason = decision && caseReasons[incident.kind]?.[decision];
  const steps = incident.analysis.steps.map((step) => {
    if (incident.status === 'pending' || !/人工复核|人工确认/.test(step.label)) return step;
    return { label: '人工复核完成', status: 'done' };
  });

  return (
    <aside className="agent-panel review-panel panel" aria-labelledby="review-decision-title">
      <section
        id="review-decision"
        className="review-panel__decision"
        aria-labelledby="review-decision-title"
        tabIndex={-1}
      >
        <header className="review-panel__heading">
          <h2 id="review-decision-title">人工复核</h2>
          {needsEvidence ? (
            <span className="status status-pending">待补证</span>
          ) : (
            <Status status={incident.status} />
          )}
        </header>
        <p className="review-panel__guidance">{incident.analysis.summary}</p>
        {incident.evidence.length > 0 && (
          <ul className="review-panel__references" aria-label="复核依据">
            {incident.evidence.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setEvidence(item)}>
                  <FileText size={16} aria-hidden="true" />
                  <span>{item.title}</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {canReview && incident.status === 'pending' && (
          <form ref={formRef} onSubmit={saveDecision}>
            <fieldset className="review-panel__fieldset" disabled={review.isPending}>
              <legend>选择结论</legend>
              <div className="review-panel__choices">
                {decisionKeys.map((key) => (
                  <Button
                    key={key}
                    type="button"
                    aria-pressed={decision === key}
                    onClick={() => selectDecision(key)}
                  >
                    {decisions[key].action}
                  </Button>
                ))}
              </div>
              {decision && (
                <div className="review-panel__details">
                  <label className="review-panel__field">
                    <span>原因</span>
                    <select value={reason} onChange={(event) => setReason(event.target.value)}>
                      <option value="">
                        {decision === 'needs_evidence' ? '选原因或填写备注' : '请选择（可选）'}
                      </option>
                      {caseReason && <option value={caseReason}>{caseReason}</option>}
                      {decisions[decision].reasons.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="review-panel__field">
                    <span>备注（可选）</span>
                    <textarea
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      rows={2}
                      maxLength={200}
                    />
                  </label>
                  <Button variant="primary" type="submit" busy={review.isPending}>
                    {decision === 'needs_evidence' ? '记录补证' : '保存结论'}
                  </Button>
                </div>
              )}
            </fieldset>
          </form>
        )}
        {!canReview && <p className="review-panel__muted">当前账号只能查看复核记录。</p>}
        {reviewError && <ErrorBanner message={reviewError} />}
        {reviewSuccess && (
          <p className="review-panel__success" role="status">
            <Check size={16} aria-hidden="true" /> {reviewSuccess}
          </p>
        )}
      </section>

      <section
        id="review-history"
        ref={historyRef}
        className="review-panel__history"
        aria-labelledby="review-history-title"
        tabIndex={-1}
      >
        <h3 id="review-history-title">本事件记录</h3>
        {history.isPending && <p className="review-panel__muted">正在读取记录…</p>}
        {history.isError && (
          <div className="review-panel__history-error">
            <p className="review-panel__muted">暂时无法读取记录。</p>
            <Button type="button" variant="ghost" onClick={() => void history.refetch()}>
              重试读取
            </Button>
          </div>
        )}
        {history.isSuccess && records.length === 0 && (
          <p className="review-panel__muted">还没有复核记录。</p>
        )}
        {records.length > 0 && (
          <ol className="review-panel__records">
            {records.map((record) => (
              <li key={record.id}>
                <div className="review-panel__record-heading">
                  <strong>{decisions[record.decision].result}</strong>
                  <time dateTime={record.occurredAt}>{dateTime(record.occurredAt)}</time>
                </div>
                <p className="review-panel__muted">{record.actor}</p>
                {record.reason && <p>{record.reason}</p>}
                {record.note && <p>{record.note}</p>}
              </li>
            ))}
          </ol>
        )}
        {showNext && (
          <Button type="button" onClick={onNext} className="review-panel__next">
            复核下一条 <ChevronRight size={16} aria-hidden="true" />
          </Button>
        )}
      </section>

      <details className="review-panel__assistant">
        <summary>
          <Sparkles size={17} aria-hidden="true" /> 证据问答
          <ChevronDown size={17} aria-hidden="true" />
        </summary>
        <p className="review-panel__muted">基于当前样例和演示规程回答。</p>
        {steps.length > 0 && (
          <ol className="review-panel__steps" aria-label="证据处理步骤">
            {steps.map((step, index) => (
              <li key={`${index}-${step.label}`}>
                {step.status === 'done' ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Circle size={12} aria-hidden="true" />
                )}
                {step.label}
              </li>
            ))}
          </ol>
        )}
        {messages.length > 0 && (
          <div className="chat-thread" aria-live="polite">
            {messages.map((message, index) => (
              <div key={index} className={`chat-message ${message.role}`}>
                <small>
                  {message.role === 'user' ? '你' : message.mode === 'llm' ? '模型回答' : '规则与资料'}
                </small>
                <p>{message.content}</p>
                {message.role === 'assistant' && message.citations.map((citation) => (
                  <button
                    type="button"
                    className="citation-link"
                    key={citation.id}
                    onClick={() => setEvidence(citation)}
                  >
                    <FileText size={14} aria-hidden="true" />
                    {citation.title}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        {chat.isError && <ErrorBanner message={errorMessage(chat.error)} />}
        {messages.length === 0 && (
          <Button
            className="review-panel__prompt"
            onClick={() => ask('这条事件该怎么复核？')}
            disabled={chat.isPending}
          >
            这条事件该怎么复核？
          </Button>
        )}
        <form
          className="agent-input"
          onSubmit={(event) => {
            event.preventDefault();
            ask(question);
          }}
        >
          <input
            aria-label="追问这个事件"
            placeholder="追问这个事件…"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={2000}
            disabled={chat.isPending}
          />
          <button type="submit" aria-label="发送问题" disabled={!question.trim() || chat.isPending}>
            {chat.isPending ? <span className="sending-dot" /> : <Send size={18} />}
          </button>
        </form>
      </details>

      {evidence && (
        <Modal title={evidence.title} className="evidence-modal" onClose={() => setEvidence(null)}>
          <p className="evidence-content">{evidence.content}</p>
          <div className="modal-footer">
            <Button onClick={() => setEvidence(null)}>关闭</Button>
          </div>
        </Modal>
      )}
    </aside>
  );
}
