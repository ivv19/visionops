import { Box, Cpu, LockKeyhole, ShieldCheck } from 'lucide-react';
import type { ModelsResponse } from '../types';
import { errorMessage } from '../api';
import { useApi } from '../hooks';
import { Button, Empty, ErrorBanner, Loading } from '../components/ui';
import { PageHeader } from '../components/PageHeader';
export function Models() {
  const data = useApi<ModelsResponse>('/models');
  return (
    <>
      <PageHeader title="模型管理" description="复用现有能力，建立可追溯的分析基线">
        <Button disabled title="当前阶段不支持模型训练">
          <LockKeyhole size={16} />
          训练未启用
        </Button>
      </PageHeader>
      {data.isLoading ? (
        <Loading />
      ) : data.isError ? (
        <ErrorBanner message={errorMessage(data.error)} retry={() => void data.refetch()} />
      ) : (
        <>
          <div className="info-strip">
            <ShieldCheck size={20} />
            <div>
              <strong>完整项目使用现有视觉模型</strong>
              <p>
                本页展示模型配置。公开演示中的样例任务回放预置结果。
              </p>
            </div>
          </div>
          <div className="models-list">
            {data.data?.items.map((model) => (
              <section className="panel model-card" key={model.id}>
                <div className="model-icon">
                  <Box size={26} />
                </div>
                <div className="model-body">
                  <div className="model-heading">
                    <h2>{model.name}</h2>
                    <span
                      className={`capability-badge ${model.status === 'available' || model.status === 'ready' ? 'ready' : ''}`}
                    >
                      {model.status === 'available' || model.status === 'ready'
                        ? '可用'
                        : model.status === 'unavailable'
                          ? '暂不可用'
                          : model.status}
                    </span>
                  </div>
                  <p>{model.description}</p>
                  <dl className="model-meta">
                    <div>
                      <dt>版本</dt>
                      <dd>{model.version}</dd>
                    </div>
                    <div>
                      <dt>运行设备</dt>
                      <dd>
                        <Cpu size={14} />
                        {model.device}
                      </dd>
                    </div>
                    <div>
                      <dt>类别</dt>
                      <dd>
                        {model.classes.length ? `${model.classes.length} 类` : '画质与模态检查'}
                      </dd>
                    </div>
                  </dl>
                  {model.classes.length > 0 && (
                    <div className="class-tags">
                      {model.classes.map((label) => (
                        <span key={label}>{label}</span>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            ))}
          </div>
          {!data.data?.items.length && <Empty title="尚未注册模型" />}
          <p className="helper-text page-note">
            实时视频、多路推理和训练将在独立评测与资源验证后开放。
          </p>
        </>
      )}
    </>
  );
}
