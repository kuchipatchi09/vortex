import { colors, names } from "../config/experimentConfig";
import type { Summary } from "../research/performanceMetrics";
import { clamp } from "../engine/interpolation";
export type Metric = "wh" | "success" | "j";
export const fmt = (v: number, d = 1) =>
  Number.isFinite(v) ? v.toFixed(d) : "N/A";
export function Chart({
  data,
  metric,
  level,
  min,
  hover,
  set,
  marks,
}: {
  data: Summary[];
  metric: Metric;
  level: number;
  min: number;
  hover?: number;
  set: (k?: number) => void;
  marks: number[];
}) {
  const ci = metric === "wh" ? "energyCI" : "successCI";
  const all = data
    .flat()
    .flatMap((a) => (metric === "j" ? [a.j] : [a[metric], ...a[ci]]))
    .filter(Number.isFinite);
  const max = metric === "success" ? 1 : Math.max(0.001, ...all) * 1.05;
  const x = (n: number) => 40 + n * 7.4,
    y = (v: number) => 82 - (76 * v) / max;
  const label = (v: number) =>
    metric === "success"
      ? fmt(v * 100, 0) + "%"
      : fmt(metric === "wh" ? v / 1000 : v, metric === "j" ? 3 : 0);
  const sample = data.find((a) => a[0].level === (hover ?? level));
  return (
    <section className="chart">
      <h4>
        {
          { wh: "추정 에너지 · kWh", success: "도달률 · %", j: "종합 비용 J" }[
            metric
          ]
        }
        <small>
          {hover ?? level}%　
          {sample?.map((a, i) => (
            <span
              key={i}
              style={{ color: "var(--series" + i + ")" }}
              title={names[i]}
            >
              {label(a[metric])}{" "}
            </span>
          ))}
        </small>
      </h4>
      <svg
        viewBox="0 0 424 103"
        onPointerLeave={() => set()}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect(),
            n = clamp(
              (((e.clientX - rect.left) / rect.width) * 424 - 40) / 7.4,
              0,
              50,
            );
          set(
            data.reduce((a, b) =>
              Math.abs(a[0].level - n) < Math.abs(b[0].level - n) ? a : b,
            )[0].level,
          );
        }}
      >
        <path d="M40 5V82H410M40 44H410" fill="none" stroke="var(--hairline)" />
        <text x="0" y="13" style={{ fontSize: 11 }}>
          {label(max)}
        </text>
        <text x="16" y="82">
          0
        </text>
        {[0, 10, 20, 30, 40, 50].map((k) => (
          <text key={k} x={x(k)} y="99" textAnchor="middle">
            {k}%
          </text>
        ))}
        {metric === "success" && (
          <path
            d={"M40 " + y(min / 100) + "H410"}
            stroke="var(--text-secondary)"
            strokeDasharray="4 4"
          />
        )}
        {metric === "j" &&
          marks.map((n, i) => (
            <path
              key={i}
              d={"M" + x(n) + " 5V82"}
              stroke="#d29922"
              strokeDasharray="2 2"
            />
          ))}
        {colors.map((color, i) => {
          const rows = data.map((s) => s[i]);
          return (
            <g
              key={i}
              stroke={"var(--series" + i + ")"}
              fill={"var(--series" + i + ")"}
            >
              {rows.map((a, k) => {
                const b = rows[k + 1];
                if (!Number.isFinite(a[metric])) return null;
                const pos = (v: typeof a, z: number) => x(v.level) + "," + y(z);
                return (
                  <g key={k}>
                    {b && Number.isFinite(b[metric]) && (
                      <>
                        {metric !== "j" &&
                          Number.isFinite(a[ci][0] + b[ci][0]) && (
                            <polygon
                              points={[
                                pos(a, a[ci][0]),
                                pos(a, a[ci][1]),
                                pos(b, b[ci][1]),
                                pos(b, b[ci][0]),
                              ].join(" ")}
                              opacity=".13"
                              stroke="none"
                            />
                          )}
                        <line
                          x1={x(a.level)}
                          y1={y(a[metric])}
                          x2={x(b.level)}
                          y2={y(b[metric])}
                          strokeWidth={1.5}
                          strokeDasharray={i === 2 ? "5 2" : undefined}
                        />
                      </>
                    )}
                    <circle
                      cx={x(a.level)}
                      cy={y(a[metric])}
                      r={a.level === hover ? 3 : 1.4}
                    />
                  </g>
                );
              })}
            </g>
          );
        })}
        <path d={"M" + x(level) + " 4V82"} stroke="var(--text-primary)" />
        {hover !== undefined && (
          <path d={"M" + x(hover) + " 4V82"} stroke="#7d8b99" />
        )}
      </svg>
    </section>
  );
}
