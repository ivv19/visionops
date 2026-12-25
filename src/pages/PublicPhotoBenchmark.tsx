import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { publicAsset } from '../features/publicAsset';

type ResultGroup = {
  id: string;
  sampleCount: number;
  medianBlurScore: number;
  flaggedDark: number;
  meanBaselineFlaggedDark: number;
  flaggedBlur: number;
  newBlurFlags: number;
};

type Report = {
  schemaVersion: number;
  command: string;
  method: { sourceCount: number; measurementCount: number; browser: string };
  groups: ResultGroup[];
  sources: {
    id: string;
    title: string;
    credit: string;
    license: string;
    licenseUrl: string;
    sourceUrl: string;
  }[];
};

const reportUrl = publicAsset('benchmark/photo-quality-real.json');
const label: Record<string, string> = {
  source: '公开原图',
  dim: '压暗至 0.55×',
  dark: '压暗至 0.28×',
  'mild-blur': '2 px 模糊',
  'heavy-blur': '5 px 模糊',
  'dark-and-blur': '压暗并模糊',
};
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

function ReportResults({ report }: { report: Report }) {
  const source = report.groups.find((group) => group.id === 'source');
  const dark = report.groups.find((group) => group.id === 'dark');
  const heavy = report.groups.find((group) => group.id === 'heavy-blur');

  return (
    <>
      <p className="method-subtext">
        选取 NASA 与 Wikimedia Commons 的 {report.method.sourceCount}{' '}
        张实拍照片，每张对照原图和 5 种处理，共 {report.method.measurementCount}{' '}
        次浏览器测量。来源和校验值随报告提供。
      </p>
      {source && dark && heavy && (
        <dl className="method-proof">
          <div>
            <dt>原图模糊提示</dt>
            <dd>
              <strong>
                {source.flaggedBlur}/{source.sampleCount}
              </strong>
              <span>原图同样缺少人工可用性标注</span>
            </dd>
          </div>
          <div>
            <dt>5 px 模糊后触发提示</dt>
            <dd>
              <strong>
                {heavy.flaggedBlur}/{heavy.sampleCount}
              </strong>
              <span>在统一缩放后人为加盒式模糊</span>
            </dd>
          </div>
          <div>
            <dt>仅压暗后新增模糊提示</dt>
            <dd>
              <strong>
                {dark.newBlurFlags}/{dark.sampleCount}
              </strong>
              <span>单独降亮度也能削弱边缘响应</span>
            </dd>
          </div>
        </dl>
      )}
      <div
        className="method-table-scroll"
        tabIndex={0}
        role="region"
        aria-label="可横向滚动的公开照片实验表"
      >
        <table className="method-table">
          <caption className="method-visually-hidden">
            公开照片受控处理分组结果
          </caption>
          <thead>
            <tr>
              <th scope="col">处理方式</th>
              <th scope="col">暗区规则</th>
              <th scope="col">仅看亮度</th>
              <th scope="col">模糊提示</th>
              <th scope="col">边缘方差中位数</th>
            </tr>
          </thead>
          <tbody>
            {report.groups.map((group) => (
              <tr key={group.id}>
                <th scope="row">{label[group.id] ?? group.id}</th>
                <td>
                  {group.flaggedDark} / {group.sampleCount}
                </td>
                <td>
                  {group.meanBaselineFlaggedDark} / {group.sampleCount}
                </td>
                <td>
                  {group.flaggedBlur} / {group.sampleCount}
                </td>
                <td>{number.format(group.medianBlurScore)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="method-aside">
        照片为小规模定向选取，处理条件由程序控制。表中是提示张数，现场准确率与补拍收益仍需真实批次和人工结论来验证。
      </p>
      <details className="method-reproduce">
        <summary>照片来源与复跑命令</summary>
        <p>
          在项目目录运行，脚本下载固定来源并核对文件哈希。测量环境为{' '}
          {report.method.browser}。
        </p>
        <pre>
          <code>{report.command}</code>
        </pre>
        <ul className="method-public-sources">
          {report.sources.map((source) => (
            <li key={source.id}>
              <a href={source.sourceUrl} target="_blank" rel="noreferrer">
                {source.title}
              </a>{' '}
              · {source.credit} ·{' '}
              <a href={source.licenseUrl} target="_blank" rel="noreferrer">
                {source.license}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

export function PublicPhotoBenchmark() {
  const [report, setReport] = useState<Report | 'pending' | 'failed'>(
    'pending',
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(reportUrl, { signal: request.signal });
        if (!response.ok) throw new Error('Report unavailable');
        const data: Report = await response.json();
        if (
          data.schemaVersion !== 1 ||
          !data.method ||
          !Array.isArray(data.groups) ||
          !Array.isArray(data.sources)
        )
          throw new Error('Invalid report');
        if (!request.signal.aborted) setReport(data);
      } catch {
        if (!request.signal.aborted) setReport('failed');
      }
    }
    void load();
    return () => request.abort();
  }, [attempt]);

  return (
    <section className="method-section" aria-labelledby="method-public-title">
      <div className="method-section-heading">
        <h2 id="method-public-title">公开照片实验</h2>
        {typeof report === 'object' && (
          <a
            className="method-download"
            href={reportUrl}
            download="photo-quality-real.json"
          >
            <Download size={16} aria-hidden="true" />
            公开照片实验 JSON
          </a>
        )}
      </div>
      {report === 'pending' && (
        <p className="method-subtext" role="status">
          正在读取公开照片实验…
        </p>
      )}
      {report === 'failed' && (
        <div className="method-load-error" role="alert">
          <p>公开照片实验暂时无法读取。</p>
          <button
            type="button"
            onClick={() => {
              setReport('pending');
              setAttempt((count) => count + 1);
            }}
          >
            重试
          </button>
        </div>
      )}
      {typeof report === 'object' && <ReportResults report={report} />}
    </section>
  );
}
