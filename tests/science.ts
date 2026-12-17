import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultRoute } from "../src/config/route";
import { xy, field, dist, type P } from "../src/engine/interpolation";
import { evaluationField } from "../src/engine/evaluationField";
import { rms } from "../src/engine/forecastField";
import { energy } from "../src/engine/propulsionModel";
import { defaults, model, levels } from "../src/config/experimentConfig";
import {
  graph,
  train,
  policy,
  historyLength,
} from "../src/algorithms/qlearning";
import { direct } from "../src/algorithms/direct";
import { astar } from "../src/algorithms/astar";
import { safe, totals } from "../src/engine/physics";
import { simulator } from "../src/research/monteCarlo";
import { summarize } from "../src/research/performanceMetrics";
import { crossovers } from "../src/research/crossoverAnalysis";
import { rank } from "../src/research/navigationSelector";
import { wilson } from "../src/research/statistics";
const snapshot = JSON.parse(readFileSync("public/data/current.json", "utf8"));
const flow = field(snapshot),
  hour = 9,
  env = {
    start: xy(defaultRoute.start),
    end: xy(defaultRoute.end),
    hour,
    flow,
    weight: 35,
    speedKnots: model.cruiseKnots,
  };
assert.equal(energy(0, 3600), model.base * 3600);
assert(!safe(env.start, xy([126.99, 32.6]), flow));
const [l, b, r, t] = flow.bounds,
  v = rms(flow, hour);
for (const level of [0, 20, 50]) {
  const f = evaluationField(flow, hour, v, level, 123),
    other = evaluationField(flow, hour, v, level, 123);
  for (const time of [0, 1250, 4900]) {
    let sum = 0;
    for (let i = 0; i < 100; i++)
      for (let j = 0; j < 100; j++) {
        const p: P = [
          l + ((r - l) * (i + 0.5)) / 100,
          b + ((t - b) * (j + 0.5)) / 100,
        ];
        const a = f(p, time);
        assert.deepEqual(a, other(p, time));
        if (!level) assert.deepEqual(a, flow.at(p, hour));
        sum += dist(a, flow.at(p, hour)) ** 2;
      }
    const measured = Math.sqrt(sum / 10000) / v;
    assert(Math.abs(measured - level / 100) < 0.001);
    console.log("RMS", level, time, measured);
  }
}
const g = graph(env),
  { q, history } = train(g, () => {}, 30000, false);
assert.equal(historyLength(history), 30000);
assert(q.some((row) => row.some((x) => x !== 0)));
const max = Math.max(
  ...snapshot.rows.flatMap((r: any) => r.hourly.ocean_current_velocity),
);
const plans = [direct(env), astar(g, max)(env), policy(g, q, env)];
assert(plans[1].ok, "A* must reach the Jeju approach on the saved forecast");
assert(
  plans[2].ok,
  "Q-learning must reach the Jeju approach on the saved forecast",
);
const sim = simulator(env, q, plans, max);
const zero = sim(0, 0, defaults.budget);
for (const [i, a] of zero.entries()) {
  assert.equal(!a.reason, plans[i].ok);
  assert(Math.abs(a.wh - totals(plans[i]).e / 3600) < 1e-7);
  assert(a.deviation < 1e-5);
}
assert.deepEqual(sim(40, 2, defaults.budget), sim(40, 2, defaults.budget));
const failed = summarize(sim(10, 1, 1), { ...defaults, budget: 1 });
assert(
  failed.every(
    (a) => !a.success && Number.isNaN(a.wh) && a.j === 1 && a.energy === 1,
  ),
);
assert.equal(rank(failed, 90).length, 0);
assert.equal(crossovers([failed, failed]).length, 0);
assert(Math.abs(wilson(0.5, 100)[0] - 0.40383) < 0.001);
const data = levels.map((level) => {
  const rows = Array.from({ length: 50 }, (_, i) =>
    sim(level, i, defaults.budget),
  ).flat();
  for (const row of rows) assert(row.path.every((p) => safe(p, p, flow)));
  assert.equal(new Set(rows.map((a) => a.seed)).size, 50);
  const summary = summarize(rows, defaults);
  for (const a of summary) {
    const ok = rows.filter((t) => t.alg === a.alg && !t.reason);
    assert.equal(a.success, ok.length / 50);
    assert.equal(a.wh, ok.reduce((x, t) => x + t.wh, 0) / ok.length);
  }
  return summary;
});
console.log(
  "1650 simulations",
  data[2].map((a) => [a.success, a.wh, a.j]),
  crossovers(data),
);
