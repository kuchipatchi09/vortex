import { region } from "../query.js";
import type { Snapshot } from "../services/oceanApi";
export type P = [number, number];
export const Y = 111195,
  X = Y * Math.cos((34.1 * Math.PI) / 180);
export const geo = ([x, y]: P): P => [126 + x / X, 32 + y / Y];
export const xy = ([lon, lat]: P): P => [(lon - 126) * X, (lat - 32) * Y];
export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const clamp = (x: number, a: number, b: number) =>
  Math.min(b, Math.max(a, x));
export function field({ rows }: Snapshot) {
  const points = rows.map((r) => xy([r.longitude, r.latitude]));
  const axis = (i: number) =>
    [...new Set(points.map((p) => p[i]))].sort((a, b) => a - b);
  const xs = axis(0),
    ys = axis(1),
    n = xs.length,
    m = ys.length;
  const southwest = [xs[0], ys[0]];
  const northeast = [xs[n - 1], ys[m - 1]];
  const bounds = [
    Math.max(southwest[0], xs[0]),
    Math.max(southwest[1], ys[0]),
    Math.min(northeast[0], xs[n - 1]),
    Math.min(northeast[1], ys[m - 1]),
  ];
  const data = Array.from({ length: 120 }, (_, t) => {
    const grid = Array.from({ length: n * m }, () => [0, 0, 0]);
    rows.forEach(({ hourly: h }, i) => {
      const a = h.ocean_current_direction[t],
        s = h.ocean_current_velocity[t];
      if (!Number.isFinite(a) || !Number.isFinite(s)) return;
      const [x, y] = points[i],
        v = grid[ys.indexOf(y) * n + xs.indexOf(x)];
      v[0] += s * Math.sin((a * Math.PI) / 180);
      v[1] += s * Math.cos((a * Math.PI) / 180);
      v[2]++;
    });
    const good = grid.map((v, i) => (v[2] ? i : -1)).filter((i) => i >= 0);
    return grid.map((v, i) => {
      if (!good.length) return null;
      const d = (j: number) =>
        Math.hypot(
          xs[i % n] - xs[j % n],
          ys[Math.floor(i / n)] - ys[Math.floor(j / n)],
        );
      if (!v[2]) v = grid[good.reduce((a, b) => (d(a) < d(b) ? a : b))];
      return [v[0] / v[2], v[1] / v[2]] as P;
    });
  });
  const times = data.map((g, i) => (g[0] ? i : -1)).filter((t) => t >= 0);
  if (!times.length) throw Error("유효한 해류 없음");
  data.forEach((g, i) => {
    if (!g[0])
      data[i] =
        data[
          times.reduce((a, b) => (Math.abs(a - i) < Math.abs(b - i) ? a : b))
        ];
  });
  function at([x, y]: P, h: number): P {
    let i = 0,
      j = 0;
    while (i < n - 2 && xs[i + 1] < x) i++;
    while (j < m - 2 && ys[j + 1] < y) j++;
    const u = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1),
      v = clamp((y - ys[j]) / (ys[j + 1] - ys[j]), 0, 1);
    const t = Math.floor(clamp(h, 0, 118)),
      f = clamp(h - t, 0, 1),
      k = j * n + i;
    function mix(g: (P | null)[], a: number) {
      return (
        (1 - v) * ((1 - u) * g[k]![a] + u * g[k + 1]![a]) +
        v * ((1 - u) * g[k + n]![a] + u * g[k + n + 1]![a])
      );
    }
    const component = (a: number) =>
      mix(data[t], a) * (1 - f) + mix(data[t + 1], a) * f;
    return [component(0), component(1)];
  }
  return { at, bounds };
}
export type Field = ReturnType<typeof field>;
