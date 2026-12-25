import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Download, Focus, ImagePlus, Images, LoaderCircle, Moon, ScanLine, ShieldCheck, Sparkles, Upload, X } from 'lucide-react';
import { enhancePhoto } from '../features/photoProcessing';
import type { PhotoMode } from '../features/photoProcessing';
import { photoFilename as filenameFor, usePhotoUrl } from '../features/photoObjectUrl';
import './PhotoWorkspace.css';

export type PhotoBox = {
  label: string;
  score: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

type PhotoProgress = { message: string; percent?: number };
export type DetectPhoto = (
  file: File,
  signal: AbortSignal,
  report: (progress: PhotoProgress) => void,
) => Promise<{ boxes: PhotoBox[] }>;
type ProcessedPhoto = Awaited<ReturnType<typeof enhancePhoto>>;

const modes = [
  { id: 'auto', label: '自动调整', Icon: Sparkles },
  { id: 'brighten', label: '提亮暗部', Icon: Moon },
  { id: 'sharpen', label: '轻度锐化', Icon: Focus },
] as const;

function messageFor(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function PhotoWorkspace({
  sampleUrl,
  detect,
  advancedHref = '#workbench',
  onAdvanced,
  headerActions,
  detectionOptions,
  detectionHint,
}: {
  sampleUrl?: string;
  detect?: DetectPhoto;
  advancedHref?: string;
  onAdvanced?: () => void;
  headerActions?: ReactNode;
  detectionOptions?: ReactNode;
  detectionHint?: string;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseFileButton = useRef<HTMLButtonElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const selectedMode = useRef<PhotoMode>('auto');
  const loadingSample = useRef<AbortController>(null);
  const activeDetection = useRef<AbortController>(null);
  const [file, setFile] = useState<File>();
  const [mode, setMode] = useState<PhotoMode>('auto');
  const [samplePending, setSamplePending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [split, setSplit] = useState(50);
  const [processed, setProcessed] = useState<{ file: File; mode: PhotoMode; value: ProcessedPhoto }>();
  const [error, setError] = useState('');
  const [detections, setDetections] = useState<PhotoBox[] | null>(null);
  const [detectionError, setDetectionError] = useState('');
  const [progress, setProgress] = useState<PhotoProgress | null>(null);
  const [waitingStopped, setWaitingStopped] = useState(false);
  const [markedPhoto, setMarkedPhoto] = useState<Blob>();
  const originalUrl = usePhotoUrl(file);
  const current = processed?.file === file && processed?.mode === mode ? processed?.value : undefined;
  const processedUrl = usePhotoUrl(current?.blob);
  const markedUrl = usePhotoUrl(markedPhoto);
  const processedFile = useMemo(
    () => file && current
      ? new File([current.blob], filenameFor(file, current.blob, '处理后'), { type: current.blob.type })
      : undefined,
    [file, current],
  );

  useEffect(() => {
    document.title = '照片处理 · VisionOps';
    return () => {
      loadingSample.current?.abort();
      activeDetection.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (file) resultHeading.current?.focus();
  }, [file]);

  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    enhancePhoto(file, mode, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setProcessed({ file, mode, value });
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setError(messageFor(failure, '照片处理失败，请重试。'));
      },
    );
    return () => controller.abort();
  }, [file, mode]);

  function clearDetection() {
    activeDetection.current?.abort();
    activeDetection.current = null;
    setProgress(null);
    setWaitingStopped(false);
    setDetectionError('');
    setDetections(null);
    setMarkedPhoto(undefined);
    setSplit(50);
  }

  function acceptFile(next: File, nextMode: PhotoMode = 'auto') {
    loadingSample.current?.abort();
    setSamplePending(false);
    if (fileInput.current) fileInput.current.value = '';
    clearDetection();
    setError('');
    setProcessed(undefined);
    selectedMode.current = nextMode;
    setMode(nextMode);
    setFile(next);
  }

  async function trySample() {
    if (!sampleUrl || loadingSample.current && !loadingSample.current.signal.aborted) return;
    const controller = new AbortController();
    loadingSample.current = controller;
    setSamplePending(true);
    setError('');
    try {
      const response = await fetch(sampleUrl, { signal: controller.signal });
      if (!response.ok) throw new Error('样例暂时无法加载，你仍可选择自己的照片。');
      const blob = await response.blob();
      if (!controller.signal.aborted) acceptFile(new File([blob], '合成夜景样例.webp', { type: blob.type }), 'brighten');
    } catch (failure) {
      if (!controller.signal.aborted) setError(messageFor(failure, '样例暂时无法加载。'));
    } finally {
      if (loadingSample.current === controller) {
        loadingSample.current = null;
        setSamplePending(false);
      }
    }
  }

  function chooseMode(next: PhotoMode) {
    if (next === selectedMode.current) return;
    selectedMode.current = next;
    setError('');
    setProcessed(undefined);
    clearDetection();
    setMode(next);
  }

  async function runDetection() {
    if (!processedFile || !detect || activeDetection.current) return;
    clearDetection();
    const controller = new AbortController();
    activeDetection.current = controller;
    setProgress({ message: '正在提交识别…' });
    try {
      const result = await detect(processedFile, controller.signal, (update) => {
        if (!controller.signal.aborted) setProgress(update);
      });
      if (controller.signal.aborted) return;
      setDetections(result.boxes);
      if (result.boxes.length) setSplit(0);
    } catch (failure) {
      if (!controller.signal.aborted) setDetectionError(messageFor(failure, '照片识别失败，请稍后重试。'));
    } finally {
      if (activeDetection.current === controller) {
        activeDetection.current = null;
        setProgress(null);
      }
    }
  }

  function stopWaiting() {
    clearDetection();
    setWaitingStopped(true);
  }

  function clearPhoto() {
    clearDetection();
    setFile(undefined);
    setProcessed(undefined);
    setError('');
    requestAnimationFrame(() => chooseFileButton.current?.focus());
  }

  useEffect(() => {
    if (!detections?.length || !current) return;
    let active = true;
    const processed = current;
    const boxes = detections;
    async function prepareMarkedPhoto() {
      const image = await createImageBitmap(processed.blob);
      try {
        if (!active) return;
        const canvas = document.createElement('canvas');
        canvas.width = processed.width;
        canvas.height = processed.height;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(image, 0, 0);
        const fontSize = Math.max(14, Math.round(canvas.width / 60));
        context.font = `600 ${fontSize}px system-ui`;
        context.strokeStyle = '#ffce54';
        context.lineWidth = Math.max(2, canvas.width / 500);
        for (const { x, y, width, height, label, score } of boxes) {
          const left = x * canvas.width;
          const top = y * canvas.height;
          context.strokeRect(left, top, width * canvas.width, height * canvas.height);
          const text = `${label} ${Math.round(score * 100)}%`;
          const labelWidth = context.measureText(text).width + 12;
          const labelTop = Math.max(0, top - fontSize - 8);
          context.fillStyle = '#181d2a';
          context.fillRect(Math.min(left, canvas.width - labelWidth), labelTop, labelWidth, fontSize + 8);
          context.fillStyle = '#ffffff';
          context.fillText(text, Math.min(left, canvas.width - labelWidth) + 6, labelTop + fontSize + 1);
        }
        canvas.toBlob((blob) => {
          if (active && blob) setMarkedPhoto(blob);
        }, 'image/png');
      } finally {
        image.close();
      }
    }
    void prepareMarkedPhoto().catch(() => {
      if (active) setDetectionError('识别结果已生成，但无法生成带标记的下载图。');
    });
    return () => { active = false; };
  }, [current, detections]);

  return (
    <div className="photo-app">
      <header className="photo-header">
        <div className="photo-header-inner">
          <div className="photo-brand"><span><ScanLine size={17} aria-hidden="true" /></span>VisionOps</div>
          <nav className="photo-header-actions" aria-label="其他工作区">
            <a href={advancedHref} onClick={onAdvanced ? (event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onAdvanced();
            } : undefined}>进阶巡检</a>
            {headerActions}
          </nav>
        </div>
      </header>
      <main className="photo-main">
        <div className="photo-intro">
          <h1>处理昏暗或轻微模糊的照片</h1>
          <p>{detect ? '先提亮或锐化，再识别画面中的物体。' : '提亮暗部或改善轻度模糊，对比并下载处理结果。'}</p>
        </div>
        <input
          ref={fileInput}
          type="file"
          id="photo-file"
          hidden
          aria-label="选择照片"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            if (selected) acceptFile(selected);
          }}
        />
        {!file ? (
          <div className={`photo-intake ${sampleUrl ? '' : 'photo-intake-single'}`}>
            <section
              className={`photo-drop ${dragging ? 'photo-drop-active' : ''}`}
              aria-labelledby="photo-upload-heading"
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes('Files')) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'copy';
                  setDragging(true);
                }
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                if (event.dataTransfer.files.length > 1) {
                  setError('一次可处理一张照片。请选择一张照片重试。');
                  return;
                }
                const next = event.dataTransfer.files[0];
                if (next) acceptFile(next);
              }}
            >
              <div className="photo-upload-icon"><Upload size={25} aria-hidden="true" /></div>
              <h2 id="photo-upload-heading">添加一张照片</h2>
              <p className="photo-drop-hint">拖到这里，或从设备上选择</p>
              <button ref={chooseFileButton} className="photo-button photo-primary" type="button" onClick={() => fileInput.current?.click()}>
                选择照片
              </button>
              <small>JPG、PNG、WebP · 最大 20 MB</small>
            </section>
            {sampleUrl && (
              <section className="photo-sample" aria-labelledby="photo-sample-heading">
                <img src={sampleUrl} width="1672" height="941" alt="合成夜景，装卸区照明下的暗处细节不易辨认" />
                <div className="photo-sample-content">
                  <h2 id="photo-sample-heading">试试夜景样例</h2>
                  <p>用一张合成照片看看提亮效果。</p>
                  <button className="photo-button photo-secondary" disabled={samplePending} type="button" onClick={() => void trySample()}>
                    <Images size={16} aria-hidden="true" />{samplePending ? '正在加载样例…' : '使用样例'}
                  </button>
                </div>
              </section>
            )}
          </div>
        ) : (
          <section className="photo-result" aria-labelledby="photo-result-heading">
            <div className="photo-result-head">
              <div className="photo-result-name">
                <h2 id="photo-result-heading" ref={resultHeading} tabIndex={-1}>处理结果</h2>
                <p title={file.name}>{file.name}</p>
              </div>
              <div className="photo-result-actions">
                <button className="photo-button photo-secondary" type="button" onClick={() => fileInput.current?.click()}>
                  <ImagePlus size={17} aria-hidden="true" />换一张
                </button>
                <button className="photo-button photo-clear" type="button" aria-label="清除当前照片" onClick={clearPhoto}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="photo-mode-row" role="group" aria-label="照片处理方式">
              {modes.map(({ id, label, Icon }) => (
                <button className="photo-mode" type="button" key={id} aria-pressed={mode === id} onClick={() => chooseMode(id)}>
                  <Icon size={16} aria-hidden="true" />{label}
                </button>
              ))}
            </div>
            {error ? (
              <p className="photo-error" role="alert">{error}</p>
            ) : current && originalUrl && processedUrl ? (
              <>
                <div className="photo-comparison" style={{ '--photo-ratio': current.width / current.height } as CSSProperties}>
                  <div className="photo-comparison-base" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
                    <img src={processedUrl} alt="处理后的照片" />
                    {Boolean(detections?.length) && <svg className="photo-detection-boxes" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                      {detections?.map(({ x, y, width, height }, i) => <rect key={i} x={x} y={y} width={width} height={height} vectorEffect="non-scaling-stroke" />)}
                    </svg>}
                  </div>
                  <img className="photo-original-layer" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} src={originalUrl} alt="原始照片" />
                  {split > 0 && split < 100 && <span className="photo-comparison-line" style={{ left: `${split}%` }} aria-hidden="true" />}
                  {split > 18 && <span className="photo-side-label photo-side-original" aria-hidden="true">原图</span>}
                  {split < 80 && <span className="photo-side-label photo-side-processed" aria-hidden="true">
                    {detections?.length ? '识别标记图' : '处理图'}
                  </span>}
                </div>
                <div className="photo-compare-controls">
                  <span>只看处理图</span>
                  <input type="range" min="0" max="100" value={split}
                    aria-label="调整原图和处理图的对比位置"
                    aria-valuetext={`原图占 ${split}%，处理图占 ${100 - split}%`}
                    onChange={(event) => setSplit(event.currentTarget.valueAsNumber)} />
                  <span>只看原图</span>
                </div>
                <div className="photo-result-footer">
                  <span>{current.width} × {current.height} px
                    {(current.width !== current.originalWidth || current.height !== current.originalHeight) && ' · 已按比例缩小'}
                  </span>
                  <a className="photo-button photo-primary" href={processedUrl} download={filenameFor(file, current.blob, '处理后')}>
                    <Download size={17} aria-hidden="true" />下载处理图
                  </a>
                </div>
              </>
            ) : (
              <p className="photo-processing" role="status"><LoaderCircle size={20} aria-hidden="true" />正在处理照片…</p>
            )}
            {(detect || detectionHint) && current && (
              <div className="photo-recognition">
                <h3>识别照片中的物体</h3>
                {detectionHint && <p>{detectionHint}</p>}
                {detect && !detections && detectionOptions && <fieldset disabled={Boolean(progress)}>{detectionOptions}</fieldset>}
                <div className="photo-recognition-actions">
                  {detect && !detections && <button className="photo-button photo-secondary" disabled={Boolean(progress)} type="button" onClick={() => void runDetection()}>
                    <ScanLine size={17} aria-hidden="true" />识别处理图
                  </button>}
                  {progress && <button className="photo-button photo-secondary" type="button" onClick={stopWaiting}>停止等待</button>}
                  {markedUrl && markedPhoto && <a className="photo-button photo-secondary" href={markedUrl} download={filenameFor(file, markedPhoto, '识别标记')}>
                    <Download size={17} aria-hidden="true" />下载带标记图
                  </a>}
                </div>
                {progress && <p role="status">{progress.message}{progress.percent !== undefined && ` · ${progress.percent}%`}</p>}
                {waitingStopped && <p role="status">已停止等待。已提交的识别仍可在任务中心查看。</p>}
                {detectionError && <p className="photo-error" role="alert">{detectionError}</p>}
                {detections && <p role="status">{detections.length ? `识别到 ${detections.length} 个物体` : '当前照片未识别到模型支持的物体。'}</p>}
                {Boolean(detections?.length) && <ul className="photo-detection-list">
                  {detections?.map(({ label, score }, i) => <li key={i}>{label} <span>{Math.round(score * 100)}%</span></li>)}
                </ul>}
              </div>
            )}
          </section>
        )}
        {!file && error && <p className="photo-error" role="alert">{error}</p>}
        <footer className="photo-footer">
          <span><ShieldCheck size={17} aria-hidden="true" />{detect ? '增强在当前设备完成，点击识别才会提交处理图。' : '照片在当前设备处理。'}</span>
          {!detect && !detectionHint && <span>公开版提供照片增强与下载。</span>}
        </footer>
      </main>
    </div>
  );
}
