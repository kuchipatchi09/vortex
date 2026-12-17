import { useState, useEffect, useMemo, useRef } from "react";
import type { Snapshot } from "../services/oceanApi";
import type { Config, Route } from "../engine/physics";
import type { TrainingResult } from "../algorithms/qlearning";
import OptimizationBenchmark from "./OptimizationBenchmark";
import TrainingInsights, { type RouteComparison } from "./TrainingInsights";
import {
  levels,
  defaults,
  model,
  names,
  colors,
  type Settings,
} from "../config/experimentConfig";
import { rank } from "../research/navigationSelector";
import { summarize } from "../research/performanceMetrics";
import { crossovers } from "../research/crossoverAnalysis";
import { aggregate, detail, download } from "../research/experimentExport";
import type { Trial } from "../research/monteCarlo";
import { Control } from "./Controls";
import { Chart, fmt, type Metric } from "./ComparisonChart";
import { Recommendation } from "./NavigationRecommendation";
export type Results = TrainingResult & { routes: Route[] };
type Props = {
  open: boolean;
  cfg: Config;
  snapshot: Snapshot;
  layer: (t: Trial[]) => void;
  result: Results;
  active: number;
  select: (i: number) => void;
  close: () => void;
  onCompare: (comparison?: RouteComparison) => void;
};
export default function ResearchMode({
  open,
  cfg,
  snapshot,
  layer,
  result,
  active,
  select,
  close,
  onCompare,
}: Props) {
  const [level, set] = useState(10),
    [s, update] = useState<Settings>(defaults),
    [cache, store] = useState<Record<number, Trial[]>>({});
  const [hover, inspect] = useState<number>(),
    [status, report] = useState(""),
    [paused, pause] = useState(false),
    [version, rerun] = useState(0);
  const [budget, input] = useState(String(s.budget / 1000));
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    worker.current?.terminate();
    worker.current = null;
    store({});
    report("");
    pause(false);
  }, [s.trials, s.budget, version]);
  useEffect(() => {
    if (
      !open ||
      paused ||
      status ||
      (cache[level] && levels.every((n) => cache[n]))
    )
      return;
    const timer = setTimeout(() => {
      const queue = [level, ...levels.filter((n) => n !== level)].filter(
        (n) => !cache[n],
      );
      if (!queue.length) return;
      const init = !worker.current;
      const w =
        worker.current ??
        new Worker(
          new URL("../workers/experiment.worker.ts", import.meta.url),
          { type: "module" },
        );
      worker.current = w;
      report("실험 준비");
      w.onmessage = ({ data }) => {
        if (w !== worker.current) return;
        if (data.done) {
          report("");
          return;
        }
        if (data.rows) store((old) => ({ ...old, [data.level]: data.rows }));
        if (data.count)
          report(
            "실험 " +
              (queue.indexOf(data.level) * s.trials + data.count) * 3 +
              " / " +
              queue.length * s.trials * 3,
          );
      };
      w.onerror = () => {
        pause(true);
        report("실험 오류");
        w.terminate();
        worker.current = null;
      };
      w.postMessage({
        levels: queue,
        trials: s.trials,
        budget: s.budget,
        ...(init ? { cfg, snapshot, q: result.q, plans: result.routes } : {}),
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [s.trials, s.budget, cache, level, open, paused, status, version]);
  const data = useMemo(
    () => Object.values(cache).map((rows) => summarize(rows, s)),
    [cache, s],
  );
  const current = data.find((row) => row[0].level === level),
    ranked = rank(current ?? [], s.min),
    best = ranked[0]?.alg;
  const marks = crossovers(data),
    complete = levels.every((n) => cache[n]);
  const rows = cache[level];
  useEffect(() => {
    if (open) layer(rows ?? []);
  }, [rows, open]);
  useEffect(() => {
    if (open && best !== undefined) select(best);
  }, [best, level, open, s]);
  if (!open) return null;
  function restart() {
    rerun((n) => n + 1);
  }
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    pause(true);
    report("");
  }
  return (
    <>
      <div className="researchTools">
        <div className="legend">
          {names.map((a, i) => (
            <button
              key={i}
              style={{
                color: "var(--series" + i + ")",
                borderColor: active === i ? colors[i] : "transparent",
              }}
              onClick={() => select(i)}
            >
              {a}
            </button>
          ))}
        </div>
        <small>
          합성 평가 · 저밀도 구간 <span>━</span>　실패 <b>●</b>
        </small>
      </div>
      <div className="researchDial">
        <Control dial research value={level} set={set} />
      </div>
      <article>
        <header>
          <button onClick={close}>← NAVIGATION</button>
          <strong>ANALYSIS</strong>
        </header>
        <div className="run">
          <select
            aria-label="반복 횟수"
            value={s.trials}
            onChange={(e) => update({ ...s, trials: +e.target.value })}
          >
            {[10, 50, 100].map((n, i) => (
              <option value={n} key={n}>
                {["빠른", "기본", "연구"][i]} · {n}회
              </option>
            ))}
          </select>
          <small>
            {status ||
              (paused
                ? "중단됨"
                : current && complete
                  ? "완료 · " + data.length * s.trials * 3 + "회"
                  : "대기 중")}
          </small>
          {status && !paused ? (
            <button onClick={stop}>중단</button>
          ) : (
            <button onClick={restart}>재실행</button>
          )}
        </div>
        <div className="params">
          <label>
            예산 kWh
            <input
              type="number"
              min="1"
              value={budget}
              onChange={(e) => input(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={() => {
                if (+budget > 0) update({ ...s, budget: +budget * 1000 });
                else input(String(s.budget / 1000));
              }}
            />
          </label>
          {(["min", "energy", "risk"] as const).map((k, i) => (
            <label key={k}>
              {["최소 도달", "에너지", "안정성"][i]} %
              <input
                type="number"
                min="0"
                max="100"
                value={s[k]}
                onChange={(e) =>
                  update({
                    ...s,
                    [k]: Math.max(
                      0,
                      Math.min(
                        100 -
                          (k === "min"
                            ? 0
                            : k === "energy"
                              ? s.risk
                              : s.energy),
                        +e.target.value,
                      ),
                    ),
                  })
                }
              />
            </label>
          ))}
        </div>
        <small>
          설정 선속 {cfg.speedKnots} kn　시간 가중치{" "}
          {fmt(100 - s.energy - s.risk, 0)}%　임무 {model.hours} h　합성 오차{" "}
          {level}%
        </small>
        {current ? (
          <>
            <Recommendation ranked={ranked} />
            <div className="comparison">
              <table>
                <thead>
                  <tr>
                    {[
                      "항법",
                      "도달률",
                      "평균 kWh",
                      "직진 대비",
                      "시간 h",
                      "이탈 m",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {current.map((a, i) => (
                    <tr key={i}>
                      <td style={{ color: "var(--series" + i + ")" }}>
                        {names[i]}
                      </td>
                      <td>{fmt(a.success * 100)}%</td>
                      <td>{fmt(a.wh / 1000)}</td>
                      <td>
                        {Number.isFinite(a.saving)
                          ? fmt(a.saving) + "%"
                          : "N/A"}
                      </td>
                      <td>{fmt(a.seconds / 3600, 2)}</td>
                      <td>{fmt(a.deviation)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="benchmark-highlight">
              A* 대비 강화학습{" "}
              <strong>
                {Number.isFinite(current[2].astarSaving)
                  ? fmt(current[2].astarSaving, 3) + "%"
                  : "N/A"}
              </strong>
              <small>
                공통 도달 {current[2].astarMatched}/{current[2].n}회
              </small>
            </div>
            <details>
              <summary>에너지 표준편차 · 실패 원인</summary>
              {current.map((a) => (
                <div key={a.alg}>
                  {names[a.alg]}　σ {fmt(a.sd / 1000)} kWh　실패{" "}
                  {fmt(100 * a.failed)}%
                  <br />
                  <small>
                    {["고갈", "시간", "충돌", "이탈", "기타"]
                      .map(
                        (k, i) =>
                          k +
                          " " +
                          fmt(
                            [
                              a.energy,
                              a.timeout,
                              a.collision,
                              a.bounds,
                              a.other,
                            ][i] * 100,
                          ) +
                          "%",
                      )
                      .join(" · ")}
                  </small>
                </div>
              ))}
            </details>
          </>
        ) : (
          <h3>{paused ? "실험 중단" : level + "% 계산 대기 중"}</h3>
        )}
        <details className="training-section">
          <summary>
            학습 성능 및 체크포인트 · {result.checkpoints.length}개
          </summary>
          <TrainingInsights
            result={result}
            snapshot={snapshot}
            onCompare={onCompare}
          />
        </details>
        <OptimizationBenchmark />
        {data.length > 0 && (
          <>
            {(["wh", "success", "j"] as Metric[]).map((metric) => (
              <Chart
                key={metric}
                {...{
                  metric,
                  data,
                  level,
                  hover,
                  set: inspect,
                  min: s.min,
                  marks: marks.map((m) => m.at),
                }}
              />
            ))}
            <small>음영은 95% 신뢰구간 · 에너지 t / 도달률 Wilson</small>
            <h3>항법 전환점</h3>
            {!complete
              ? "기본 조건 실험 미완료"
              : marks.length
                ? marks.map((m, i) => (
                    <div key={i}>
                      {names[m.a]} ↔ {names[m.b]}　{m.left}–{m.right}%　
                      {m.clear ? "근사" : "후보"} {fmt(m.at)}%
                    </div>
                  ))
                : "실험 범위 내 전환점 없음"}
            <div className="run">
              <button
                onClick={() =>
                  detail(Object.values(cache).flat(), s, cfg, snapshot)
                }
              >
                개별 CSV ↓
              </button>
              <button onClick={() => aggregate(data, cfg.speedKnots)}>
                집계 CSV ↓
              </button>
              <button
                onClick={() =>
                  download(
                    "vortex.json",
                    JSON.stringify({
                      model,
                      s,
                      cfg,
                      levels: data.map((a) => a[0].level),
                      snapshot,
                    }),
                  )
                }
              >
                설정·예보 ↓
              </button>
            </div>
          </>
        )}
        <small>
          출항 예보 고정 · 합성 AR(1) ρ={model.rho} · 퀸스타2호 출력 기준 추정
          에너지
          <br />
          도달한 항해만 평균에 포함합니다. 실패 비용은 1입니다.
          <br />
          연구용 시뮬레이션이며 실제 운항에 사용할 수 없습니다.
        </small>
      </article>
    </>
  );
}
