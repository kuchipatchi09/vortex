import { useMemo, useState } from "react";
import {
  historyColumns,
  historyLength,
  historyRow,
  type TrainingResult,
} from "../algorithms/qlearning";
import type { Checkpoint } from "../algorithms/trainingEvaluation";
import { model } from "../config/experimentConfig";
import type { Snapshot } from "../services/oceanApi";
import { fmt } from "./ComparisonChart";
import { download, save } from "../research/experimentExport";

export type RouteComparison = {
  before: Checkpoint["previousRoute"];
  after: Checkpoint["representative"];
};
function saveLog(history: TrainingResult["history"]) {
  const parts: BlobPart[] = ["\uFEFF" + historyColumns.join(",") + "\n"];
  let chunk: string[] = [];
  for (let i = 0; i < historyLength(history); i++) {
    chunk.push(Array.from(historyRow(history, i)).join(","));
    if (chunk.length === 5000) {
      parts.push(chunk.join("\n") + "\n");
      chunk = [];
    }
  }
  if (chunk.length) parts.push(chunk.join("\n") + "\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(parts, { type: "text/csv;charset=utf-8" }),
  );
  link.download = "vortex-episode-log.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
function persistenceLabel(value: Checkpoint["persistence"]) {
  return {
    sustained: "지속 개선",
    temporary: "일시 개선",
    pending: "추가 평가 필요",
  }[value];
}
export default function TrainingInsights({
  result,
  snapshot,
  onCompare,
}: {
  result: TrainingResult;
  snapshot: Snapshot;
  onCompare: (comparison?: RouteComparison) => void;
}) {
  const { history, evaluations, checkpoints } = result;
  const [selected, choose] = useState<number>();
  const selectedCheckpoint = checkpoints.find((c) => c.episode === selected);
  const finalEvaluation = evaluations.at(-1);
  const chart = useMemo(() => {
    const last = historyLength(history),
      moving: { episode: number; reward: number }[] = [];
    for (let i = 49; i < last; i += 50)
      moving.push({ episode: i + 1, reward: historyRow(history, i)[2] });
    if (last > 0 && moving.at(-1)?.episode !== last)
      moving.push({ episode: last, reward: historyRow(history, last - 1)[2] });
    const values = [
      ...evaluations.map((e) => e.meanReward),
      ...moving.map((e) => e.reward),
    ].filter(Number.isFinite);
    const min = Math.min(0, ...values),
      max = Math.max(1, ...values);
    const x = (episode: number) => 34 + (episode / Math.max(1, last)) * 380;
    const y = (reward: number) =>
      125 - ((reward - min) / (max - min || 1)) * 112;
    return { last, min, max, x, y, moving };
  }, [history, evaluations]);
  const { x, y, last, min, max, moving } = chart;
  function pick(c: Checkpoint) {
    choose(c.episode);
    onCompare({ before: c.previousRoute, after: c.representative });
  }
  function clear() {
    choose(undefined);
    onCompare(undefined);
  }
  function exportCheckpoints() {
    download(
      "vortex-checkpoints.json",
      JSON.stringify({
        model,
        forecast: snapshot,
        checkpointSelection:
          "top 3 positive paired reward increases whose 95% paired t-interval excludes 0 and success rate does not decrease",
        checkpoints: checkpoints.map((c) => ({
          ...c,
          qTable: c.qTable.map((row) => Array.from(row)),
        })),
      }),
    );
  }
  return (
    <section className="training-insights">
      <h3>강화학습 성능 · {last.toLocaleString("ko-KR")}회</h3>
      <small>
        X축 에피소드 · Y축 평균 누적 보상 · 50회마다 동일한 평가 환경{" "}
        {model.validationTrials}회 · 평가 ε=0 · Q-Table 고정
      </small>
      {finalEvaluation && (
        <div className="checkpoint-grid final-evaluation">
          <div>
            <small>최종 평가 평균 보상</small>
            <b>{fmt(finalEvaluation.meanReward, 2)}</b>
          </div>
          <div>
            <small>최종 평가 도달률</small>
            <b>{fmt(finalEvaluation.successRate * 100)}%</b>
          </div>
          <div>
            <small>최종 평균 에너지</small>
            {fmt(finalEvaluation.meanEnergyWh / 1000)} kWh
          </div>
          <div>
            <small>평가 횟수</small>
            {evaluations.length.toLocaleString("ko-KR")}회 · ε 0
          </div>
        </div>
      )}
      <div className="train-legend">
        <span className="eval">독립 평가 평균</span>
        <span className="moving">훈련 보상 50회 이동평균</span>
        <span className="spike">개선 지점</span>
      </div>
      <svg
        viewBox="0 0 424 151"
        role="img"
        aria-label="에피소드별 평균 누적 보상과 성능 개선 지점"
      >
        <path
          d="M34 13V125H414M34 69H414"
          fill="none"
          stroke="var(--hairline)"
        />
        <text x="0" y="15">
          {fmt(max, 0)}
        </text>
        <text x="0" y="125">
          {fmt(min, 0)}
        </text>
        {[0, 0.25, 0.5, 0.75, 1].map((k) => (
          <text key={k} x={x(last * k)} y="142" textAnchor="middle">
            {last * k >= 1000
              ? Math.round((last * k) / 1000) + "k"
              : Math.round(last * k)}
          </text>
        ))}
        <polyline
          points={moving.map((v) => x(v.episode) + "," + y(v.reward)).join(" ")}
          fill="none"
          stroke="var(--text-secondary)"
          strokeWidth=".6"
          opacity=".6"
        />
        <polyline
          points={evaluations
            .map((v) => x(v.episode) + "," + y(v.meanReward))
            .join(" ")}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="1.3"
        />
        {checkpoints.map((c, i) => (
          <g
            key={c.episode}
            role="button"
            tabIndex={0}
            aria-label={"개선 " + (i + 1) + " · " + c.episode + "회"}
            onClick={() => pick(c)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                pick(c);
              }
            }}
            style={{ cursor: "pointer" }}
          >
            <title>
              {c.episode.toLocaleString()}회 · +{fmt(c.rewardGain, 2)}
            </title>
            <circle
              cx={x(c.episode)}
              cy={y(c.metrics.meanReward)}
              r="9"
              fill="transparent"
            />
            <circle
              cx={x(c.episode)}
              cy={y(c.metrics.meanReward)}
              r={selected === c.episode ? 5 : 3.7}
              fill="#D29922"
              stroke="var(--background)"
              strokeWidth="1"
            />
          </g>
        ))}
      </svg>
      {checkpoints.length === 0 ? (
        <div className="training-none">
          유의미한 개선 지점이 발견되지 않았습니다.
        </div>
      ) : (
        <div className="checkpoint-list">
          <small>유의미한 보상 증가량 상위 {checkpoints.length}개</small>
          {checkpoints.map((c, i) => (
            <button
              key={c.episode}
              className={selected === c.episode ? "on" : ""}
              onClick={() => pick(c)}
            >
              <span>
                {i + 1}. {c.episode.toLocaleString("ko-KR")}회
              </span>
              <span>
                +{fmt(c.rewardGain, 2)} · {persistenceLabel(c.persistence)}
              </span>
            </button>
          ))}
        </div>
      )}
      {selectedCheckpoint && (
        <div className="checkpoint-detail">
          <header>
            <strong>
              {selectedCheckpoint.episode.toLocaleString("ko-KR")}회 체크포인트
            </strong>
            <button onClick={clear}>경로 비교 닫기 ×</button>
          </header>
          <div className="checkpoint-grid">
            <div>
              <small>평균 보상</small>
              {fmt(selectedCheckpoint.before.meanReward, 2)} →{" "}
              <b>{fmt(selectedCheckpoint.metrics.meanReward, 2)}</b>
            </div>
            <div>
              <small>성공률</small>
              {fmt(selectedCheckpoint.before.successRate * 100)}% →{" "}
              <b>{fmt(selectedCheckpoint.metrics.successRate * 100)}%</b>
            </div>
            <div>
              <small>평균 에너지 (전체)</small>
              {fmt(selectedCheckpoint.before.meanEnergyWh / 1000)} →{" "}
              <b>{fmt(selectedCheckpoint.metrics.meanEnergyWh / 1000)} kWh</b>
            </div>
            <div>
              <small>평가 성공 시 평균 에너지</small>
              {fmt(
                (selectedCheckpoint.before.meanSuccessfulEnergyWh ?? NaN) /
                  1000,
              )}{" "}
              →{" "}
              <b>
                {fmt(
                  (selectedCheckpoint.metrics.meanSuccessfulEnergyWh ?? NaN) /
                    1000,
                )}{" "}
                kWh
              </b>
            </div>
          </div>
          <small>
            α {fmt(selectedCheckpoint.params.alpha, 4)} · γ{" "}
            {fmt(selectedCheckpoint.params.gamma, 3)} · 학습 ε{" "}
            {fmt(selectedCheckpoint.params.epsilon, 3)} · 평가 ε 0<br />
            목표 +{selectedCheckpoint.rewardWeights.goal} · 실패 −
            {selectedCheckpoint.rewardWeights.failure} · 표류 −
            {selectedCheckpoint.rewardWeights.drift} · 인접 해안 −
            {selectedCheckpoint.rewardWeights.clearance}
            <br />
            시간 {fmt(selectedCheckpoint.rewardWeights.time, 2)} · 에너지{" "}
            {selectedCheckpoint.rewardWeights.energy.toExponential(2)} · 해류{" "}
            {fmt(selectedCheckpoint.rewardWeights.current, 2)}
            <br />
            {persistenceLabel(selectedCheckpoint.persistence)} · 이후{" "}
            {selectedCheckpoint.followup.length}회 평가 · 보상 차이 95% 구간 ±
            {fmt(selectedCheckpoint.pairedMargin, 2)}
          </small>
          <div className="train-legend">
            <span className="moving">이전 대표 항로</span>
            <span className="eval">개선 후 대표 항로</span>
          </div>
          <small>
            선택한 두 경로를 지도에 표시합니다. 대표 항로는 오차 0% 조건입니다.
          </small>
        </div>
      )}
      <div className="run train-downloads">
        <button onClick={() => saveLog(history)}>학습 로그 CSV ↓</button>
        <button
          onClick={() =>
            save(
              "vortex-evaluations",
              "episode,alpha,gamma,training_epsilon,evaluation_epsilon,trials,mean_reward,success_rate,mean_energy_wh,mean_successful_energy_wh,reward_gain,success_gain",
              evaluations.map((e, i) => [
                e.episode,
                e.alpha,
                e.gamma,
                e.epsilon,
                0,
                e.trials,
                e.meanReward,
                e.successRate,
                e.meanEnergyWh,
                e.meanSuccessfulEnergyWh ?? "N/A",
                i ? e.meanReward - evaluations[i - 1].meanReward : 0,
                i ? e.successRate - evaluations[i - 1].successRate : 0,
              ]),
            )
          }
        >
          평가 CSV ↓
        </button>
        <button onClick={exportCheckpoints}>체크포인트 JSON ↓</button>
      </div>
      <small>
        훈련은 출발 고정 및 탐색용 출발지를 혼합합니다. 평가는 고정
        출발지·목적지, 예보 1회 + 독립 10% 오차 {model.validationTrials - 1}
        회입니다. 보상 증가의 대응 95% 구간이 0보다 높고 성공률이 감소하지 않은
        경우만 표시합니다. 지속성은 후속 3회 평가 기준이며 다중비교 미보정의
        탐색적 판단입니다.
      </small>
    </section>
  );
}
