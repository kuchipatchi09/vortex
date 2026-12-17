import type { Summary } from "./performanceMetrics";
import { margin } from "./statistics";
export function crossovers(data: Summary[]) {
  const found = [];
  for (const [a, b] of [
    [0, 1],
    [0, 2],
    [1, 2],
  ]) {
    let prev: Summary | undefined;
    const clear = (s: Summary) =>
      Math.abs(s[a].j - s[b].j) >
      margin(s[a].costs.map((c, i) => c - s[b].costs[i]));
    for (const row of data) {
      const d = row[a].j - row[b].j;
      if (!d) continue;
      if (prev) {
        const p = prev[a].j - prev[b].j;
        if (d * p < 0) {
          const left = prev[a].level,
            right = row[a].level;
          found.push({
            a,
            b,
            left,
            right,
            at: left + ((right - left) * p) / (p - d),
            clear: clear(prev) && clear(row),
          });
        }
      }
      prev = row;
    }
  }
  return found;
}
