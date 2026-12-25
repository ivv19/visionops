/// <reference types="vite/client" />

import { useEffect, useState } from 'react';
import { Download, FileCode2 } from 'lucide-react';
import benchmarkSourceUrl from '../../scripts/benchmark-photo-quality.mjs?url&no-inline';
import qualitySourceUrl from '../features/photoQuality.ts?url&no-inline';
import { PublicPhotoBenchmark } from './PublicPhotoBenchmark';
import { PhotoRegionBenchmark } from './PhotoRegionBenchmark';
import { publicAsset } from '../features/publicAsset';
import './PortfolioMethod.css';

type BenchmarkGroup = {
  exposureFactor: number;
  blurRadius: number;
  sampleCount: number;
  medianMeanLuma: number;
  medianDarkPercent: number;
  medianBlurScore: number;
  flaggedDark: number;
  flaggedBlur: number;
  baselineFlaggedDark: number;
};

type BenchmarkCase = {
  id: string;
  meanLuma: number;
  darkPercent: number;
  blurScore: number;
  issues: string[];
  baselineDark: boolean;
};

type Benchmark = {
  schemaVersion: number;
  command: string;
  method: {
    size: { width: number; height: number };
    textureCount: number;
    sampleCount: number;
    meanLumaBaselineThreshold: number;
  };
  groups: BenchmarkGroup[];
  edgeCases: BenchmarkCase[];
};

const benchmarkUrl = publicAsset('benchmark/photo-quality.json');
const enginesUrl = publicAsset('benchmark/photo-quality-engines.json');
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

const stressCases: Record<string, { label: string; description: string }> = {
  'mixed-light': {
    label: '明暗并存',
    description:
      '局部高亮会拉高平均亮度。暗像素占比提供了分布信息，可以提示暗区面积较大的画面。',
  },
  'smooth-surface': {
    label: '平滑表面',
    description:
      '墙面或空白标签天然缺少边缘。边缘方差低时，还需要查看需要交付的细节能否辨认。',
  },
  'blurred-grid': {
    label: '模糊网格',
    description:
      '模拟有边缘的主体失焦。检查图中的边缘响应衰减对模糊提示的影响。',
  },
  'blurred-grid-with-noise': {
    label: '模糊叠加噪声',
    description:
      '噪声会产生新的高频变化，有时能抬高边缘方差。拍摄对象仍然可能模糊。',
  },
};

function issueText(issues: string[]) {
  const labels: Record<string, string> = { dark: '偏暗', blur: '疑似模糊' };
  return (
    issues.map((issue) => labels[issue] ?? issue).join('、') || '未触发提示'
  );
}

function BenchmarkResults({ data }: { data: Benchmark }) {
  const [selectedId, setSelectedId] = useState('mixed-light');
  const [exposure, setExposure] = useState(1);
  const activeCase =
    data.edgeCases.find(({ id }) => id === selectedId) ?? data.edgeCases[0];
  const { method } = data;
  const exposureLevels = [
    ...new Set(data.groups.map((group) => group.exposureFactor)),
  ];
  const chartGroups = data.groups.filter(
    (group) => group.exposureFactor === exposure,
  );
  const sharpControl = data.groups.find(
    ({ exposureFactor, blurRadius }) =>
      exposureFactor === 1 && blurRadius === 0,
  );
  const blurredControl = data.groups.find(
    ({ exposureFactor, blurRadius }) =>
      exposureFactor === 1 && blurRadius === 5,
  );
  const darkControl = data.groups.find(
    ({ exposureFactor, blurRadius }) =>
      exposureFactor === 0.28 && blurRadius === 0,
  );

  return (
    <>
      <p className="method-subtext">
        对 {method.textureCount} 种程序生成的纹理组合曝光和模糊强度，共{' '}
        {method.sampleCount} 个 {method.size.width} × {method.size.height} px
        受控样本。 对照组只看平均亮度，阈值为 {method.meanLumaBaselineThreshold}
        。下表给出每组中位数和触发提示的张数。
      </p>
      <figure className="method-chart" aria-labelledby="method-chart-title">
        <figcaption id="method-chart-title">
          相同曝光下，触发模糊提示的张数
        </figcaption>
        <div
          className="method-case-picker"
          role="group"
          aria-label="选择曝光倍率"
        >
          {exposureLevels.map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={exposure === level}
              onClick={() => setExposure(level)}
            >
              {level}× 曝光
            </button>
          ))}
        </div>
        <ul className="method-chart-bars" aria-live="polite">
          {chartGroups.map((group) => (
            <li key={group.blurRadius}>
              <span>{group.blurRadius} px 模糊</span>
              <span className="method-chart-track" aria-hidden="true">
                <i
                  style={{
                    width: `${(100 * group.flaggedBlur) / group.sampleCount}%`,
                  }}
                />
              </span>
              <strong>
                {group.flaggedBlur} / {group.sampleCount}
              </strong>
            </li>
          ))}
        </ul>
      </figure>
      <div
        className="method-table-scroll"
        tabIndex={0}
        role="region"
        aria-label="可横向滚动的分组实验表"
      >
        <table className="method-table">
          <caption className="method-visually-hidden">
            分组曝光和模糊实验结果
          </caption>
          <thead>
            <tr>
              <th scope="col">曝光倍率</th>
              <th scope="col">模糊半径</th>
              <th scope="col">亮度</th>
              <th scope="col">暗像素</th>
              <th scope="col">边缘方差</th>
              <th scope="col">偏暗提示</th>
              <th scope="col">仅看亮度</th>
              <th scope="col">模糊提示</th>
            </tr>
          </thead>
          <tbody>
            {data.groups.map((group) => (
              <tr key={`${group.exposureFactor}-${group.blurRadius}`}>
                <th scope="row">{group.exposureFactor}×</th>
                <td>{group.blurRadius} px</td>
                <td>{number.format(group.medianMeanLuma)}</td>
                <td>{number.format(group.medianDarkPercent)}%</td>
                <td>{number.format(group.medianBlurScore)}</td>
                <td>
                  {group.flaggedDark} / {group.sampleCount}
                </td>
                <td>
                  {group.baselineFlaggedDark} / {group.sampleCount}
                </td>
                <td>
                  {group.flaggedBlur} / {group.sampleCount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sharpControl && blurredControl && darkControl && (
        <p className="method-aside">
          在原曝光下，将方框模糊半径从 0 增至 5 px，边缘方差中位数由{' '}
          {number.format(sharpControl.medianBlurScore)} 降至{' '}
          {number.format(blurredControl.medianBlurScore)}。 曝光降到 0.28
          倍且未叠加模糊时，暗区规则提示 {darkControl.flaggedDark}{' '}
          张，仅看平均亮度提示 {darkControl.baselineFlaggedDark} 张，组内共{' '}
          {darkControl.sampleCount} 张。
        </p>
      )}
      {activeCase && (
        <div className="method-cases">
          <h3>边界样本</h3>
          <div
            className="method-case-picker"
            role="group"
            aria-label="选择边界样本"
          >
            {data.edgeCases.map(({ id }) => (
              <button
                type="button"
                key={id}
                aria-pressed={id === activeCase.id}
                onClick={() => setSelectedId(id)}
              >
                {stressCases[id]?.label ?? id}
              </button>
            ))}
          </div>
          <div className="method-case-result" aria-live="polite">
            <p>{stressCases[activeCase.id]?.description}</p>
            <dl className="method-case-values">
              <div>
                <dt>平均亮度</dt>
                <dd>{number.format(activeCase.meanLuma)}</dd>
              </div>
              <div>
                <dt>暗像素</dt>
                <dd>{number.format(activeCase.darkPercent)}%</dd>
              </div>
              <div>
                <dt>边缘方差</dt>
                <dd>{number.format(activeCase.blurScore)}</dd>
              </div>
              <div>
                <dt>当前规则</dt>
                <dd>{issueText(activeCase.issues)}</dd>
              </div>
              <div>
                <dt>仅看亮度</dt>
                <dd>{activeCase.baselineDark ? '偏暗' : '未触发提示'}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
      <details className="method-reproduce">
        <summary>
          <FileCode2 size={16} aria-hidden="true" />
          复现实验
        </summary>
        <p>
          用 Node.js 24 执行。将脚本放入 <code>scripts/</code>，测量源码放入{' '}
          <code>src/features/</code>，再在根目录运行命令。
        </p>
        <p className="method-source-links">
          <a href={benchmarkSourceUrl} download="benchmark-photo-quality.mjs">
            下载实验脚本
          </a>
          <a href={qualitySourceUrl} download="photoQuality.ts">
            下载测量源码
          </a>
        </p>
        <pre>
          <code>{data.command}</code>
        </pre>
      </details>
    </>
  );
}

const engineNames = {
  chromium: 'Chromium',
  firefox: 'Firefox',
  webkit: 'WebKit',
};
type EngineReport = {
  differentHints: string[];
  runs: {
    engine: keyof typeof engineNames;
    version: string;
    photos: Record<string, { blurScore: number | null; hint: string }>;
    stripes: { passed: boolean };
  }[];
};

function EngineComparison() {
  const [report, setReport] = useState<EngineReport | 'failed'>();
  const example = 'equipment-02.webp';
  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(enginesUrl, { signal: request.signal });
        if (!response.ok) throw new Error('Report unavailable');
        const data: EngineReport = await response.json();
        if (
          !Array.isArray(data.differentHints) ||
          data.runs.length !== 3 ||
          !data.runs.every((run) => run.photos[example] && run.stripes)
        )
          throw new Error('Invalid report');
        if (!request.signal.aborted) setReport(data);
      } catch {
        if (!request.signal.aborted) setReport('failed');
      }
    }
    void load();
    return () => request.abort();
  }, []);

  return (
    <section className="method-section" aria-labelledby="method-engines-title">
      <div className="method-section-heading">
        <h2 id="method-engines-title">跨浏览器对照</h2>
        <a
          className="method-download"
          href={enginesUrl}
          download="photo-quality-engines.json"
        >
          <Download size={16} aria-hidden="true" />
          跨浏览器实验 JSON
        </a>
      </div>
      {!report && <p role="status">正在读取跨浏览器实验…</p>}
      {report === 'failed' && (
        <p role="alert">跨浏览器实验数据暂时无法读取。</p>
      )}
      {typeof report === 'object' && (
        <>
          <p className="method-subtext">
            在三种浏览器引擎中向离线工作台导入同一组{' '}
            {Object.keys(report.runs[0].photos).length} 张开放照片，其中{' '}
            {report.differentHints.length}{' '}
            张的提示有差异。下方对比「机件铭牌（模拟低照度）」的清晰度指标，低于
            85 时提示疑似模糊。
          </p>
          <dl className="method-proof">
            {report.runs.map(({ engine, version, photos }) => (
              <div key={engine}>
                <dt>
                  {engineNames[engine]} {version}
                </dt>
                <dd>
                  <strong>{photos[example].blurScore ?? '无法测量'}</strong>
                  <span>{photos[example].hint}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="method-subtext">
            浏览器解码和缩放可能改变边缘响应。样本没有现场可用性标签，无法据此判断哪种引擎更准确。
          </p>
          <p className="method-aside">
            {report.runs.every((run) => run.stripes.passed)
              ? '在 4000 × 800 px 合成条纹图中，顶部 1% 的全宽选区缩放后只剩一行像素。三种引擎均提示「清晰度样本不足」。将高度扩大到 10% 后，三者均能测量，且未提示模糊。'
              : '部分引擎未通过窄选区测试，逐次结果见实验数据。'}
          </p>
        </>
      )}
    </section>
  );
}

export function PortfolioMethod() {
  const [result, setResult] = useState<Benchmark | 'pending' | 'failed'>(
    'pending',
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadBenchmark() {
      try {
        const response = await fetch(benchmarkUrl, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Benchmark unavailable');
        const data: Benchmark = await response.json();
        if (
          data.schemaVersion !== 1 ||
          !data.method ||
          !Array.isArray(data.groups) ||
          !Array.isArray(data.edgeCases)
        ) {
          throw new Error('Invalid benchmark');
        }
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setResult('failed');
      }
    }
    void loadBenchmark();
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="portfolio-method">
      <header className="method-intro">
        <h1>技术说明</h1>
        <p>
          浏览器如何筛查一批照片，提示何时需要人工确认，以及完整版如何运行真实推理。
        </p>
      </header>

      <section
        className="method-section"
        aria-labelledby="method-pipeline-title"
      >
        <h2 id="method-pipeline-title">浏览器上的照片质检</h2>
        <ol className="method-flow">
          <li>
            <strong>本地解码</strong>
            <span>校验格式，一次处理一张原图</span>
          </li>
          <li>
            <strong>提取指标</strong>
            <span>等比缩小，分析长边最高 256 px</span>
          </li>
          <li>
            <strong>给出提示</strong>
            <span>筛出偏暗和疑似模糊的照片</span>
          </li>
          <li>
            <strong>人工复核</strong>
            <span>对照细节，导出补拍清单</span>
          </li>
        </ol>
        <dl className="method-metrics">
          <div>
            <dt>平均亮度</dt>
            <dd>
              用 Rec. 709 的近似权重计算亮度，忽略 Alpha 低于 128
              的像素，再取均值。
            </dd>
          </div>
          <div>
            <dt>暗像素占比</dt>
            <dd>统计亮度低于 48 的像素。默认达到 60% 时提示偏暗。</dd>
          </div>
          <div>
            <dt>拉普拉斯方差</dt>
            <dd>
              用四邻域变化估计边缘响应。默认低于 85 时提示疑似模糊。
              若显示「清晰度样本不足」，请扩大选区再测量。
            </dd>
          </div>
        </dl>
        <p className="method-aside">
          提示用于挑出值得复核的照片。遇到低纹理、夜景或噪声画面时，以原图中需要交付的细节为准。
        </p>
      </section>

      <PublicPhotoBenchmark />
      <PhotoRegionBenchmark />
      <EngineComparison />

      <section
        className="method-section"
        aria-labelledby="method-benchmark-title"
      >
        <div className="method-section-heading">
          <h2 id="method-benchmark-title">受控图像实验</h2>
          {typeof result === 'object' && (
            <a
              className="method-download"
              href={benchmarkUrl}
              download="photo-quality-benchmark.json"
            >
              <Download size={16} aria-hidden="true" />
              原始数据 JSON
            </a>
          )}
        </div>
        {result === 'pending' && (
          <p role="status" className="method-subtext">
            正在读取实验数据…
          </p>
        )}
        {result === 'failed' && (
          <div className="method-load-error" role="alert">
            <p>实验数据暂时无法读取。</p>
            <button
              type="button"
              onClick={() => {
                setResult('pending');
                setAttempt((value) => value + 1);
              }}
            >
              重试
            </button>
          </div>
        )}
        {typeof result === 'object' && <BenchmarkResults data={result} />}
      </section>

      <section className="method-section" aria-labelledby="method-model-title">
        <div className="method-section-heading">
          <h2 id="method-model-title">完整版推理验收</h2>
          <a href="#workbench">查看模拟业务流程</a>
        </div>
        <p className="method-subtext">
          登录后的完整系统接收已配准的 RGB、红外和 16
          位深度图，用固定融合参数生成检测输入，再由隔离的 CPU 进程运行 Co-DETR
          + Swin-L。
        </p>
        <dl className="method-proof">
          <div>
            <dt>融合图最大像素差</dt>
            <dd>
              <strong>0</strong>
              <span>同一张图与已有中间结果逐像素比较</span>
            </dd>
          </div>
          <div>
            <dt>单样本模型计算</dt>
            <dd>
              <strong>
                32.38 <small>秒</small>
              </strong>
              <span>CPU 8 线程，模型额外加载 6.61 秒</span>
            </dd>
          </div>
          <div>
            <dt>重复提交</dt>
            <dd>
              <strong>
                1 <small>条任务</small>
              </strong>
              <span>同租户、同幂等键与相同参数</span>
            </dd>
          </div>
        </dl>
        <dl className="method-decisions">
          <div>
            <dt>异步执行</dt>
            <dd>
              FastAPI 持久化任务，分离的 Worker 在独立进程里推理。SSE 用事件 ID
              恢复进度，人工复核通过版本校验提交。
            </dd>
          </div>
          <div>
            <dt>证据与规则</dt>
            <dd>
              完整且配准的三路输入才融合，普通照片使用
              RGB。区域、连续采样和置信度规则生成待复核候选，Agent
              提供规程引用交由人工核对。
            </dd>
          </div>
          <div>
            <dt>验收范围</dt>
            <dd>
              融合与计算指标来自单张 1920 × 1080
              样本的本机验收。检测精度需要用独立、带人工真值的样本另行测量。
            </dd>
          </div>
        </dl>
      </section>

      <section
        className="method-section method-references"
        aria-labelledby="method-references-title"
      >
        <h2 id="method-references-title">参考资料</h2>
        <ul>
          <li>
            曝光和模糊提示，保留人工取舍。
            <a
              href="https://docs.digikam.org/en/maintenance_tools/maintenance_quality.html"
              target="_blank"
              rel="noreferrer"
            >
              digiKam
            </a>
          </li>
          <li>
            浏览器内处理和输出前对比。
            <a
              href="https://github.com/GoogleChromeLabs/squoosh"
              target="_blank"
              rel="noreferrer"
            >
              Squoosh
            </a>
          </li>
          <li>
            把批次浏览与逐图判断放进同一工作流。
            <a
              href="https://docs.darktable.org/usermanual/5.6/en/lighttable/lighttable-modes/culling/"
              target="_blank"
              rel="noreferrer"
            >
              darktable
            </a>
          </li>
          <li>
            用可检查的图像统计辅助数据质量检查。
            <a
              href="https://docs.roboflow.com/datasets/versions/dataset-health-check"
              target="_blank"
              rel="noreferrer"
            >
              Roboflow
            </a>
          </li>
        </ul>
      </section>
    </main>
  );
}
