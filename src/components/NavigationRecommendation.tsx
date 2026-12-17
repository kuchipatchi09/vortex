import type { Summary } from "../research/performanceMetrics";
import { names } from "../config/experimentConfig";
import { fmt } from "./ComparisonChart";
export function Recommendation({ ranked }: { ranked: Summary }) {
  const [a, b] = ranked;
  if (!a) return <h3>추천 가능한 항법 없음</h3>;
  return (
    <div className="recommend">
      <strong>추천　{names[a.alg]}</strong>　{fmt(a.wh / 1000)} kWh{"　"}
      {fmt(a.seconds / 3600, 2)} h　도달 {fmt(a.success * 100)}%<br />
      <small>
        비용 {fmt(a.j, 4)}
        {"　"}
        {b
          ? names[b.alg] + " 대비 비용 차이 " + fmt(b.j - a.j, 4)
          : "기준을 충족한 유일한 항법"}
      </small>
    </div>
  );
}
