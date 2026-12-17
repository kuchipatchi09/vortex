import { readFileSync } from "node:fs";
import { model } from "../src/config/experimentConfig";
import { forecastField } from "../src/engine/forecastField";
import { graph, train, policy } from "../src/algorithms/qlearning";
import { astar } from "../src/algorithms/astar";
import { direct } from "../src/algorithms/direct";
import { simulator } from "../src/research/monteCarlo";
import { summarize } from "../src/research/performanceMetrics";
import { crossovers } from "../src/research/crossoverAnalysis";
import { rank } from "../src/research/navigationSelector";
import type { Snapshot } from "../src/services/oceanApi";
const saved = JSON.parse(
  readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""),
);
if (JSON.stringify(saved.model) !== JSON.stringify(model))
  throw Error("실험 모델 버전이 다릅니다.");
const { s, cfg, levels } = saved,
  snapshot: Snapshot = saved.snapshot;
const env = { ...cfg, flow: forecastField(snapshot) };
const g = graph(env),
  { q } = train(g, () => {}, cfg.trainingEpisodes ?? model.episodes, false);
const max = Math.max(
  ...snapshot.rows.flatMap((r) => r.hourly.ocean_current_velocity),
);
const simulate = simulator(
  env,
  q,
  [direct(env), astar(g, max)(env), policy(g, q, env)],
  max,
);
const data = (levels as number[]).map((n) =>
  summarize(
    Array.from({ length: s.trials }, (_, i) => simulate(n, i, s.budget)).flat(),
    s,
  ),
);
console.log(
  JSON.stringify(
    {
      data,
      recommendations: data.map((row) => rank(row, s.min)[0]?.alg ?? null),
      crossovers: crossovers(data),
    },
    null,
    2,
  ),
);
