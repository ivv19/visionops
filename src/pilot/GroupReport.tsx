import { useRef, useState } from 'react';
import { ArrowLeft, Download, Files, Printer, ChartColumn } from 'lucide-react';
import { resultsCsv } from './scoring';
import { summarizeCsvs } from '../../scripts/pilot/summary-core.mjs';
import type { Summary, Proportion } from '../../scripts/pilot/summary-core.mjs';
import './group-report.css';

function practiceReport() {
  const complete = (
    seconds: number,
    misses: number,
    falseRetakes: number,
    actionable: number,
  ) => ({
    seconds,
    judged: 8,
    failed: 0,
    incident: '',
    counts: { misses, falseRetakes, correct: 3 - misses, actionable },
  });
  return summarizeCsvs([
    resultsCsv(
      1,
      [complete(130, 1, 1, 2), complete(120, 0, 0, 2)],
      '判断补拍',
      '视情况使用',
    ),
    resultsCsv(
      2,
      [complete(135, 1, 1, 1), complete(125, 0, 1, 2)],
      '交接清单',
      '会继续使用',
    ),
    resultsCsv(3, [
      complete(90, 0, 0, 3),
      { seconds: 64, judged: 4, failed: 1, incident: '读取故障' },
    ]),
    resultsCsv(4, [complete(105, 1, 0, 2)]),
  ]);
}

function Measure({ value }: { value: Proportion }) {
  return value.rate === null ? (
    <span>无适用项</span>
  ) : (
    <>
      <strong>{Number((value.rate * 100).toFixed(1))}%</strong>
      <span>
        {value.count} / {value.total} 张
      </span>
    </>
  );
}

function Feedback({
  title,
  options,
  unit,
}: {
  title: string;
  options: Record<string, number>;
  unit: string;
}) {
  const items = Object.entries(options).sort((a, b) => b[1] - a[1]);
  return (
    <div>
      <h3>{title}</h3>
      {items.length ? (
        items.map(([label, value]) => (
          <div key={label} className="line">
            <span>{label}</span>
            <strong>
              {value} {unit}
            </strong>
          </div>
        ))
      ) : (
        <p>无记录</p>
      )}
    </div>
  );
}

function Report({ data }: { data: Summary }) {
  const { coverage: c, time, feedback } = data;
  const delta = time.medianPairedSecondsSaved;
  const excluded = c.participants - c.pairedParticipants;
  const metrics = [
    ['missedRetakes', '漏补率', '应补拍照片'],
    ['falseRetakes', '误退率', '可用照片'],
    ['actionableNotes', '备注可执行率', '正确补拍项'],
  ] as const;
  return (
    <>
      <section className="report-block">
        <h2>参与情况</h2>
        <div className="report-numbers">
          <div>
            <span>参与者</span>
            <strong>{c.participants} 人</strong>
          </div>
          <div>
            <span>完整配对</span>
            <strong>{c.pairedParticipants} 人</strong>
          </div>
          <div>
            <span>缺少一轮</span>
            <strong>{c.participantsMissingRound} 人</strong>
          </div>
          <div>
            <span>两轮均记录但未完成</span>
            <strong>{excluded - c.participantsMissingRound} 人</strong>
          </div>
        </div>
        <p>
          共 {c.recordedRounds} 轮，未完成 {c.incompleteRounds} 轮。{excluded}{' '}
          人未纳入用时与质量对比。
        </p>
      </section>
      {delta === null ? (
        <p className="report-block warn">
          暂无两轮均完成的参与者，无法对比用时和质量。
        </p>
      ) : (
        <>
          <section className="report-block">
            <h2>配对用时</h2>
            <div className="report-time">
              <div>
                <span>每人用时差的中位数</span>
                <strong>
                  {delta === 0
                    ? '两者持平'
                    : 'VisionOps ' +
                      (delta > 0 ? '快 ' : '慢 ') +
                      Number(Math.abs(delta).toFixed(4)) +
                      ' 秒'}
                </strong>
              </div>
              <div className="report-distribution">
                <div className="report-bar" aria-hidden="true">
                  {[time.visionOpsFaster, time.tied, time.visionOpsSlower].map(
                    (n, i) => (
                      <span key={i} style={{ flexGrow: n }} />
                    ),
                  )}
                </div>
                <div className="line">
                  <span className="good">更快 {time.visionOpsFaster} 人</span>
                  <span>持平 {time.tied} 人</span>
                  <span className="warn">更慢 {time.visionOpsSlower} 人</span>
                </div>
              </div>
            </div>
            <p>
              配对中 {c.visionOpsFirst} 人先用 VisionOps，{c.visionOpsBatchA}{' '}
              人用 VisionOps 复核 A 批。
            </p>
          </section>
          <section className="report-block">
            <h2>配对复核质量</h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">指标与分母</th>
                  <th scope="col">日常工具</th>
                  <th scope="col">VisionOps</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map(([key, label, denominator]) => (
                  <tr key={key}>
                    <th scope="row">
                      {label}
                      <span>{denominator}</span>
                    </th>
                    <td>
                      <Measure value={data.comparison[key]} />
                    </td>
                    <td>
                      <Measure value={data.visionOps[key]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      <section className="report-block">
        <h2>全部记录的反馈</h2>
        <div className="report-feedback">
          <Feedback
            title="最卡的一步"
            options={feedback.difficulties}
            unit="人"
          />
          <Feedback
            title="下次收图时"
            options={feedback.intentions}
            unit="人"
          />
          <Feedback
            title="未完成原因"
            options={feedback.unfinishedReasons}
            unit="轮"
          />
        </div>
      </section>
    </>
  );
}

function exportSummary(data: Summary) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2) + '\n'], {
      type: 'application/json',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'VisionOps-匿名汇总.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function GroupReport({ onClose }: { onClose: () => void }) {
  const [practice, setPractice] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<Summary>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function open(files: File[]) {
    if (!files.length || busy) return;
    setReport(undefined);
    setMessage('');
    setBusy(true);
    setPractice(false);
    try {
      const texts: string[] = [];
      for (const [i, file] of files.entries()) {
        if (file.size > 1024 * 1024)
          throw new Error(
            '第 ' + (i + 1) + ' 份超过 1 MB，请核对是否为匿名记录。',
          );
        texts.push(
          await file.text().catch(() => {
            throw new Error('第 ' + (i + 1) + ' 份文件无法读取。');
          }),
        );
      }
      const summary = summarizeCsvs(texts);
      if (!summary.coverage.participants)
        setMessage('这组文件里没有已填写的试用记录。');
      else setReport(summary);
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : '无法汇总这组文件。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="wrap group-report">
      <button className="quiet" onClick={onClose}>
        <ArrowLeft />
        返回记录
      </button>
      <div className="line report-title">
        <h1>多人试用汇总</h1>
        <div className="line">
          <input
            ref={input}
            type="file"
            hidden
            accept=".csv,text/csv"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              void open(files);
            }}
          />
          <button
            className="primary"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <Files />
            {busy ? '汇总中…' : report ? '重新选择记录' : '选择匿名 CSV'}
          </button>
          {report && !practice && (
            <>
              <button onClick={() => exportSummary(report)}>
                <Download />
                导出 JSON
              </button>
              <button onClick={() => window.print()}>
                <Printer />
                打印
              </button>
            </>
          )}
        </div>
      </div>
      {message && <p role="alert">{message}</p>}
      {practice && (
        <p className="report-example warn" role="status">
          模拟数据 · 仅供练习，未开展现场试用
        </p>
      )}
      {report ? (
        <Report data={report} />
      ) : (
        <div className="report-empty">
          <Files />
          <h2>暂无匿名记录</h2>
          <button
            className="quiet"
            disabled={busy}
            onClick={() => {
              setPractice(true);
              setMessage('');
              setReport(practiceReport());
            }}
          >
            <ChartColumn />
            查看模拟报告
          </button>
        </div>
      )}
    </main>
  );
}
