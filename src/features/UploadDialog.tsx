import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileImage, UploadCloud } from 'lucide-react';
import type { Asset, Job, ModelsResponse, Settings, Site } from '../types';
import { errorMessage, post } from '../api';
import { useApi } from '../hooks';
import { Button, ErrorBanner, Modal } from '../components/ui';
export function UploadDialog({
  sites,
  initialSite,
  onClose,
  onCreated,
}: {
  sites: Site[];
  initialSite: string;
  onClose: () => void;
  onCreated: (job: Job) => void;
}) {
  const client = useQueryClient();
  const models = useApi<ModelsResponse>('/models');
  const settings = useApi<Settings>('/settings');
  const [file, setFile] = useState<File | null>(null);
  const [infrared, setInfrared] = useState<File | null>(null);
  const [depth, setDepth] = useState<File | null>(null);
  const [siteId, setSiteId] = useState(initialSite || sites[0]?.id || '');
  const [mode, setMode] = useState('quality');
  const [aligned, setAligned] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const submitted = useRef<{ asset: Asset; key: string } | null>(null);
  const limit = settings.data?.limits.uploadMb ?? 20;
  function changeFile(value: File | null) {
    setFile(value);
    submitted.current = null;
    setError('');
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !siteId || busy) return;
    const files = [file, infrared, depth].filter(Boolean) as File[];
    if (files.some((f) => f.size > limit * 1024 * 1024)) {
      setError(`单个文件不能超过 ${limit} MB`);
      return;
    }
    if ((infrared || depth) && !aligned) {
      setError('请先确认输入图像已经完成空间对齐。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (!submitted.current) {
        setStage('正在上传图像…');
        const data = new FormData();
        data.append('file', file);
        data.append('siteId', siteId);
        data.append('aligned', String(aligned));
        if (infrared) data.append('infrared', infrared);
        if (depth) data.append('depth', depth);
        const asset = await post<Asset>('/assets', data);
        submitted.current = { asset, key: crypto.randomUUID() };
      }
      setStage('正在创建分析任务…');
      const job = await post<Job>(
        '/jobs',
        { assetId: submitted.current.asset.id, siteId, mode, title: title.trim() || file.name },
        { 'Idempotency-Key': submitted.current.key },
      );
      await client.invalidateQueries({
        predicate: (q) => /^\/(assets|jobs)/.test(String(q.queryKey[0])),
      });
      onCreated(job);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setStage('');
    }
  }
  return (
    <Modal
      title="新建分析任务"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <p className="modal-intro">上传现场图像，执行画质检查或现有模型分析。</p>
        <fieldset disabled={busy}>
          <label className={`upload-zone ${file ? 'has-file' : ''}`}>
            <input
              type="file"
              aria-label="选择 RGB 图像"
              accept="image/png,image/jpeg"
              onChange={(e) => changeFile(e.target.files?.[0] ?? null)}
            />
            {file ? <FileImage size={32} /> : <UploadCloud size={32} />}
            <strong>{file?.name || '点击选择 RGB 图像'}</strong>
            <span>
              {file
                ? `${(file.size / 1024 / 1024).toFixed(2)} MB · 点击重新选择`
                : `PNG、JPG · 单个文件不超过 ${limit} MB`}
            </span>
          </label>
          <div className="form-grid">
            <label>
              任务名称
              <input
                placeholder="例如：仓库东侧夜间巡检"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (submitted.current) submitted.current.key = crypto.randomUUID();
                }}
                maxLength={120}
              />
            </label>
            <label>
              所属场地
              <select
                value={siteId}
                onChange={(e) => {
                  setSiteId(e.target.value);
                  submitted.current = null;
                }}
                required
              >
                <option value="" disabled>
                  选择场地
                </option>
                {sites.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="form-label">
            分析方式
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                if (submitted.current) submitted.current.key = crypto.randomUUID();
              }}
            >
              <option value="quality">画质检查与融合增强 · CPU</option>
              <option value="existing-model" disabled={!models.data?.capabilities.existingModel}>
                现有 Co-DETR 模型
                {models.isLoading
                  ? ' · 正在检查运行环境'
                  : models.isError
                    ? ' · 环境检查失败'
                    : models.data?.capabilities.existingModel
                      ? ' · 异步推理'
                      : ' · 暂不可用'}
              </option>
            </select>
          </label>
          <details className="advanced-input">
            <summary>添加红外与深度图像（可选）</summary>
            <div className="form-grid">
              <label>
                红外图像
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    setInfrared(e.target.files?.[0] ?? null);
                    submitted.current = null;
                  }}
                />
              </label>
              <label>
                深度图像
                <input
                  type="file"
                  accept="image/png"
                  onChange={(e) => {
                    setDepth(e.target.files?.[0] ?? null);
                    submitted.current = null;
                  }}
                />
              </label>
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={aligned}
                onChange={(e) => {
                  setAligned(e.target.checked);
                  submitted.current = null;
                }}
              />
              我确认这些图像来自同一视角，并已完成空间对齐
            </label>
          </details>
          <p className="helper-text">图片分析使用异步队列。当前版本不支持视频上传或模型训练。</p>
        </fieldset>
        {error && <ErrorBanner message={error} />}
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" type="submit" busy={busy} disabled={!file || !siteId}>
            {stage || '创建任务'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
