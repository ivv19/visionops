import { useEffect, useState } from 'react';
import { publicAsset } from '../features/publicAsset';

type RegionReport = {
  schemaVersion: 1;
  command: string;
  method: { sampleCount: number; measurementCount: number };
  groups: {
    id: string;
    exposureFactor: number;
    sampleCount: number;
    wholeAlerts: number;
    regionAlerts: number;
    medianWholeDarkPercent: number;
    medianRegionDarkPercent: number;
  }[];
};

const reportUrl = publicAsset('benchmark/photo-quality-regions.json');

export function PhotoRegionBenchmark() {
  const [report, setReport] = useState<RegionReport | 'failed'>();

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(reportUrl, { signal: request.signal });
        if (!response.ok) throw new Error('Report unavailable');
        const data: RegionReport = await response.json();
        if (
          data.schemaVersion !== 1 ||
          !data.method ||
          !Array.isArray(data.groups)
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
    <section className="method-section" aria-labelledby="method-region-title">
      <div className="method-section-heading">
        <h2 id="method-region-title">局部曝光对照</h2>
        {typeof report === 'object' && (
          <a
            className="method-download"
            href={reportUrl}
            download="photo-quality-regions.json"
          >
            局部实验 JSON
          </a>
        )}
      </div>
      {!report && (
        <p className="method-subtext" role="status">
          正在读取局部实验…
        </p>
      )}
      {report === 'failed' && (
        <p className="method-subtext" role="alert">
          局部实验数据暂时无法读取。
        </p>
      )}
      {typeof report === 'object' && (
        <>
          <p className="method-subtext">
            对 {report.method.sampleCount}{' '}
            张开放照片预先选定目标区域，仅改变框内亮度。框外像素逐像素核对一致。整图和同一选区共测量{' '}
            {report.method.measurementCount} 次。
          </p>
          <div
            className="method-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="可横向滚动的局部曝光对照表"
          >
            <table className="method-table">
              <caption className="method-visually-hidden">
                相同照片在不同局部曝光下的偏暗提示
              </caption>
              <thead>
                <tr>
                  <th scope="col">框内处理</th>
                  <th scope="col">整图偏暗</th>
                  <th scope="col">选区偏暗</th>
                  <th scope="col">整图暗像素中位数</th>
                  <th scope="col">选区暗像素中位数</th>
                </tr>
              </thead>
              <tbody>
                {report.groups.map((group) => (
                  <tr key={group.id}>
                    <th scope="row">
                      {group.exposureFactor === 1
                        ? '公开原图'
                        : `亮度乘以 ${group.exposureFactor}`}
                    </th>
                    <td>
                      {group.wholeAlerts} / {group.sampleCount}
                    </td>
                    <td>
                      {group.regionAlerts} / {group.sampleCount}
                    </td>
                    <td>{group.medianWholeDarkPercent}%</td>
                    <td>{group.medianRegionDarkPercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="method-aside">
            选区缩小了背景对统计的影响。较轻的两个压暗档位仍未触发提示，实际能否读清铭牌或仪表由复核者判断。报告附来源、框坐标和逐次结果。
          </p>
          <details className="method-reproduce">
            <summary>复跑局部实验</summary>
            <pre>
              <code>{report.command}</code>
            </pre>
          </details>
        </>
      )}
    </section>
  );
}
