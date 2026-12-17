import { energy } from "./propulsionModel";
import { model } from "../config/experimentConfig";
import rings from "../land.json";
import { region } from "../query.js";
import { dist, xy, type P, type Field } from "./interpolation";
export type Config = {
  start: P;
  end: P;
  hour: number;
  weight: number;
  speedKnots: number;
  trainingEpisodes?: number;
};
export type Env = Config & {
  flow: Field;
  actual?: (p: P, t: number) => P;
  failed?: (reason: string) => void;
};
export type Step = {
  p: P;
  t: number;
  d: number;
  e: number;
  r: number;
  v: number;
  cost: number;
};
export type Route = { path: Step[]; ok: boolean };
const southwest = xy([region.west, region.south]);
const northeast = xy([region.east, region.north]);
const land = rings.map((r) => {
  const points = r.map((p) => xy(p as P));
  return {
    points,
    west: Math.min(...points.map((p) => p[0])),
    east: Math.max(...points.map((p) => p[0])),
    south: Math.min(...points.map((p) => p[1])),
    north: Math.max(...points.map((p) => p[1])),
  };
});
function cross(a: P, b: P, p: P) {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}
export function safe(a: P, b: P, { bounds: [l, s, r, n] }: Field) {
  if ([a, b].some(([x, y]) => x < l || x > r || y < s || y > n)) return false;
  for (const island of land) {
    if (
      Math.max(a[0], b[0]) < island.west ||
      Math.min(a[0], b[0]) > island.east ||
      Math.max(a[1], b[1]) < island.south ||
      Math.min(a[1], b[1]) > island.north
    )
      continue;
    const ring = island.points;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const c = ring[i],
        d = ring[j];
      if (
        c[1] > a[1] !== d[1] > a[1] &&
        a[0] < ((d[0] - c[0]) * (a[1] - c[1])) / (d[1] - c[1]) + c[0]
      )
        inside = !inside;
      if (
        Math.max(a[0], b[0]) >= Math.min(c[0], d[0]) &&
        Math.max(c[0], d[0]) >= Math.min(a[0], b[0]) &&
        Math.max(a[1], b[1]) >= Math.min(c[1], d[1]) &&
        Math.max(c[1], d[1]) >= Math.min(a[1], b[1]) &&
        cross(a, b, c) * cross(a, b, d) <= 0 &&
        cross(c, d, a) * cross(c, d, b) <= 0
      )
        return false;
    }
    if (inside) return false;
  }
  return true;
}
export const initial = (p: P): Step => ({
  p,
  t: 0,
  d: 0,
  e: 0,
  r: 0,
  v: 0,
  cost: 0,
});
export const arrived = (a: P, b: P) => dist(a, b) <= model.radius;
// Hold a ground track by compensating the transverse forecast current.
export function step(
  env: Env,
  a: P,
  b: P,
  speed: number,
  direct = false,
  elapsed = 0,
): Step | null {
  const { flow, hour, weight } = env;
  const c = flow.at(a, hour),
    len = dist(a, b) || 1,
    x = (b[0] - a[0]) / len,
    y = (b[1] - a[1]) / len;
  const along = c[0] * x + c[1] * y,
    side = c[1] * x - c[0] * y;
  if (speed && Math.abs(side) >= speed) return null;
  const f = Math.sqrt(Math.max(0, speed ** 2 - side ** 2));
  const [u, v] = env.actual?.(a, elapsed) ?? c;
  const gx = u + (speed ? f * x + side * y : 0),
    gy = v + (speed ? f * y - side * x : 0);
  if (speed && along + f <= 0) return null;
  const t = !speed
    ? 5400
    : direct
      ? Math.min(
          900,
          2200 / (f + along),
          len / (f + along),
        )
      : len / (along + f);
  const p: P = [a[0] + gx * t, a[1] + gy * t];
  if (!safe(a, p, flow)) {
    const [l, b, r, n] = flow.bounds;
    env.failed?.(
      p[0] < l || p[0] > r || p[1] < b || p[1] > n
        ? "out_of_bounds"
        : "collision",
    );
    return null;
  }
  if (t > 10800) return null;
  const d = dist(a, p),
    e = energy(Math.hypot(gx - u, gy - v), t);
  const r =
    ((dist(c, flow.at(p, hour)) + Math.max(0, -u * x - v * y)) * t) / 3600;
  return {
    p,
    t,
    d,
    e,
    r,
    v: Math.hypot(u, v),
    cost:
      (t / 3600) * 0.55 +
      ((1 - weight / 100) * e) / model.energyCostScale +
      (weight / 100) * r * 12,
  };
}
export function totals({ path }: Route) {
  return path.reduce(
    (a, b) => ({
      ...b,
      t: a.t + b.t,
      d: a.d + b.d,
      e: a.e + b.e,
      r: a.r + b.r,
      v: Math.max(a.v, b.v),
      cost: a.cost + b.cost,
    }),
    initial(path[0].p),
  );
}
