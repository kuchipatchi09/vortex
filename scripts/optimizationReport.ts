import fs from "node:fs";
const selected = process.argv[2];
if (!selected)
  throw Error("Usage: tsx scripts/optimizationReport.ts <selected profile>");
const finalPhase = process.argv[3] ?? "robust-holdout";
const phaseNames = [
  "screen",
  "refine",
  "practical",
  "confirm",
  "holdout",
  "robust-tune",
  "robust-stress",
  finalPhase,
].filter((name, i, a) => a.indexOf(name) === i);
const phases = phaseNames.map((phase) =>
  JSON.parse(fs.readFileSync("work/" + phase + ".json", "utf8")),
);
const holdout = phases.find((p) => p.mode === finalPhase);
const chosen = holdout.profiles.find((p: any) => p.name === selected);
if (!chosen) throw Error("Profile was not validated");
type Row = {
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
function summary(rows: Row[], astar = false) {
  const count = rows.reduce((s, r) => s + r.trials, 0),
    success = rows.reduce(
      (s, r) => s + (astar ? r.astarSuccess : r.success),
      0,
    );
  const energy =
    rows.reduce(
      (s, r) =>
        s +
        (astar ? (r.astarWh ?? 0) : (r.meanWh ?? 0)) *
          (astar ? r.astarSuccess : r.success),
      0,
    ) / Math.max(success, 1);
  const time =
    rows.reduce(
      (s, r) =>
        s +
        (astar ? (r.astarSeconds ?? 0) : (r.meanSeconds ?? 0)) *
          (astar ? r.astarSuccess : r.success),
      0,
    ) / Math.max(success, 1);
  const paired = rows.filter((r) => r.pairedSavings !== null);
  return {
    count,
    success,
    rate: success / count,
    worst: Math.min(
      ...rows.map((r) => (astar ? r.astarSuccess : r.success) / r.trials),
    ),
    meanKWh: success ? energy / 1000 : null,
    meanHours: success ? time / 3600 : null,
    saving: astar
      ? 0
      : paired.length
        ? paired.reduce((s, r) => s + r.pairedSavings!, 0) / paired.length
        : null,
  };
}
const groups = (phase: any) =>
  phase.profiles.map((p: any) => ({
    profile: p.name,
    ...summary(phase.rows.filter((r: Row) => r.profile === p.name)),
  }));
const chosenRows: Row[] = holdout.rows.filter(
    (r: Row) => r.profile === selected,
  ),
  baseRows: Row[] = holdout.rows.filter((r: Row) => r.profile === "baseline");
const report = {
  selectedProfile: chosen,
  selectionCriterion:
    "success first, then conservative energy savings across departure times, with a stronger clearance penalty under high forecast RMS",
  forecast: holdout.forecast,
  snapshotSaved: holdout.snapshotSaved,
  mission: {
    start: [126.345, 34.57],
    end: [126.546, 33.539],
    speedKnots: 30,
    weight: 35,
    budgetWh: 15000000,
    maxHours: 24,
  },
  tuneHours: [
    ...new Set(
      phases
        .filter((p) => !["holdout", "robust-holdout"].includes(p.mode))
        .flatMap((p) => p.hours),
    ),
  ].sort((a: any, b: any) => a - b),
  holdoutHours: holdout.hours,
  uncertainties: holdout.levels,
  trials: holdout.trials,
  episodes: holdout.episodes,
  seedBase: holdout.seedBase,
  overall: {
    astar: summary(chosenRows, true),
    baseline: summary(baseRows),
    optimized: summary(chosenRows),
  },
  byHour: holdout.hours.map((hour: number) => ({
    hour,
    astar: summary(
      chosenRows.filter((r) => r.hour === hour),
      true,
    ),
    baseline: summary(baseRows.filter((r) => r.hour === hour)),
    optimized: summary(chosenRows.filter((r) => r.hour === hour)),
  })),
  byUncertainty: holdout.levels.map((level: number) => ({
    level,
    astar: summary(
      chosenRows.filter((r) => r.level === level),
      true,
    ),
    baseline: summary(baseRows.filter((r) => r.level === level)),
    optimized: summary(chosenRows.filter((r) => r.level === level)),
  })),
  preliminaryHoldout: phases
    .filter((p) => p.mode === "holdout" && p.mode !== finalPhase)
    .map((p) => ({ hours: p.hours, seedBase: p.seedBase, results: groups(p) })),
  tuning: phases
    .filter((p) => !["holdout", "robust-holdout"].includes(p.mode))
    .map((p) => ({
      phase: p.mode,
      hours: p.hours,
      trials: p.trials,
      episodes: p.episodes,
      seedBase: p.seedBase,
      profiles: p.profiles,
      results: groups(p),
    })),
  rows: holdout.rows,
};
fs.mkdirSync("public/data", { recursive: true });
fs.writeFileSync(
  "public/data/optimization-report.json",
  JSON.stringify(report, null, 2),
);
const csv = [
  "phase,profile,departure_hour,uncertainty_pct,trials,success_count,success_rate,mean_energy_kwh,mean_time_h,astar_success_count,astar_mean_energy_kwh,astar_mean_time_h,paired_energy_saving_pct,failure_counts,gamma,alpha_start,alpha_end,epsilon_start,epsilon_min,epsilon_decay,time_weight,energy_multiplier,current_multiplier,goal_reward,clearance_penalty,clearance_rms_gain,clearance_rms_threshold,drift_penalty,failure_penalty,replay_passes,replay_interval,replay_alpha",
];
for (const phase of phases)
  for (const r of phase.rows as Row[]) {
    const p = phase.profiles.find((p: any) => p.name === r.profile);
    csv.push(
      [
        phase.mode,
        r.profile,
        r.hour,
        r.level,
        r.trials,
        r.success,
        r.success / r.trials,
        r.meanWh === null ? "N/A" : r.meanWh / 1000,
        r.meanSeconds === null ? "N/A" : r.meanSeconds / 3600,
        r.astarSuccess,
        r.astarWh === null ? "N/A" : r.astarWh / 1000,
        r.astarSeconds === null ? "N/A" : r.astarSeconds / 3600,
        r.pairedSavings ?? "N/A",
        Object.entries(r.failures)
          .map(([k, v]) => k + ":" + v)
          .join("|"),
        p.gamma,
        p.alphaStart,
        p.alphaEnd,
        p.epsilonStart,
        p.epsilonMin,
        p.epsilonDecay,
        p.time,
        p.energy,
        p.current,
        p.goal,
        p.clearance,
        p.clearanceRmsGain ?? 0,
        p.clearanceRmsThreshold ?? 0,
        p.drift ?? 0,
        p.failure,
        p.replayPasses ?? 0,
        p.replayInterval ?? 0,
        p.replayAlpha ?? 0,
      ].join(","),
    );
  }
fs.writeFileSync(
  "work/optimization-comparison.csv",
  "\ufeff" + csv.join("\n") + "\n",
);
fs.copyFileSync(
  "work/optimization-comparison.csv",
  "public/data/optimization-comparison.csv",
);
console.log(
  JSON.stringify(
    {
      overall: report.overall,
      byHour: report.byHour,
      byUncertainty: report.byUncertainty,
    },
    null,
    2,
  ),
);
