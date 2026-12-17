import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultRoute } from "../src/config/route";
import { model } from "../src/config/experimentConfig";
import { field, xy } from "../src/engine/interpolation";
import {
  graph,
  train,
  policy,
  historyLength,
  historyRow,
} from "../src/algorithms/qlearning";
import { evaluate } from "../src/algorithms/trainingEvaluation";
const snapshot = JSON.parse(readFileSync("public/data/current.json", "utf8"));
const env = {
  start: xy(defaultRoute.start),
  end: xy(defaultRoute.end),
  hour: 12,
  weight: 35,
  speedKnots: 30,
  flow: field(snapshot),
};
const g = graph(env),
  count = 5000;
const { q, history, evaluations, checkpoints } = train(g, () => {}, count);
assert(policy(g, q, env).ok);
assert.equal(historyLength(history), count);
assert.equal(evaluations.length, count / model.evaluationInterval + 1);
assert(evaluations.every((e, i) => e.episode === i * model.evaluationInterval));
assert(evaluations.at(-1)!.successRate >= 0.9);
for (let i of [0, 49, 999, 4999]) {
  const sample = Array.from(
    { length: Math.min(i + 1, 50) },
    (_, j) => historyRow(history, i - j)[1],
  );
  assert(
    Math.abs(
      historyRow(history, i)[2] -
        sample.reduce((a, b) => a + b, 0) / sample.length,
    ) < 1e-7,
  );
}
const copy = q.map((row) => row.slice());
evaluate(g, q, {
  episode: count,
  alpha: model.learning.alphaEnd,
  gamma: model.learning.gamma,
  epsilon: model.learning.epsilonMin,
});
assert.deepEqual(q, copy);
assert(checkpoints.length > 0 && checkpoints.length <= 3);
checkpoints.forEach((c, i) => {
  assert(c.rewardGain > Math.max(0.05, c.pairedMargin) && c.successGain >= 0);
  assert.equal(c.qTable.length, 1600);
  assert.equal(c.qTable[0].length, 17);
  assert.notEqual(c.qTable[0], q[0]);
  if (i) assert(checkpoints[i - 1].rewardGain >= c.rewardGain);
});
console.log(
  "Independent evaluation and checkpoint regression",
  evaluations.at(-1)?.successRate,
  checkpoints.map((c) => [c.episode, c.rewardGain, c.persistence]),
);
