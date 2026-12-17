import { clamp, dist, geo, type P } from "./interpolation";
import type { Route } from "./physics";

export type VesselFix = {
  point: P;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  timestamp: number;
};

export function bearing(from: P, to: P) {
  return (
    ((Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI + 360) % 360
  );
}

export function routeProgress(route: Route, position: P) {
  if (!route.ok || route.path.length < 2) return;
  const path = route.path;
  let nearest = Infinity,
    leg = 1,
    fraction = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1].p,
      b = path[i].p;
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const f = clamp(
      ((position[0] - a[0]) * dx + (position[1] - a[1]) * dy) /
        (dx * dx + dy * dy || 1),
      0,
      1,
    );
    const d = dist(position, [a[0] + f * dx, a[1] + f * dy]);
    if (d < nearest) {
      nearest = d;
      leg = i;
      fraction = f;
    }
  }
  const total = path.slice(1).reduce((sum, point) => sum + point.d, 0);
  let remaining = path[leg].d * (1 - fraction),
    seconds = path[leg].t * (1 - fraction);
  for (let i = leg + 1; i < path.length; i++) {
    remaining += path[i].d;
    seconds += path[i].t;
  }
  const nextIndex = fraction > 0.98 && leg < path.length - 1 ? leg + 1 : leg;
  const next = path[nextIndex].p;
  return {
    nearest,
    remaining,
    seconds,
    percent: clamp(100 * (1 - remaining / (total || 1)), 0, 100),
    next,
    nextIndex,
    nextDistance: dist(position, next),
    nextBearing: bearing(position, next),
  };
}

export function exportGpx(route: Route) {
  if (!route.ok) return;
  const points = route.path
    .map((point, i) => {
      const [lon, lat] = geo(point.p);
      return `<rtept lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><name>WP${String(i).padStart(2, "0")}</name></rtept>`;
    })
    .join("\n");
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="VORTEX" xmlns="http://www.topografix.com/GPX/1/1">' +
    "<rte><name>VORTEX reference plan</name>" +
    points +
    "</rte></gpx>";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([xml], { type: "application/gpx+xml" }),
  );
  link.download = "VORTEX-reference-route.gpx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
