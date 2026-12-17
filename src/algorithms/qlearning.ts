import {
  model,
  defaults,
  type LearningProfile,
} from "../config/experimentConfig";
import { vesselSpeed } from "../engine/propulsionModel";
import { rms } from "../engine/forecastField";
import { dist, clamp, type P, type Field } from "../engine/interpolation";
import {
  step,
  initial,
  arrived,
  safe,
  totals,
  type Env,
  type Route,
} from "../engine/physics";
import {
  evaluate,
  recordImprovement,
  type Evaluation,
  type Checkpoint,
} from "./trainingEvaluation";

export function random(seed: number) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
const rmsMemo = new WeakMap<Field, Map<number, number>>();
function currentRms(env: Env) {
  let values = rmsMemo.get(env.flow);
  if (!values) {
    values = new Map();
    rmsMemo.set(env.flow, values);
  }
  let speed = values.get(env.hour);
  if (speed === undefined) {
    speed = rms(env.flow, env.hour);
    values.set(env.hour, speed);
  }
  return speed;
}
export function weights(env: Env, profile: LearningProfile = model.learning) {
  return {
    time: profile.time,
    energy: (profile.energy * (1 - env.weight / 100)) / model.energyCostScale,
    current: (env.weight / 100) * profile.current,
    goal: profile.goal,
    clearance:
      profile.clearance +
      (profile.clearanceRmsGain ?? 0) *
        Math.max(
          0,
          (profile.clearanceRmsGain ? currentRms(env) : 0) -
            (profile.clearanceRmsThreshold ?? 0),
        ),
    drift: profile.drift ?? 0,
    failure: profile.failure,
    clearanceMeters: model.clearanceMeters,
  };
}
export function clearanceRisk(env: Env, a: P, b: P) {
  const len = dist(a, b);
  if (len < 1) return 0;
  const offset: P = [
    (-(b[1] - a[1]) * model.clearanceMeters) / len,
    ((b[0] - a[0]) * model.clearanceMeters) / len,
  ];
  for (const sign of [-1, 1]) {
    const shifted = (p: P): P => [
      p[0] + sign * offset[0],
      p[1] + sign * offset[1],
    ];
    if (!safe(shifted(a), shifted(b), env.flow)) return 1;
  }
  return 0;
}
export function graph(env: Env) {
  const [l, b, r, t] = env.flow.bounds,
    dx = (r - l) / 40,
    dy = (t - b) / 40;
  const cell = ([x, y]: P) =>
    clamp(Math.floor((x - l) / dx), 0, 39) +
    40 * clamp(Math.floor((y - b) / dy), 0, 39);
  const nodes = Array.from({ length: 1600 }, (_, i): P => [
    l + ((i % 40) + 0.5) * dx,
    b + (Math.floor(i / 40) + 0.5) * dy,
  ]);
  const goal = cell(env.end),
    start = cell(env.start);
  nodes[goal] = env.end;
  if (start !== goal) nodes[start] = env.start;
  const dirs = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];
  const edges = nodes.map((p, i) =>
    Array.from({ length: 17 }, (_, a) => {
      const [x, y] = dirs[a % 8],
        j = i + x + 40 * y;
      if (a !== 16 && (!nodes[j] || (i % 40) + x < 0 || (i % 40) + x >= 40))
        return null;
      const target = a === 16 ? env.end : nodes[j],
        speed = a === 16 ? 0 : vesselSpeed(env.speedKnots, a < 8);
      const s = step(env, p, target, speed);
      if (!s) return null;
      const next = speed ? j : cell(s.p);
      // A drift that never leaves its discrete state cannot be represented as a useful transition.
      if (next === i) return null;
      const risk = clearanceRisk(env, p, s.p);
      return { next, s, target, speed, risk };
    }),
  );
  // Reverse connectivity is used only to exclude dead ends and schedule exploratory starts.
  const predecessors = nodes.map(() => [] as number[]);
  edges.forEach((row, i) =>
    row.forEach((edge) => {
      if (edge) predecessors[edge.next].push(i);
    }),
  );
  const depth = new Int16Array(nodes.length).fill(-1),
    connected = [goal];
  depth[goal] = 0;
  for (let i = 0; i < connected.length; i++) {
    const head = connected[i];
    for (const prev of predecessors[head])
      if (depth[prev] < 0) {
        depth[prev] = depth[head] + 1;
        connected.push(prev);
      }
  }
  const legal = edges.map((row) =>
    row.flatMap((edge, a) => (edge && depth[edge.next] >= 0 ? [a] : [])),
  );
  return {
    env,
    nodes,
    edges,
    goal,
    start,
    cell,
    legal,
    depth,
    connected,
    lockRadius: Math.min(dx, dy) * 0.45,
  };
}
export type Graph = ReturnType<typeof graph>;
export const historyColumns = [
  "episode",
  "reward",
  "reward_avg_50",
  "success",
  "distance_m",
  "energy_wh",
  "time_s",
  "alpha",
  "gamma",
  "epsilon",
  "start_state",
  "time_weight",
  "energy_weight",
  "current_weight",
  "goal_reward",
  "clearance_penalty",
  "failure_penalty",
  "drift_penalty",
  "replay_passes",
  "replay_interval",
  "replay_alpha",
] as const;
export type History = Float64Array;
export function historyLength(history: History) {
  return history.length / historyColumns.length;
}
export function historyRow(history: History, i: number) {
  return history.subarray(
    i * historyColumns.length,
    (i + 1) * historyColumns.length,
  );
}
export type TrainingResult = {
  q: Float64Array[];
  history: History;
  evaluations: Evaluation[];
  checkpoints: Checkpoint[];
};
function best(g: Graph, q: Float64Array[], i: number) {
  const actions = g.legal[i];
  let a = actions[0] ?? -1;
  for (const k of actions) if (q[i][k] > q[i][a]) a = k;
  return a;
}
export function train(
  g: Graph,
  progress: (i: number, evaluation?: Evaluation) => void,
  episodes = model.episodes,
  withEvaluation = true,
  profile: LearningProfile = model.learning,
): TrainingResult {
  const rand = random(model.trainingSeed),
    q = g.nodes.map(() => new Float64Array(17)),
    history = new Float64Array(episodes * historyColumns.length);
  const evaluations: Evaluation[] = [],
    checkpoints: Checkpoint[] = [];
  const gamma = profile.gamma,
    params = weights(g.env, profile);
  const rewards = g.edges.map((row) =>
    row.map((edge) =>
      edge
        ? -(
            (params.time * edge.s.t) / 3600 +
            params.energy * edge.s.e +
            params.current * edge.s.r +
            params.clearance * edge.risk +
            params.drift * Number(!edge.speed)
          ) + (edge.next === g.goal ? params.goal : 0)
        : 0,
    ),
  );
  const starts = g.connected.filter((i) => i !== g.goal && g.legal[i].length);
  const depthLimit = Math.max(1, ...starts.map((i) => g.depth[i]));
  const rewardWindow = new Float64Array(50);
  let rewardSum = 0;
  const observed = g.nodes.map(() => new Uint8Array(17));
  let previous: ReturnType<typeof evaluate> | undefined;
  const assess = (episode: number, alpha: number, epsilon: number) => {
    if (!withEvaluation) return;
    const current = evaluate(g, q, { episode, alpha, gamma, epsilon }, profile);
    evaluations.push(current.metrics);
    if (previous)
      recordImprovement(checkpoints, previous, current, q, g.env, profile);
    previous = current;
  };
  assess(0, profile.alphaStart, profile.epsilonStart);
  for (let n = 0; n < episodes; n++) {
    // Fixed planned start on half of episodes, and progressively expanded exploratory starts on the other half.
    const explore = starts.length && n % 2 === 1;
    const limit = Math.min(
      depthLimit,
      Math.ceil(3 + (depthLimit * n) / Math.max(1, episodes * 0.2)),
    );
    let i = g.start;
    if (explore) {
      const available = starts.length;
      let sample = starts[Math.floor(rand() * available)];
      for (let attempt = 0; attempt < 12 && g.depth[sample] > limit; attempt++)
        sample = starts[Math.floor(rand() * available)];
      if (g.depth[sample] > limit) sample = starts[0];
      i = sample;
    }
    const start = i;
    let sum = 0,
      d = 0,
      t = 0,
      e = 0;
    const epsilon = Math.max(
      profile.epsilonMin,
      profile.epsilonStart -
        ((profile.epsilonStart - profile.epsilonMin) * n) /
          (episodes * profile.epsilonDecay),
    );
    const alpha =
      profile.alphaStart +
      ((profile.alphaEnd - profile.alphaStart) * n) / episodes;
    for (let k = 0; k < model.maxSteps && i !== g.goal; k++) {
      const actions = g.legal[i];
      if (!actions.length) {
        sum -= profile.failure;
        break;
      }
      const a =
        rand() < epsilon
          ? actions[Math.floor(rand() * actions.length)]
          : best(g, q, i);
      const edge = g.edges[i][a]!;
      d += edge.s.d;
      t += edge.s.t;
      e += edge.s.e;
      const failed =
        t > model.hours * 3600 ||
        e / 3600 > defaults.budget ||
        (k + 1 === model.maxSteps && edge.next !== g.goal);
      const reward = rewards[i][a] - (failed ? profile.failure : 0);
      if (!failed) observed[i][a] = 1;
      const next = edge.next,
        nextAction = best(g, q, next);
      const terminal = failed || next === g.goal || nextAction < 0;
      q[i][a] +=
        alpha *
        (reward + (terminal ? 0 : gamma * q[next][nextAction]) - q[i][a]);
      sum += reward;
      i = next;
      if (failed) {
        if (i === g.goal) i = -1;
        break;
      }
    }
    rewardSum += sum - rewardWindow[n % 50];
    rewardWindow[n % 50] = sum;
    history.set(
      [
        n + 1,
        sum,
        rewardSum / Math.min(n + 1, 50),
        +(i === g.goal),
        d,
        e / 3600,
        t,
        alpha,
        gamma,
        epsilon,
        start,
        params.time,
        params.energy,
        params.current,
        params.goal,
        params.clearance,
        params.failure,
        params.drift,
        profile.replayPasses ?? 0,
        profile.replayInterval ?? 0,
        profile.replayAlpha ?? 0,
      ],
      n * historyColumns.length,
    );
    // Replay previously experienced valid one-step transitions, using Q-learning backups from terminal-near states outward.
    if (
      profile.replayPasses &&
      (n + 1) % (profile.replayInterval ?? 500) === 0
    ) {
      for (let pass = 0; pass < profile.replayPasses; pass++)
        for (const state of g.connected) {
          if (state === g.goal) continue;
          for (const a of g.legal[state]) {
            if (!observed[state][a]) continue;
            const edge = g.edges[state][a]!,
              nextAction = best(g, q, edge.next);
            const future =
              edge.next === g.goal || nextAction < 0
                ? 0
                : gamma * q[edge.next][nextAction];
            q[state][a] +=
              (profile.replayAlpha ?? alpha) *
              (rewards[state][a] + future - q[state][a]);
          }
        }
    }
    if ((n + 1) % model.evaluationInterval === 0 || n + 1 === episodes)
      assess(n + 1, alpha, epsilon);
    if ((n + 1) % 1000 === 0 || n + 1 === episodes)
      progress(n + 1, previous?.metrics);
  }
  return { q, history, evaluations, checkpoints };
}
export type StepResolver = (
  env: Env,
  a: P,
  b: P,
  speed: number,
  elapsed: number,
) => ReturnType<typeof step>;
export function policy(
  g: Graph,
  q: Float64Array[],
  env: Env,
  onAction?: (risk: number, drift: boolean) => void,
  resolve: StepResolver = (environment, a, b, speed, elapsed) =>
    step(environment, a, b, speed, false, elapsed),
): Route {
  let p = env.start,
    elapsed = 0,
    i = g.start;
  const path = [initial(p)],
    visits = new Uint8Array(g.nodes.length * 17);
  const forecast: Env = { ...env, actual: undefined, failed: undefined };
  while (!arrived(p, env.end) && path.length <= model.maxSteps) {
    if (i === g.goal) {
      const s = resolve(
        env,
        p,
        env.end,
        vesselSpeed(env.speedKnots, true),
        elapsed,
      );
      if (!s) break;
      elapsed += s.t;
      p = s.p;
      path.push(s);
      continue;
    }
    const actions = g.legal[i]
      .filter((a) => visits[i * 17 + a] < 2)
      .sort((a, b) => q[i][b] - q[i][a]);
    let chosen = -1;
    let forecastStep: ReturnType<typeof step> = null;
    for (const a of actions) {
      const edge = g.edges[i][a]!;
      if (dist(p, edge.target) < 1 && edge.speed > 0) continue;
      const predicted = resolve(forecast, p, edge.target, edge.speed, elapsed);
      if (!predicted) continue;
      if (!edge.speed && g.cell(predicted.p) !== edge.next) continue;
      chosen = a;
      forecastStep = predicted;
      break;
    }
    if (chosen < 0) break;
    visits[i * 17 + chosen]++;
    const edge = g.edges[i][chosen]!;
    const s = env.actual
      ? resolve(env, p, edge.target, edge.speed, elapsed)
      : forecastStep;
    if (!s) break;
    onAction?.(edge.risk, !edge.speed);
    elapsed += s.t;
    p = s.p;
    path.push(s);
    // The observed position is used for subsequent decisions; a small cross-track error does not discard a reached waypoint.
    i =
      edge.speed && dist(p, g.nodes[edge.next]) <= g.lockRadius
        ? edge.next
        : g.cell(p);
  }
  return { path, ok: arrived(p, env.end) };
}
export function routeReward(
  env: Env,
  route: Route,
  success: boolean,
  risk: number,
  driftCount: number,
  profile: LearningProfile = model.learning,
) {
  const params = weights(env, profile),
    sum = totals(route);
  return (
    -(
      (params.time * sum.t) / 3600 +
      params.energy * sum.e +
      params.current * sum.r +
      params.clearance * risk +
      params.drift * driftCount
    ) + (success ? params.goal : -params.failure)
  );
}
