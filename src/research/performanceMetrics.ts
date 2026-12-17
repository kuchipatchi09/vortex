import { model, type Settings } from "../config/experimentConfig";
import { mean, sd, margin, wilson } from "./statistics";
import type { Trial } from "./monteCarlo";
export function cost(t: Trial, s: Settings) {
  if (t.reason) return 1;
  return (
    ((s.energy * t.wh) / s.budget +
      ((100 - s.energy - s.risk) * t.seconds) / (model.hours * 3600)) /
    100
  );
}
export function summarize(rows: Trial[], s: Settings) {
  const result = [0, 1, 2].map((alg) => {
    const all = rows.filter((v) => v.alg === alg),
      ok = all.filter((v) => !v.reason),
      energy = ok.map((v) => v.wh),
      wh = mean(energy);
    const success = ok.length / all.length,
      costs = all.map((t) => cost(t, s)),
      ci = margin(energy);
    const rate = (r: string) =>
      all.filter((t) => t.reason === r).length / all.length;
    return {
      alg,
      level: rows[0].level,
      n: all.length,
      success,
      wh,
      seconds: mean(ok.map((t) => t.seconds)),
      sd: sd(energy),
      deviation: mean(ok.map((t) => t.deviation)),
      nm: mean(ok.map((t) => t.nm)),
      exposure: mean(ok.map((t) => t.exposure)),
      failed: 1 - success,
      energy: rate("energy"),
      timeout: rate("timeout"),
      collision: rate("collision"),
      bounds: rate("out_of_bounds"),
      other: rate("not_reached"),
      j: mean(costs),
      costs,
      energyCI: [wh - ci, wh + ci],
      successCI: wilson(success, all.length),
    };
  });
  const astarBySeed = new Map(
    rows
      .filter((r) => r.alg === 1 && !r.reason && r.wh > 0)
      .map((r) => [r.seed, r.wh]),
  );
  return result.map((a) => {
    const paired = rows
      .filter((r) => r.alg === a.alg && !r.reason && astarBySeed.has(r.seed))
      .map((r) => 100 * (1 - r.wh / astarBySeed.get(r.seed)!));
    return {
      ...a,
      saving: 100 * (1 - a.wh / result[0].wh),
      astarSaving: mean(paired),
      astarMatched: paired.length,
    };
  });
}
export type Summary = ReturnType<typeof summarize>;
