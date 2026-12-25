import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChartNoAxesColumn,
  Check,
  CircleStop,
  Download,
  FilePenLine,
  FileCheck2,
  FileUp,
  LockKeyhole,
  Play,
  Scan,
  Timer,
  UserPlus,
  X,
} from 'lucide-react';
import { readDecisions } from './importLists';
import { practiceAnswers, practiceDecisions } from './practice';
import { GroupReport } from './GroupReport';
import {
  codes,
  compare,
  difficulties,
  incidents,
  intentions,
  nameFor,
  outcome,
  resultsCsv,
  schedule,
} from './scoring';
import type { Answers, Batch, Decisions, Result, Round } from './scoring';
import './recorder.css';

function save(name: string, csv: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function Options({
  label,
  value,
  options,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  placeholder: string;
  onChange: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function Setup({
  id,
  setId,
  answers,
  setAnswers,
  begin,
  rehearse,
}: {
  id: string;
  setId: (id: string) => void;
  answers: Answers;
  setAnswers: (a: Answers) => void;
  begin: () => void;
  rehearse: () => void;
}) {
  const valid = /^\d{1,4}$/.test(id) && Number(id) > 0;
  const [verified, setVerified] = useState(false);
  const rounds = valid ? schedule(Number(id)) : [];
  function toggle(code: string) {
    setAnswers({ ...answers, [code]: !answers[code] });
    setVerified(false);
  }
  return (
    <>
      <div className="line">
        <h1>试用准备</h1>
        <button onClick={rehearse}>
          <Play />
          先演练一次
        </button>
      </div>
      <div className="plan">
        <label>
          匿名编号
          <span className="prefix">
            P
            <input
              value={id}
              inputMode="numeric"
              aria-invalid={!valid}
              aria-label="匿名编号"
              onChange={(e) => setId(e.target.value)}
            />
          </span>
        </label>
        {valid ? (
          rounds.map(({ batch, tool }, index) => (
            <div key={batch}>
              <small>第{index + 1}轮</small>
              <strong>
                {batch} 批 · {tool}
              </strong>
            </div>
          ))
        ) : (
          <p role="alert">请填 01 至 9999 的数字编号。</p>
        )}
      </div>
      <div className="line">
        <h2>参考答案</h2>
        <button
          className="quiet"
          onClick={() =>
            save('平时的看图工具-补拍清单.csv', '\uFEFF文件编号,补拍要求\r\n')
          }
        >
          <Download />
          日常清单模板
        </button>
      </div>
      <div className="batches">
        {(['A', 'B'] as Batch[]).map((batch) => {
          const names = codes(batch);
          const total = names.filter((key) => answers[key]).length;
          return (
            <section key={batch} aria-label={batch + ' 批参考答案'}>
              <div className="line">
                <h3>{batch} 批</h3>
                <span>
                  可用 {8 - total} · 应补拍 {total}
                </span>
              </div>
              <div className="codes">
                {names.map((code) => (
                  <button
                    key={code}
                    aria-label={code}
                    aria-pressed={answers[code]}
                    className="code"
                    onClick={() => toggle(code)}
                  >
                    <strong>{code}</strong>
                    <span>{answers[code] ? '应补拍' : '可用'}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <label className="confirm">
        <input
          type="checkbox"
          checked={verified}
          onChange={(e) => setVerified(e.target.checked)}
        />
        本次为正式试用，已核对两批共 16 张授权照片的编号与参考答案
      </label>
      <div className="actions">
        <button
          className="primary"
          disabled={!valid || !verified}
          onClick={begin}
        >
          锁定参考答案
          <ArrowRight />
        </button>
      </div>
    </>
  );
}

function Stopwatch({
  round,
  onStop,
}: {
  round: Round;
  onStop: (s: number) => void;
}) {
  const [start, setStart] = useState<number>();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (start === undefined) return;
    const timer = window.setInterval(
      () => setElapsed(Math.floor((performance.now() - start) / 1000)),
      250,
    );
    return () => clearInterval(timer);
  }, [start]);
  const pad = (num: number) => String(num).padStart(2, '0');
  return (
    <section className="timing">
      <h2>
        {round.batch} 批 · {round.tool}
      </h2>
      <p>
        {round.batch}01 至 {round.batch}08
      </p>
      <output aria-live="off">
        {pad(Math.floor(elapsed / 60))}:{pad(elapsed % 60)}
      </output>
      {start === undefined ? (
        <button className="primary" onClick={() => setStart(performance.now())}>
          <Play />
          开始计时
        </button>
      ) : (
        <button
          className="stop"
          onClick={() =>
            onStop(
              Math.max(0.001, Math.round(performance.now() - start) / 1000),
            )
          }
        >
          <CircleStop />
          停止计时
        </button>
      )}
    </section>
  );
}

function Score({
  round,
  answers,
  seconds,
  onSave,
  practice,
  onCancel,
}: {
  round: Round;
  answers: Answers;
  seconds: number;
  onSave: (result: Result) => void;
  practice: boolean;
  onCancel?: () => void;
}) {
  const [complete, setComplete] = useState<boolean>();
  const [incident, setIncident] = useState('');
  const [judged, setJudged] = useState('');
  const [failed, setFailed] = useState('0');
  const [decisions, setDecisions] = useState<Decisions>();
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [ratings, setRatings] = useState<Answers>({});
  const upload = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const { batch, tool } = round;
  const summary = decisions
    ? compare(batch, answers, decisions, ratings)
    : undefined;
  const incompleteValid =
    incident &&
    (!judged || /^[0-8]$/.test(judged)) &&
    /^[0-8]$/.test(failed) &&
    Number(judged) + Number(failed) <= 8;
  const ready = complete
    ? confirmed && summary && !summary.pending
    : complete === false && incompleteValid;
  function clearImport() {
    upload.current++;
    setDecisions(undefined);
    setRatings({});
    setConfirmed(false);
    setError('');
  }
  async function load(file: File) {
    clearImport();
    const token = upload.current;
    try {
      if (file.size > 1024 * 1024)
        throw new Error('文件超过 1 MB，请检查是否选错清单。');
      const text = await file.text().catch(() => {
        throw new Error('文件读取失败，请重新选择。');
      });
      if (token === upload.current)
        setDecisions(readDecisions(text, batch, tool));
    } catch (reason) {
      if (token === upload.current)
        setError(reason instanceof Error ? reason.message : '清单无法解析。');
    }
  }
  return (
    <>
      <div className="line summary">
        <h2>
          {batch} 批 · {tool}
        </h2>
        <span>
          <Timer />
          {seconds} 秒
        </span>
      </div>
      {onCancel && (
        <p className="warn">保留原用时。确认更正后请以最新记录为准。</p>
      )}
      <div className="line choices">
        <div role="group" aria-label="完成情况">
          {[true, false].map((value) => (
            <button
              key={String(value)}
              aria-pressed={complete === value}
              onClick={() => {
                if (complete === value) return;
                clearImport();
                setComplete(value);
                setIncident('');
                setJudged('');
                setFailed('0');
              }}
            >
              {value ? '完成交接' : '未完成'}
            </button>
          ))}
        </div>
        <Options
          label="异常或求助"
          placeholder={complete === false ? '请选择原因' : '无'}
          options={incidents}
          value={incident}
          onChange={setIncident}
        />
      </div>
      {complete === false && (
        <div className="line counts">
          <label>
            已判定张数
            <input
              type="number"
              min="0"
              max="8"
              placeholder="不确定可留空"
              value={judged}
              onChange={(e) => setJudged(e.target.value)}
            />
          </label>
          <label>
            仍读取失败张数
            <input
              type="number"
              min="0"
              max="8"
              value={failed}
              onChange={(e) => setFailed(e.target.value)}
            />
          </label>
          {Number(judged) + Number(failed) > 8 && (
            <p role="alert">两项合计不能超过 8 张。</p>
          )}
        </div>
      )}
      {complete && (
        <>
          <div className="line upload">
            {practice ? (
              <button
                onClick={() => {
                  clearImport();
                  setDecisions(practiceDecisions(batch));
                  setConfirmed(true);
                }}
              >
                <FileCheck2 />
                载入模拟清单
              </button>
            ) : (
              <>
                <button onClick={() => input.current?.click()}>
                  <FileUp />
                  {tool === 'VisionOps'
                    ? '导入整批复核记录'
                    : '导入日常补拍清单'}
                </button>
                <input
                  hidden
                  type="file"
                  accept=".csv,text/csv"
                  ref={input}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void load(file);
                  }}
                />
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {decisions && (
              <span>
                清单补拍{' '}
                {Object.values(decisions).filter((d) => d.retake).length} 张
              </span>
            )}
          </div>
          {decisions && (
            <>
              {!practice && (
                <label className="confirm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  已逐张判完 8 张，读取失败为 0，保存的补拍项与本次交接一致
                </label>
              )}
              {confirmed && summary && (
                <>
                  <div className="checks" role="group" aria-label="逐张对照">
                    <div className="row headings">
                      <span>编号</span>
                      <span>参考答案</span>
                      <span>交接结果</span>
                      <span>补拍要求</span>
                      <span>写清目标和动作</span>
                    </div>
                    {codes(batch).map((code) => {
                      const { note, retake } = decisions[code];
                      const result = outcome(answers[code], retake);
                      return (
                        <div key={code} className="row">
                          <strong>{code}</strong>
                          <span>{answers[code] ? '应补拍' : '可用'}</span>
                          <span
                            className={
                              result === '漏补' || result === '误退'
                                ? 'warn'
                                : 'good'
                            }
                          >
                            {result}
                          </span>
                          <span className="note">{note || '—'}</span>
                          <span>
                            {retake &&
                              answers[code] &&
                              (note.trim() ? (
                                <span
                                  className="rating"
                                  role="group"
                                  aria-label={code + ' 备注可执行性'}
                                >
                                  {[true, false].map((v) => (
                                    <button
                                      key={String(v)}
                                      aria-pressed={ratings[code] === v}
                                      onClick={() =>
                                        setRatings({ ...ratings, [code]: v })
                                      }
                                    >
                                      {v ? '是' : '否'}
                                    </button>
                                  ))}
                                </span>
                              ) : (
                                '无备注'
                              ))}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="totals">
                    漏补 {summary.counts.misses} · 误退{' '}
                    {summary.counts.falseRetakes} · 正确补拍{' '}
                    {summary.counts.correct}
                    {summary.pending > 0 && (
                      <span className="warn">
                        {' '}
                        · {summary.pending} 条备注待评
                      </span>
                    )}
                  </p>
                </>
              )}
            </>
          )}
        </>
      )}
      <div className="actions">
        {onCancel && <button onClick={onCancel}>取消更正</button>}
        <button
          disabled={!ready}
          className="primary"
          onClick={() =>
            onSave({
              seconds,
              incident,
              judged: complete ? 8 : judged === '' ? null : Number(judged),
              failed: complete ? 0 : Number(failed),
              counts: complete ? summary?.counts : undefined,
            })
          }
        >
          <Check />
          {onCancel ? '确认更正' : '记下本轮'}
        </button>
      </div>
    </>
  );
}

export function Recorder() {
  const [reportOpen, setReportOpen] = useState(false);
  const [practice, setPractice] = useState(false);
  const [correcting, setCorrecting] = useState<number | null>(null);
  const [id, setId] = useState('01');
  const [answers, setAnswers] = useState<Answers>(() =>
    Object.fromEntries(
      [...codes('A'), ...codes('B')].map((code) => [code, false]),
    ),
  );
  const [stage, setStage] = useState<'setup' | 'timer' | 'score' | 'review'>(
    'setup',
  );
  const [seconds, setSeconds] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [difficulty, setDifficulty] = useState('');
  const [intention, setIntention] = useState('');
  const [exported, setExported] = useState(false);
  const rounds = stage === 'setup' ? [] : schedule(practice ? 1 : Number(id));
  const current = correcting ?? results.length;
  const round = rounds[current];
  const step =
    stage === 'setup'
      ? 0
      : stage === 'review' && results.length === 2
        ? 3
        : stage === 'review'
          ? 1
          : current + 1;
  const needsSave =
    !practice && stage !== 'setup' && (!exported || correcting !== null);
  useEffect(() => {
    if (!needsSave) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [needsSave]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stage, reportOpen]);
  function reset() {
    if (needsSave && !confirm('当前记录尚未导出。放弃本人的计时和记录？'))
      return;
    if (!practice && results.length) {
      setId(Number(id) === 9999 ? '' : String(Number(id) + 1).padStart(2, '0'));
    }
    setPractice(false);
    setCorrecting(null);
    setSeconds(0);
    setResults([]);
    setStage('setup');
    setDifficulty('');
    setIntention('');
    setExported(false);
  }
  return (
    <>
      <header>
        <div className="wrap">
          <span className="brand">
            <Scan /> VisionOps
          </span>
          <span>试用记录</span>
          <span className="private">
            <LockKeyhole />
            离线 · 仅本机
          </span>
        </div>
      </header>
      {reportOpen ? (
        <GroupReport onClose={() => setReportOpen(false)} />
      ) : (
        <main className="wrap">
          <div className="recorder-steps">
            <ol>
              {[
                '准备',
                '第一轮',
                '第二轮',
                practice ? '演练小结' : '匿名记录',
              ].map((text, i) => (
                <li
                  key={text}
                  aria-current={i === step ? 'step' : undefined}
                  className={i < step ? 'done' : ''}
                >
                  <span>{i < step ? <Check /> : i + 1}</span>
                  {text}
                </li>
              ))}
            </ol>
            {!practice &&
              (stage === 'setup' ||
                (stage === 'review' && results.length === 2)) && (
                <button className="quiet" onClick={() => setReportOpen(true)}>
                  <ChartNoAxesColumn />
                  多人汇总
                </button>
              )}
          </div>
          {practice && (
            <div className="line rehearsal">
              <strong>演练中 · 模拟数据不计入试用</strong>
              <button className="quiet" onClick={reset}>
                <X />
                退出演练
              </button>
            </div>
          )}
          {stage === 'setup' ? (
            <Setup
              id={id}
              setId={setId}
              answers={answers}
              setAnswers={setAnswers}
              begin={() => setStage('timer')}
              rehearse={() => {
                setPractice(true);
                setStage('timer');
              }}
            />
          ) : (
            <>
              <div className="line">
                <h1>
                  {stage === 'review'
                    ? results.length === 2
                      ? practice
                        ? '演练小结'
                        : '匿名记录'
                      : '第一轮已记录'
                    : '第' +
                      (current + 1) +
                      '轮' +
                      (correcting !== null
                        ? '更正'
                        : stage === 'score'
                          ? '核对'
                          : '计时')}
                </h1>
                {!practice && (
                  <span className="person">{nameFor(Number(id))}</span>
                )}
              </div>
              {stage === 'timer' && (
                <Stopwatch
                  round={round}
                  onStop={(s) => {
                    setSeconds(s);
                    setStage('score');
                  }}
                />
              )}
              {stage === 'score' && (
                <Score
                  round={round}
                  practice={practice}
                  answers={practice ? practiceAnswers : answers}
                  seconds={
                    correcting === null ? seconds : results[correcting].seconds
                  }
                  onCancel={
                    correcting === null
                      ? undefined
                      : () => {
                          setCorrecting(null);
                          setStage('review');
                        }
                  }
                  onSave={(value) => {
                    setResults(
                      correcting === null
                        ? [...results, value]
                        : results.map((item, i) =>
                            i === correcting ? value : item,
                          ),
                    );
                    setCorrecting(null);
                    setStage('review');
                    setExported(false);
                  }}
                />
              )}
              {stage === 'review' && (
                <>
                  {results.map(({ counts, judged, failed, seconds }, i) => (
                    <section key={i} className="record">
                      <div className="line">
                        <h2>
                          {rounds[i].batch} 批 · {rounds[i].tool}
                        </h2>
                        <span>
                          <Timer />
                          {seconds} 秒
                          <button
                            className="quiet"
                            aria-label={'更正第' + (i + 1) + '轮'}
                            onClick={() => {
                              setCorrecting(i);
                              setStage('score');
                            }}
                          >
                            <FilePenLine />
                            更正
                          </button>
                        </span>
                      </div>
                      {counts ? (
                        <p>
                          漏补 {counts.misses} · 误退 {counts.falseRetakes} ·
                          正确补拍 {counts.correct} · 可执行备注{' '}
                          {counts.correct
                            ? counts.actionable + '/' + counts.correct
                            : '无适用项'}
                        </p>
                      ) : (
                        <p className="warn">
                          未完成 · 已判定 {judged ?? '未知'} · 读取失败 {failed}
                        </p>
                      )}
                    </section>
                  ))}
                  {results.length === 2 ? (
                    !practice && (
                      <div className="line feedback">
                        <Options
                          label="最卡的一步"
                          value={difficulty}
                          placeholder="未反馈"
                          options={difficulties}
                          onChange={(v) => {
                            setDifficulty(v);
                            setExported(false);
                          }}
                        />
                        <Options
                          label="下次收图时"
                          value={intention}
                          placeholder="未反馈"
                          options={intentions}
                          onChange={(v) => {
                            setIntention(v);
                            setExported(false);
                          }}
                        />
                      </div>
                    )
                  ) : (
                    <p>
                      下一轮 · {round.batch} 批 · {round.tool}
                    </p>
                  )}
                  <div className="actions">
                    {!practice && results.length === 2 && (
                      <button onClick={reset}>
                        <UserPlus />
                        下一位
                      </button>
                    )}
                    {!practice && (
                      <button
                        className={results.length === 2 ? 'primary' : ''}
                        onClick={() => {
                          save(
                            'VisionOps-' +
                              nameFor(Number(id)) +
                              (results.length === 1 ? '-单轮' : '') +
                              '.csv',
                            resultsCsv(
                              Number(id),
                              results,
                              difficulty,
                              intention,
                            ),
                          );
                          setExported(true);
                        }}
                      >
                        <Download />
                        {results.length === 2 ? '导出匿名记录' : '导出单轮记录'}
                      </button>
                    )}
                    {practice && results.length === 2 && (
                      <button className="primary" onClick={reset}>
                        <Check />
                        完成演练
                      </button>
                    )}
                    {results.length === 1 && (
                      <button
                        className="primary"
                        onClick={() => {
                          setStage('timer');
                          setExported(false);
                        }}
                      >
                        进入第二轮
                        <ArrowRight />
                      </button>
                    )}
                  </div>
                  {exported && (
                    <p role="status">
                      <FileCheck2 />
                      已生成 {results.length} 轮匿名记录
                    </p>
                  )}
                </>
              )}
              {!practice &&
                correcting === null &&
                !(stage === 'review' && results.length === 2) && (
                  <button className="quiet exit" onClick={reset}>
                    结束本次记录
                  </button>
                )}
            </>
          )}
        </main>
      )}
    </>
  );
}
