import type { Trial } from "../research/monteCarlo";
import { dist, type P } from "../engine/interpolation";
export function probabilityLayer(
  trials: Trial[],
  active: number,
  project: (p: P) => P,
  w: number,
  h: number,
  light: boolean,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!,
    rows = trials.filter((r) => r.alg === active);
  const hits = new Map<number, number>();
  // Count a cell once per realization even when a path loops.
  const traces = rows.map(({ path }) => {
    const seen = new Set<number>(),
      samples: { id: number; p: P }[] = [];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        steps = Math.ceil(dist(a, b) / 80);
      for (let j = 0; j <= steps; j++) {
        const p: P = [
          a[0] + ((b[0] - a[0]) * j) / steps,
          a[1] + ((b[1] - a[1]) * j) / steps,
        ];
        const id = Math.floor(p[0] / 200) * 1000 + Math.floor(p[1] / 200);
        if (!seen.has(id)) {
          hits.set(id, (hits.get(id) ?? 0) + 1);
          seen.add(id);
        }
        samples.push({ id, p });
      }
    }
    return samples;
  });
  c.lineWidth = 0.5;
  traces.forEach((samples) => {
    let old = false;
    c.beginPath();
    samples.forEach(({ id, p }, i) => {
      const rare = hits.get(id)! / rows.length < 0.18;
      if (i && rare !== old) {
        c.stroke();
        c.beginPath();
        c.moveTo(...project(samples[i - 1].p));
      }
      c.strokeStyle = rare
        ? "rgba(210,153,34,.12)"
        : light
          ? "rgba(23,55,86,.11)"
          : "rgba(230,237,243,.11)";
      c.lineTo(...project(p));
      old = rare;
    });
    c.stroke();
  });
  c.fillStyle = "#E5534B";
  for (const row of rows)
    if (row.reason) {
      c.beginPath();
      c.arc(...project(row.path.at(-1)!), 2.5, 0, Math.PI * 2);
      c.fill();
    }
  return canvas;
}
