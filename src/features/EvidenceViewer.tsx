import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronsLeftRight, Expand, Image, Images } from 'lucide-react';
import type { Incident } from '../types';
import { Modal, Status } from '../components/ui';
type Mode = 'original' | 'enhanced' | 'compare';
function Media({ incident, mode, split }: { incident: Incident; mode: Mode; split: number }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [dimensions, setDimensions] = useState({ width: 1672, height: 940 });
  useEffect(() => {
    setFailed([]);
  }, [incident.id]);
  const original = incident.originalUrl;
  const enhanced = incident.enhancedUrl || original;
  const enhancedLabel = incident.sourceType === 'demo' ? '提亮样例' : '融合增强';
  const markFailed = (url: string) =>
    setFailed((previous) => (previous.includes(url) ? previous : [...previous, url]));
  if (
    !original ||
    failed.includes(mode === 'enhanced' ? enhanced : original) ||
    (mode === 'compare' && failed.includes(enhanced))
  )
    return (
      <div className="media-missing">
        <Image size={34} />
        <span>现场图像暂不可用</span>
        <small>请检查媒体文件后重新打开事件</small>
      </div>
    );
  return (
    <>
      <img
        className={mode !== 'original' && incident.quality?.demoExposureBoost === true
          ? 'evidence-image demo-exposure-boost'
          : 'evidence-image'}
        src={mode === 'original' ? original : enhanced}
        alt={mode === 'original'
          ? (incident.sourceType === 'demo' ? '原始 RGB 样例' : '原始 RGB 现场图像')
          : enhancedLabel}
        onLoad={(e) =>
          setDimensions({
            width: e.currentTarget.naturalWidth,
            height: e.currentTarget.naturalHeight,
          })
        }
        onError={() => markFailed(mode === 'original' ? original : enhanced)}
      />
      {mode === 'compare' && (
        <img
          className="evidence-image compare-original"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
          src={original}
          alt="原始 RGB 对比图像"
          onError={() => markFailed(original)}
        />
      )}
      <svg
        className="annotation-layer"
        viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        preserveAspectRatio="xMidYMid slice"
        aria-label="检测框与限制区域"
      >
        {incident.roi?.length > 2 && (
          <polygon
            points={incident.roi
              .map(([x, y]) => `${x * dimensions.width},${y * dimensions.height}`)
              .join(' ')}
            fill="rgba(255,193,61,.04)"
            stroke="#ffc43f"
            strokeWidth="3"
            strokeDasharray="14 8"
          />
        )}
        {incident.boxes?.map((box, i) => (
          <g key={i}>
            <rect
              x={box.x * dimensions.width}
              y={box.y * dimensions.height}
              width={box.width * dimensions.width}
              height={box.height * dimensions.height}
              rx="1"
              fill="none"
              stroke="#ffb224"
              strokeWidth="3"
            />
            <text
              x={box.x * dimensions.width + 3}
              y={box.y * dimensions.height - 10}
              fill="#ffc43f"
              fontSize="20"
            >
              {box.label} {Math.round(box.score * 100)}%
            </text>
          </g>
        ))}
      </svg>
      {mode === 'compare' && (
        <>
          <div className="comparison-divider" style={{ left: `${split}%` }}>
            <span>
              <ChevronsLeftRight size={16} strokeWidth={2} />
            </span>
          </div>
          <span className="image-caption left">原始 RGB</span>
          <span className="image-caption right">{enhancedLabel}</span>
        </>
      )}
      {mode !== 'compare' && (
        <span className="image-caption left">{mode === 'original' ? '原始 RGB' : enhancedLabel}</span>
      )}
    </>
  );
}
export function EvidenceViewer({ incident, afterHeading }: { incident: Incident; afterHeading?: ReactNode }) {
  const [mode, setMode] = useState<Mode>('compare');
  const rgbOnly = incident.quality?.demoRgbOnly === true;
  const canCompare = !rgbOnly && (incident.sourceType === 'demo' || incident.quality?.fusionApplied === true);
  const enhancedLabel = incident.sourceType === 'demo' ? '提亮样例' : '融合增强';
  const displayMode = canCompare ? mode : 'original';
  const [split, setSplit] = useState(51);
  const [expanded, setExpanded] = useState(false);
  const comparison = (
    <div className="evidence-canvas">
      <Media incident={incident} mode={displayMode} split={split} />
      {displayMode === 'compare' && (
        <input
          className="comparison-range"
          aria-label={`拖动比较原始图像与${enhancedLabel}图像`}
          type="range"
          min="5"
          max="95"
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
        />
      )}
    </div>
  );
  return (
    <section aria-label="现场证据">
      <div className="evidence-heading">
        <div>
          <div className="title-status">
            <h2>
              {incident.id.startsWith('demo-result-') ? incident.title : `${incident.siteName} · ${incident.kind === 'intrusion' ? '人员进入' : incident.title}`}
            </h2>
            <Status status={incident.status} />
          </div>
          <p>
            {incident.mediaType === 'video' ? '录像视频 · 关键帧' : '现场证据 · 图片'}
            {incident.sourceType === 'demo' && <span>{rgbOnly ? ' · 仅 RGB，深度缺失' : ' · 合成图像'}</span>}
          </p>
        </div>
        {canCompare && (
          <div className="segmented" aria-label="图像显示方式">
            {(
              [
                ['original', '原始 RGB'],
                ['enhanced', enhancedLabel],
                ['compare', '对比'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setMode(key)}
                aria-pressed={mode === key}
                className={mode === key ? 'selected' : ''}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {afterHeading}
      {incident.mediaType === 'video' && incident.videoUrl ? (
        <video
          className="evidence-video"
          src={incident.videoUrl}
          controls
          preload="metadata"
          poster={incident.originalUrl}
        />
      ) : (
        comparison
      )}
      <div className="media-footer">
        <Images size={16} />
        <span>{incident.cameraName || '现场图片'}</span>
        <span className="media-source">
          {incident.sourceType === 'demo' ? '演示图像' : incident.modelVersion}
        </span>
        <button className="icon-button" aria-label="放大现场证据" onClick={() => setExpanded(true)}>
          <Expand size={17} />
        </button>
      </div>
      {expanded && (
        <Modal title="现场证据" className="image-modal" onClose={() => setExpanded(false)}>
          {comparison}
          <p className="helper-text">
            {incident.title} · {incident.sourceType === 'demo' ? '演示样例' : incident.modelVersion}
          </p>
        </Modal>
      )}
    </section>
  );
}
