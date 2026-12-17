import { simulator, type Trial } from "../research/monteCarlo";
import { forecastField } from "../engine/forecastField";
import type { Snapshot } from "../services/oceanApi";
let run: ReturnType<typeof simulator>;
self.onmessage = ({ data }) => {
  if (data.snapshot) {
    const snapshot: Snapshot = data.snapshot;
    run = simulator(
      { ...data.cfg, flow: forecastField(snapshot) },
      data.q,
      data.plans,
      Math.max(
        ...snapshot.rows.flatMap((r) => r.hourly.ocean_current_velocity),
      ),
    );
  }
  const { levels, trials, budget } = data;
  for (const level of levels) {
    const rows: Trial[] = [];
    for (let i = 0; i < trials; i++) {
      rows.push(...run(level, i, budget));
      if (i % 10 === 9) postMessage({ level, count: i + 1 });
    }
    postMessage({ level, rows });
  }
  postMessage({ done: true });
};
