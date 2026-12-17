import fs from "node:fs";
import { field, xy } from "../src/engine/interpolation";
import { graph, train, policy } from "../src/algorithms/qlearning";
import { astar } from "../src/algorithms/astar";
import { record } from "../src/research/monteCarlo";
import { evaluationField } from "../src/engine/evaluationField";
import { rms } from "../src/engine/forecastField";
import { defaultRoute } from "../src/config/route";
import { model, defaults } from "../src/config/experimentConfig";
import { learningProfiles as profiles } from "../src/config/learningProfiles";
import type { Env, Route } from "../src/engine/physics";

const mode = process.argv[2] ?? "screen";
fs.mkdirSync("work", { recursive: true });
const snapshot = JSON.parse(
    fs.readFileSync(
      process.env.VORTEX_BENCHMARK_SNAPSHOT ?? "public/data/current.json",
      "utf8",
    ),
  ),
  flow = field(snapshot);
const maxCurrent = Math.max(
  ...snapshot.rows.flatMap((r: any) => r.hourly.ocean_current_velocity),
);
const tuningHours = [0, 12, 24, 36, 48, 60],
  holdoutHours = [6, 18, 30, 42, 54, 66, 72];
const hours =
  mode === "holdout"
    ? holdoutHours
    : mode === "robust-holdout"
      ? [3, 9, 21, 27, 39, 51, 63, 69]
      : mode === "robust-stress"
        ? [48, 72]
        : mode === "robust-tune"
          ? [24, 36, 48, 60]
          : tuningHours;
const levels =
  mode === "screen" || mode === "refine" || mode === "practical"
    ? [0, 10, 30, 50]
    : mode === "robust-stress"
      ? [0, 10, 30, 50]
      : mode === "robust-tune"
        ? [10, 50]
        : [0, 10, 20, 30, 50];
const trials =
  mode === "screen" || mode === "refine" || mode === "practical"
    ? 20
    : mode === "confirm"
      ? 40
      : 100;
const episodes =
  mode === "screen" || mode === "refine" || mode === "practical"
    ? 60000
    : model.episodes;
const seedBase =
  mode === "holdout" ? 7183321 : mode === "robust-holdout" ? 9584371 : 1009003;
const requested = process.argv.slice(3);
const chosen =
  mode === "screen"
    ? profiles.slice(0, 7)
    : mode === "refine"
      ? profiles.slice(7, 11)
      : mode === "practical"
        ? profiles.slice(11, 14)
        : profiles.filter(
            (p) => requested.includes(p.name) || p.name === "baseline",
          );
if (!chosen.length) throw new Error("No profiles.");
type Stat = {
  profile: string;
  hour: number;
  level: number;
  trials: number;
  success: number;
  meanWh: number | null;
  meanSeconds: number | null;
  pairedSavings: number | null;
  astarSuccess: number;
  astarWh: number | null;
  astarSeconds: number | null;
  failures: Record<string, number>;
};
const rows: Stat[] = [];
const mean = (v: number[]) =>
  v.length ? v.reduce((s, n) => s + n, 0) / v.length : null;
const metrics = (runs: ReturnType<typeof record>[]) => {
  const successful = runs.filter((r) => !r.reason);
  return {
    success: successful.length,
    meanWh: mean(successful.map((r) => r.wh)),
    meanSeconds: mean(successful.map((r) => r.seconds)),
  };
};
const start = performance.now();
for (const hour of hours) {
  const env: Env = {
    start: xy(defaultRoute.start),
    end: xy(defaultRoute.end),
    hour,
    flow,
    weight: 35,
    speedKnots: 30,
  };
  const g = graph(env),
    aStar = astar(g, maxCurrent),
    planA = aStar(env),
    speed = rms(flow, hour);
  const scenarios = levels.map((level) =>
    Array.from({ length: trials }, (_, i) => {
      const seed = seedBase + i * 99371;
      const actual = evaluationField(flow, hour, speed, level, seed);
      const e = { ...env, actual };
      let failure = "";
      const route = aStar({ ...e, failed: (r) => (failure = r) });
      return {
        e,
        seed,
        baseline: record(
          route,
          planA,
          level,
          seed,
          1,
          defaults.budget,
          failure,
        ),
      };
    }),
  );
  for (const profile of chosen) {
    const { q } = train(g, () => {}, episodes, false, profile),
      plan = policy(g, q, env);
    for (let l = 0; l < levels.length; l++) {
      const base = scenarios[l].map((x) => x.baseline),
        runs = scenarios[l].map(({ e, seed }) => {
          let failure = "";
          const route = policy(g, q, { ...e, failed: (r) => (failure = r) });
          return record(
            route,
            plan,
            levels[l],
            seed,
            2,
            defaults.budget,
            failure,
          );
        });
      const a = metrics(base),
        b = metrics(runs);
      const paired = runs.flatMap((r, i) =>
        !r.reason && !base[i].reason
          ? [(100 * (base[i].wh - r.wh)) / base[i].wh]
          : [],
      );
      const failures = runs.reduce<Record<string, number>>((out, r) => {
        if (r.reason) out[r.reason] = (out[r.reason] ?? 0) + 1;
        return out;
      }, {});
      rows.push({
        profile: profile.name,
        hour,
        level: levels[l],
        trials,
        success: b.success,
        meanWh: b.meanWh,
        meanSeconds: b.meanSeconds,
        pairedSavings: mean(paired),
        astarSuccess: a.success,
        astarWh: a.meanWh,
        astarSeconds: a.meanSeconds,
        failures,
      });
    }
    const group = rows.filter(
      (r) => r.hour === hour && r.profile === profile.name,
    );
    console.log(
      mode,
      hour,
      profile.name,
      "success",
      group.reduce((s, r) => s + r.success, 0) + "/" + trials * levels.length,
      "saving",
      mean(
        group.flatMap((r) =>
          r.pairedSavings === null ? [] : [r.pairedSavings],
        ),
      )?.toFixed(2),
      "seconds",
      Math.round((performance.now() - start) / 1000),
    );
  }
  fs.writeFileSync(
    "work/" + mode + ".json",
    JSON.stringify(
      {
        mode,
        snapshotSaved: snapshot.saved,
        forecast: snapshot.rows[0].hourly.time[0],
        hours,
        levels,
        trials,
        episodes,
        seedBase,
        profiles: chosen,
        rows,
      },
      null,
      2,
    ),
  );
}
const summary = chosen
  .map((p) => {
    const r = rows.filter((row) => row.profile === p.name);
    return {
      name: p.name,
      success: r.reduce((s, x) => s + x.success, 0),
      total: r.length * trials,
      worst: Math.min(...r.map((x) => x.success / trials)),
      meanSaving: mean(
        r.flatMap((x) => (x.pairedSavings === null ? [] : [x.pairedSavings])),
      ),
    };
  })
  .sort(
    (a, b) =>
      b.worst - a.worst ||
      b.success - a.success ||
      (b.meanSaving ?? -Infinity) - (a.meanSaving ?? -Infinity),
  );
console.log("SUMMARY", JSON.stringify(summary));
