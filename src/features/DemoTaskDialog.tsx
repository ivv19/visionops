import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { errorMessage, post } from '../api';
import { Button, ErrorBanner, Modal } from '../components/ui';
import type { Incident, Job } from '../types';

export function DemoTaskDialog({ source, siteId, siteName, onClose, onCreated }: {
  source?: Incident;
  siteId: string;
  siteName?: string;
  onClose: () => void;
  onCreated: (job: Job) => void;
}) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const job = await post<Job>('/jobs', {
        assetId: 'demo-asset',
        siteId: siteId || undefined,
        sourceIncidentId: source?.id,
        mode: 'quality',
      });
      void client.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith('/jobs') });
      onCreated(job);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="回放样例任务" onClose={onClose}>
      <p className="modal-intro">使用{source ? `「${source.title}」` : `「${siteName ?? '仓库东侧'}」的样例`}回放任务。完成后会生成一条新的待复核事件。</p>
      {source && <img className="demo-task-image" src={source.originalUrl} alt="当前案例的合成巡检图像" />}
      <p className="helper-text">回放使用预置分析结果。</p>
      {error && <ErrorBanner message={error} />}
      <div className="modal-footer">
        <Button onClick={onClose}>关闭</Button>
        <Button variant="primary" onClick={() => void start()} busy={busy}><Play size={16} />开始回放</Button>
      </div>
    </Modal>
  );
}
