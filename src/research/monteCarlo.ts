import { model } from "../config/experimentConfig";
import { clamp, dist, type P } from "../engine/interpolation";
import { evaluationField } from "../engine/evaluationField";
import { rms } from "../engine/forecastField";
import { type Env, type Route } from "../engine/physics";
import { astar } from "../algorithms/astar";
import { direct } from "../algorithms/direct";
import { graph, policy } from "../algorithms/qlearning";
export type Trial = {
  level: number;
  seed: number;
  alg: number;
  path: P[];
  reason: string;
  wh: number;
  seconds: number;
  nm: number;
  deviation: number;
  exposure: number;
};
function deviation(p: P, plan: Route) {
  let min = dist(p, plan.path[0].p);
  for (let j = 1; j < plan.path.length; j++) {
    const a = plan.path[j - 1].p,
      b = plan.path[j].p,
      x = b[0] - a[0],
      y = b[1] - a[1];
    const k = clamp(
      ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1),
      0,
      1,
    );
    min = Math.min(min, dist(p, [a[0] + k * x, a[1] + k * y]));
  }
  return min;
}
export function record(
  route: Route,
  plan: Route,
  level: number,
  seed: number,
  alg: number,
  budget: number,
  failure: string,
): Trial {
  const path = [route.path[0].p];
  let wh = 0,
    seconds = 0,
    nm = 0,
    exposure = 0,
    delta = 0,
    reason = "";
  for (const s of route.path.slice(1)) {
    const a = path.at(-1)!,
      energy = ((budget - wh) * 3600) / s.e,
      time = (model.hours * 3600 - seconds) / s.t;
    const f = clamp(Math.min(energy, time), 0, 1);
    const p: P = [a[0] + (s.p[0] - a[0]) * f, a[1] + (s.p[1] - a[1]) * f];
    path.push(p);
    seconds += f * s.t;
    wh += (f * s.e) / 3600;
    nm += (f * s.d) / 1852;
    exposure += f * s.r;
    delta += deviation(p, plan) * f * s.t;
    if (f < 1) {
      reason = energy < time ? "energy" : "timeout";
      break;
    }
  }
  if (!reason && !route.ok) reason = failure || "not_reached";
  return {
    level,
    seed,
    alg,
    path,
    reason,
    wh,
    seconds,
    nm,
    exposure,
    deviation: delta / (seconds || 1),
  };
}
export function simulator(
  env: Env,
  q: Float64Array[],
  plans: Route[],
  maxCurrent: number,
) {
  const g = graph(env),
    aStar = astar(g, maxCurrent),
    speed = rms(env.flow, env.hour);
  return (level: number, i: number, budget: number) => {
    const seed = model.seed + i * 99371,
      actual = evaluationField(env.flow, env.hour, speed, level, seed);
    return [direct, aStar, (e: Env) => policy(g, q, e)].map((fn, alg) => {
      let failure = "";
      const route = fn({
        ...env,
        actual,
        failed: (r) => {
          failure = r;
        },
      });
      return record(route, plans[alg], level, seed, alg, budget, failure);
    });
  };
}
