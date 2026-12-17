import {
  model,
  defaults,
  type LearningProfile,
} from "../config/experimentConfig";
import { evaluationField } from "../engine/evaluationField";
import { rms } from "../engine/forecastField";
import {
  step,
  totals,
  type Env,
  type Route,
  type Config,
} from "../engine/physics";
import {
  policy,
  routeReward,
  weights,
  type Graph,
  type StepResolver,
} from "./qlearning";

export type Parameters = {
  episode: number;
  alpha: number;
  gamma: number;
  epsilon: number;
};
export type Evaluation = Parameters & {
  trials: number;
  meanReward: number;
  successRate: number;
  meanEnergyWh: number;
  meanSuccessfulEnergyWh: number | null;
  rewardSamples: number[];
  successSamples: number[];
};
type EvaluationRun = { metrics: Evaluation; representative: Route };
export type Checkpoint = {
  episode: number;
  params: Parameters;
  rewardWeights: ReturnType<typeof weights>;
  learningProfile: LearningProfile;
  environment: Config;
  trainingSeed: number;
  evaluationSeeds: number[];
  evaluationScenarios: { seed: number; uncertainty: number }[];
  evaluationBudgetWh: number;
  evaluationUncertainty: number;
  evaluationEpsilon: 0;
  metrics: Evaluation;
  before: Evaluation;
  rewardGain: number;
  successGain: number;
  pairedMargin: number;
  persistence: "pending" | "sustained" | "temporary";
  followup: Evaluation[];
  qTable: Float64Array[];
  representative: Route;
  previousRoute: Route;
};
export const validationSeeds = Array.from(
  { length: model.validationTrials },
  (_, i) => model.validationSeed + i * 104729,
);
const scenarios = new WeakMap<Graph, { env: Env; resolve: StepResolver }[]>();
function stepMemo(): StepResolver {
  const cache = new Map<string, ReturnType<typeof step>>();
  return (env, a, b, speed, elapsed) => {
    const key = [env.actual ? elapsed : -1, ...a, ...b, speed].join(",");
    if (cache.has(key)) return cache.get(key)!;
    const result = step(env, a, b, speed, false, elapsed);
    if (cache.size >= 12000) cache.clear();
    cache.set(key, result);
    return result;
  };
}
export function evaluate(
  g: Graph,
  q: Float64Array[],
  params: Parameters,
  profile: LearningProfile = model.learning,
): EvaluationRun {
  let environments = scenarios.get(g);
  if (!environments) {
    const { env } = g,
      speed = rms(env.flow, env.hour);
    environments = validationSeeds.map((seed, i) => ({
      env: {
        ...env,
        actual:
          i === 0
            ? undefined
            : evaluationField(
                env.flow,
                env.hour,
                speed,
                model.validationUncertainty,
                seed,
              ),
      },
      resolve: stepMemo(),
    }));
    scenarios.set(g, environments);
  }
  const rows = environments.map(({ env, resolve }) => {
    // Greedy evaluation observes simulated position; the Q table is never modified.
    let risk = 0,
      driftCount = 0;
    const route = policy(
        g,
        q,
        env,
        (value, drift) => {
          risk += value;
          driftCount += Number(drift);
        },
        resolve,
      ),
      sum = totals(route);
    const success =
      route.ok &&
      sum.t <= model.hours * 3600 &&
      sum.e / 3600 <= defaults.budget;
    return {
      route,
      success,
      reward: routeReward(env, route, success, risk, driftCount, profile),
      energy: sum.e / 3600,
    };
  });
  const mean = (values: number[]) =>
    values.reduce((a, b) => a + b, 0) / values.length;
  const successful = rows.filter((r) => r.success);
  return {
    metrics: {
      ...params,
      trials: rows.length,
      meanReward: mean(rows.map((r) => r.reward)),
      successRate: successful.length / rows.length,
      meanEnergyWh: mean(rows.map((r) => r.energy)),
      meanSuccessfulEnergyWh: successful.length
        ? mean(successful.map((r) => r.energy))
        : null,
      rewardSamples: rows.map((r) => r.reward),
      successSamples: rows.map((r) => +r.success),
    },
    representative: rows[0].route,
  };
}

export function recordImprovement(
  checkpoints: Checkpoint[],
  previous: EvaluationRun,
  current: EvaluationRun,
  q: Float64Array[],
  env: Env,
  profile: LearningProfile = model.learning,
) {
  const metrics = current.metrics,
    before = previous.metrics;
  for (const checkpoint of checkpoints) {
    if (checkpoint.persistence !== "pending") continue;
    checkpoint.followup.push(metrics);
    if (checkpoint.followup.length === model.persistenceChecks) {
      const threshold =
        checkpoint.before.meanReward + checkpoint.rewardGain * 0.5;
      checkpoint.persistence = checkpoint.followup.every(
        (m) =>
          m.meanReward >= threshold &&
          m.successRate >=
            Math.max(
              checkpoint.before.successRate,
              checkpoint.metrics.successRate - 1 / model.validationTrials,
            ),
      )
        ? "sustained"
        : "temporary";
    }
  }
  const rewardGain = metrics.meanReward - before.meanReward,
    successGain = metrics.successRate - before.successRate;
  const paired = metrics.rewardSamples.map(
    (r, i) => r - before.rewardSamples[i],
  );
  const sd = Math.sqrt(
    paired.reduce((sum, v) => sum + (v - rewardGain) ** 2, 0) /
      Math.max(1, paired.length - 1),
  );
  // Fixed 8 paired scenarios: two-sided 95% t interval with 7 degrees of freedom.
  const margin = (2.365 * sd) / Math.sqrt(paired.length);
  if (rewardGain <= Math.max(0.05, margin) || successGain < -1e-9) return;
  if (
    checkpoints.length >= 3 &&
    rewardGain <= checkpoints[checkpoints.length - 1].rewardGain
  )
    return;
  const environment: Config = {
    start: env.start,
    end: env.end,
    hour: env.hour,
    weight: env.weight,
    speedKnots: env.speedKnots,
    trainingEpisodes: env.trainingEpisodes,
  };
  checkpoints.push({
    episode: metrics.episode,
    params: {
      episode: metrics.episode,
      alpha: metrics.alpha,
      gamma: metrics.gamma,
      epsilon: metrics.epsilon,
    },
    rewardWeights: weights(env, profile),
    learningProfile: { ...profile },
    environment,
    trainingSeed: model.trainingSeed,
    evaluationSeeds: [...validationSeeds],
    evaluationScenarios: validationSeeds.map((seed, i) => ({
      seed,
      uncertainty: i === 0 ? 0 : model.validationUncertainty,
    })),
    evaluationBudgetWh: defaults.budget,
    evaluationUncertainty: model.validationUncertainty,
    evaluationEpsilon: 0,
    metrics,
    before,
    rewardGain,
    successGain,
    pairedMargin: margin,
    persistence: "pending",
    followup: [],
    qTable: q.map((row) => row.slice()),
    representative: current.representative,
    previousRoute: previous.representative,
  });
  checkpoints.sort((a, b) => b.rewardGain - a.rewardGain);
  if (checkpoints.length > 3) checkpoints.pop();
}
