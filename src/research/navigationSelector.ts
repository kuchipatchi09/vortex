import type { Summary } from "./performanceMetrics";
export function rank(data: Summary, min: number) {
  return data
    .filter((v) => v.success > 0 && v.success * 100 >= min)
    .sort((a, b) => a.j - b.j);
}
