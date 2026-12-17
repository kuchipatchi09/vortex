import { useEffect, useState } from "react";
import type { LearningProfile } from "../config/learningProfiles";
type Stats = {
  count: number;
  success: number;
  rate: number;
  worst: number;
  meanKWh: number | null;
  meanHours: number | null;
  saving: number | null;
};
type Comparison = { astar: Stats; baseline: Stats; optimized: Stats };
type Report = {
  selectedProfile: LearningProfile;
  forecast: string;
  snapshotSaved: number;
  mission: { speedKnots: number; weight: number };
  tuneHours: number[];
  holdoutHours: number[];
  uncertainties: number[];
  trials: number;
  episodes: number;
  overall: Comparison;
  byHour: ({ hour: number } & Comparison)[];
  byUncertainty: ({ level: number } & Comparison)[];
};
const number = (value: number | null, digits = 1) =>
  value === null ? "N/A" : value.toFixed(digits);
const time = (hours: number | null) =>
  hours === null ? "N/A" : number(hours, 3) + " h";
export default function OptimizationBenchmark() {
  const [report, setReport] = useState<Report>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(import.meta.env.BASE_URL + "data/optimization-report.json")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (live) setReport(data);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);
  const p = report?.selectedProfile;
  return (
    <details className="optimization-benchmark">
      <summary>다중 출항 시간 · 최적화 검증</summary>
      {!report || !p ? (
        <small>
          {failed
            ? "저장된 검증 자료를 불러오지 못했습니다."
            : "검증 자료 불러오는 중…"}
        </small>
      ) : (
        <>
          <small>
            저장 예보 {report.forecast.slice(0, 10)} · 해남–제주 ·{" "}
            {report.mission.speedKnots} kn · 가중치 {report.mission.weight}% ·{" "}
            {report.episodes.toLocaleString()}회 학습
          </small>
          <h3>독립 검증 · {report.holdoutHours.length}개 출항 시간</h3>
          <small>
            튜닝에 사용하지 않은 출항 시간과 난수 시드 · 오차{" "}
            {report.uncertainties.join(", ")}% · 조건당 {report.trials}회
          </small>
          <div className="comparison">
            <table>
              <thead>
                <tr>
                  <th>항법</th>
                  <th>도달</th>
                  <th>평균 kWh</th>
                  <th>시간 h</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["A*", report.overall.astar],
                    ["기존 Q", report.overall.baseline],
                    ["최적화 Q", report.overall.optimized],
                  ] as const
                ).map(([name, v]) => (
                  <tr
                    key={name}
                    className={name === "최적화 Q" ? "optimized" : ""}
                  >
                    <td>{name}</td>
                    <td>
                      {v.success.toLocaleString()}/{v.count.toLocaleString()} (
                      {(v.rate * 100).toFixed(3)}%)
                    </td>
                    <td>{number(v.meanKWh)}</td>
                    <td>{number(v.meanHours, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="benchmark-highlight">
            A* 대비 대응 평균 에너지 절감률{" "}
            <strong>{number(report.overall.optimized.saving, 3)}%</strong>
          </div>
          <div className="comparison">
            <table>
              <thead>
                <tr>
                  <th>출항</th>
                  <th>Q 도달률</th>
                  <th>A* kWh</th>
                  <th>Q kWh</th>
                  <th>절감률</th>
                </tr>
              </thead>
              <tbody>
                {report.byHour.map((r) => (
                  <tr key={r.hour}>
                    <td>+{r.hour}h</td>
                    <td>{(r.optimized.rate * 100).toFixed(1)}%</td>
                    <td>{number(r.astar.meanKWh)}</td>
                    <td>{number(r.optimized.meanKWh)}</td>
                    <td className="optimized">
                      {number(r.optimized.saving, 3)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>오차별 검증 결과</summary>
            <div className="comparison">
              <table>
                <thead>
                  <tr>
                    <th>오차</th>
                    <th>A* 도달률</th>
                    <th>Q 도달률</th>
                    <th>절감률</th>
                    <th>Q 시간</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byUncertainty.map((r) => (
                    <tr key={r.level}>
                      <td>{r.level}%</td>
                      <td>{(r.astar.rate * 100).toFixed(1)}%</td>
                      <td>{(r.optimized.rate * 100).toFixed(1)}%</td>
                      <td>{number(r.optimized.saving, 3)}%</td>
                      <td>{time(r.optimized.meanHours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details>
            <summary>선정된 하이퍼파라미터 및 보상</summary>
            <small>
              γ {p.gamma} · α {p.alphaStart} → {p.alphaEnd} · ε {p.epsilonStart}{" "}
              → {p.epsilonMin}
              <br />
              시간 {p.time} · 에너지 배율 {p.energy} · 해류 배율 {p.current}
              <br />
              목표 +{p.goal} · 실패 −{p.failure} · 해안 −{p.clearance} · 표류 −
              {p.drift ?? 0}
              <br />
              {p.clearanceRmsGain ? (
                <>
                  해류 RMS가 {p.clearanceRmsThreshold} m/s를 넘으면 해안
                  페널티를 {p.clearanceRmsGain} × 초과 RMS만큼 증가
                  <br />
                </>
              ) : null}
              경험 재생 {p.replayPasses ?? 0}회 / {p.replayInterval ?? 0}
              에피소드, α={p.replayAlpha ?? 0}
            </small>
          </details>
          <a
            className="benchmark-download"
            href={import.meta.env.BASE_URL + "data/optimization-comparison.csv"}
            download="VORTEX-optimization-comparison.csv"
          >
            전체 후보 및 검증 결과 CSV ↓
          </a>
          <small>
            튜닝 출항 시간{" "}
            {report.tuneHours.map((h) => "+" + h + "h").join(", ")}. 결과는 고정
            예보에서 계산한 합성 실험이며 현재 지도 설정의 실시간 분석과
            구분됩니다.
          </small>
        </>
      )}
    </details>
  );
}
