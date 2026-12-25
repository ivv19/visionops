import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, FileText, Plus, Search } from 'lucide-react';
import type { Knowledge as KnowledgeItem, List } from '../types';
import { dateTime, errorMessage, post } from '../api';
import { useApi } from '../hooks';
import { Button, Empty, ErrorBanner, Loading, Modal } from '../components/ui';
import { PageHeader } from '../components/PageHeader';
import { AgentReleases } from '../features/AgentReleases';
export function Knowledge({ canEdit }: { canEdit: boolean }) {
  const [showReleases, setShowReleases] = useState(false);
  const data = useApi<List<KnowledgeItem>>('/knowledge');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<KnowledgeItem[] | null>(null);
  const [searchMode, setSearchMode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<KnowledgeItem | null>(null);
  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!search.trim()) {
      setResults(null);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await post<List<KnowledgeItem> & { mode: string }>('/knowledge/search', {
        query: search.trim(),
      });
      setResults(response.items);
      setSearchMode(response.mode);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const items = results ?? data.data?.items ?? [];
  return (
    <>
      <PageHeader title="知识库" description="让 Agent 的每一个判断，都能找到依据">
        {canEdit && (
          <Button onClick={() => setShowReleases((value) => !value)}>
            {showReleases ? '返回知识文档' : '评测与版本'}
          </Button>
        )}
        <Button variant="primary" disabled={!canEdit} onClick={() => setCreating(true)}>
          <Plus size={18} />
          添加知识
        </Button>
      </PageHeader>
      {showReleases && canEdit ? (
        <AgentReleases />
      ) : (
        <section className="panel listing-panel">
          <div className="knowledge-toolbar">
            <BookOpen size={21} />
            <div>
              <strong>作业规范与现场经验</strong>
              <p>文档是证据来源，业务操作仍遵循权限与人工复核。</p>
            </div>
            <form className="search-field" onSubmit={runSearch}>
              <Search size={17} />
              <input
                placeholder="搜索规则、案例或作业规范"
                aria-label="搜索知识库"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (!e.target.value) {
                    setResults(null);
                    setSearchMode('');
                  }
                }}
              />
              <button type="submit" disabled={busy}>
                检索
              </button>
            </form>
          </div>
          {error && <ErrorBanner message={error} />}{' '}
          {data.isLoading || busy ? (
            <Loading label={busy ? '正在检索相关知识…' : '正在加载…'} />
          ) : data.isError ? (
            <ErrorBanner message={errorMessage(data.error)} retry={() => void data.refetch()} />
          ) : !items.length ? (
            <Empty
              title={results ? '没有找到相关内容' : '知识库尚无文档'}
              description="添加作业规范、区域规则或经过确认的现场案例。"
            />
          ) : (
            <div className="knowledge-list">
              {items.map((item) => (
                <button className="knowledge-row" key={item.id} onClick={() => setSelected(item)}>
                  <span className="document-icon">
                    <FileText size={23} />
                  </span>
                  <div>
                    <h3>{item.title}</h3>
                    <p>{item.content}</p>
                    <small>
                      v{item.version} · {item.scope || '当前工作空间'}
                      {item.updatedAt && ` · ${dateTime(item.updatedAt)}`}
                    </small>
                  </div>
                  <span className="text-button">阅读</span>
                </button>
              ))}
            </div>
          )}
          {searchMode && <p className="table-footer">当前检索方式：{searchMode}</p>}
        </section>
      )}
      {creating && (
        <CreateKnowledge
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setResults(null);
          }}
        />
      )}{' '}
      {selected && (
        <Modal title={selected.title} className="evidence-modal" onClose={() => setSelected(null)}>
          <div className="document-meta">
            <span>版本 v{selected.version}</span>
            <span>{selected.scope || '当前工作空间'}</span>
          </div>
          <p className="evidence-content">{selected.content}</p>
        </Modal>
      )}
    </>
  );
}
function CreateKnowledge({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/knowledge', { title: title.trim(), content: content.trim(), scope: 'all' });
      await client.invalidateQueries({ queryKey: ['/knowledge'] });
      onCreated();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="添加知识"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <p className="modal-intro">内容仅在当前工作空间中可检索。请填写可追溯、经过确认的规则。</p>
        <label className="form-label">
          标题
          <input
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：仓库东侧限制区域作业规范"
            disabled={busy}
          />
        </label>
        <label className="form-label">
          正文
          <textarea
            required
            rows={9}
            maxLength={12000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="记录适用区域、有效时段、复核方法及依据…"
            disabled={busy}
          />
        </label>
        {error && <ErrorBanner message={error} />}
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!title.trim() || !content.trim()}
          >
            保存知识
          </Button>
        </div>
      </form>
    </Modal>
  );
}
