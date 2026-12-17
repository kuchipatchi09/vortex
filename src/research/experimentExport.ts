import { geo } from "../engine/interpolation";
import type { Config } from "../engine/physics";
import type { Snapshot } from "../services/oceanApi";
import type { Trial } from "./monteCarlo";
import { cost, type Summary } from "./performanceMetrics";
import { model, type Settings } from "../config/experimentConfig";
export function download(title: string, data: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff" + data], {
      type: title.endsWith(".csv") ? "text/csv" : "application/json",
    }),
  );
  link.download = title;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
export function save(title: string, head: string, rows: (number | string)[][]) {
  download(
    title + ".csv",
    head +
      "\n" +
      rows
        .map((r) => r.map((v) => (Number.isNaN(v) ? "N/A" : v)).join(","))
        .join("\n"),
  );
}
const ids = ["Direct", "A*", "Q-Learning"];
export function detail(
  rows: Trial[],
  s: Settings,
  cfg: Config,
  snapshot: Snapshot,
) {
  const departure = new Date(
    Date.parse(snapshot.rows[0].hourly.time[0] + "+09:00") + cfg.hour * 36e5,
  ).toISOString();
  save(
    "trials",
    "experiment_id,seed,algorithm,departure_time,uncertainty,start_lat,start_lon,goal_lat,goal_lon,success,energy_wh,distance_nm,travel_time_sec,path_deviation_m,failure_reason,total_cost,exposure,budget_wh,weight,energy_weight,risk_weight,training_seed,training_episodes,speed_knots",
    rows.map((t) => [
      [snapshot.saved, t.level, t.seed, t.alg].join("-"),
      t.seed,
      ids[t.alg],
      departure,
      t.level,
      ...geo(cfg.start).reverse(),
      ...geo(cfg.end).reverse(),
      +!t.reason,
      t.wh,
      t.nm,
      t.seconds,
      t.deviation,
      t.reason,
      cost(t, s),
      t.exposure,
      s.budget,
      cfg.weight,
      s.energy,
      s.risk,
      model.trainingSeed,
      cfg.trainingEpisodes ?? model.episodes,
      cfg.speedKnots,
    ]),
  );
}
export function aggregate(data: Summary[], speedKnots: number) {
  save(
    "summary",
    "uncertainty,algorithm,n,success_rate,energy_wh,energy_sd,travel_time_sec,distance_nm,path_deviation_m,exposure,failure_rate,energy_depleted,timeout,collision,out_of_bounds,not_reached,saving_pct,cost,energy_lo,energy_hi,success_lo,success_hi,speed_knots,astar_paired_saving_pct,astar_matched_trials",
    data
      .flat()
      .map((a) => [
        a.level,
        ids[a.alg],
        a.n,
        a.success,
        a.wh,
        a.sd,
        a.seconds,
        a.nm,
        a.deviation,
        a.exposure,
        a.failed,
        a.energy,
        a.timeout,
        a.collision,
        a.bounds,
        a.other,
        a.saving,
        a.j,
        ...a.energyCI,
        ...a.successCI,
        speedKnots,
        a.astarSaving,
        a.astarMatched,
      ]),
  );
}
