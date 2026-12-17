import { region } from "../query.js";
import { useEffect, useRef } from "react";
import { MercatorCoordinate as MC } from "maplibre-gl";
import { clamp, geo, xy, X, type P, type Field } from "../engine/interpolation";
import type { Config, Route } from "../engine/physics";
import { probabilityLayer } from "./ProbabilityLayer";
import type { Trial } from "../research/monteCarlo";
import land from "../land.json";
import { endpointName } from "../config/route";
import type { VesselFix } from "../engine/navigation";
import type { RouteComparison } from "./TrainingInsights";
type Props = {
  flowMotion: boolean;
  toggleFlow: () => void;
  guidanceOpen: boolean;
  toggleGuidance: () => void;
  fix?: VesselFix;
  nextWaypoint?: P;
  centerRequest?: number;
  light: boolean;
  trials?: Trial[];
  flow: Field;
  cfg: Config;
  routes?: Route[];
  comparison?: RouteComparison;
  active: number;
  time: number;
  pick: (p: P) => void;
  selecting: boolean;
};
const merc = (p: P) => MC.fromLngLat(p);
const center = merc([
  (region.west + region.east) / 2,
  (region.south + region.north) / 2,
]);
const places: { name: string; point: P; detail?: boolean }[] = [
  { name: "목포", point: [126.39, 34.8] },
  { name: "여수", point: [127.74, 34.74] },
  { name: "거문도", point: [127.3, 34.03] },
  { name: "부산", point: [129.07, 35.15] },
  { name: "대마도", point: [129.3, 34.4] },
  { name: "포항", point: [129.36, 36.04] },
  { name: "울산", point: [129.31, 35.54] },
  { name: "해남", point: [126.6, 34.65] },
  { name: "진도", point: [126.18, 34.46] },
  { name: "완도", point: [126.7, 34.3] },
  { name: "추자도", point: [126.33, 33.96] },
  { name: "제주도", point: [126.52, 33.39] },
  { name: "제주시", point: [126.53, 33.51], detail: true },
  { name: "서귀포", point: [126.56, 33.25], detail: true },
  { name: "우도", point: [126.96, 33.51], detail: true },
  { name: "제주해협", point: [126.73, 33.88] },
];
const blue = "#2F81F7";
export default function OceanMap(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    state = useRef(props),
    camera = useRef({ x: center.x, y: center.y, z: 1 });
  state.current = props;
  function zoom(k: number) {
    const c = camera.current;
    c.z = clamp(c.z * k, 0.38, 9);
  }
  useEffect(() => {
    const el = canvas.current!,
      display = el.getContext("2d")!,
      c = camera.current;
    const backdrop = document.createElement("canvas");
    const background = backdrop.getContext("2d")!;
    let ctx = display;
    let baseKey = "",
      renderKey = "";
    let shoreMask = new Path2D();
    let lastState: Props | undefined;
    let lastCenterRequest = 0;
    let w = 0,
      h = 0,
      scale = 0,
      id = 0,
      last = 0,
      positions: number[][] = [],
      prev = -1;
    function project([lon, lat]: P): P {
      const q = merc([lon, lat]);
      return [(q.x - c.x) * scale + w / 2, (q.y - c.y) * scale + h / 2];
    }
    function inverse(x: number, y: number) {
      return xy(
        new MC(c.x + (x - w / 2) / scale, c.y + (y - h / 2) / scale)
          .toLngLat()
          .toArray(),
      );
    }
    const screen = (p: P) => project(geo(p));
    const pointers = new Map<number, P>();
    let moved = 0,
      gap = 0;
    function down(e: PointerEvent) {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      moved = pointers.size > 1 ? 10 : 0;
      gap = 0;
    }
    function move(e: PointerEvent) {
      const a = pointers.get(e.pointerId);
      if (!a) return;
      const dx = e.clientX - a[0],
        dy = e.clientY - a[1];
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      moved += Math.hypot(dx, dy);
      if (pointers.size === 2) {
        const [p, q] = [...pointers.values()],
          d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (gap) zoom(d / gap);
        gap = d;
      } else if (moved > 3) {
        c.x += -dx / scale;
        c.y += -dy / scale;
      }
    }
    function up(e: PointerEvent) {
      pointers.delete(e.pointerId);
      if (moved <= 3 && e.type === "pointerup")
        state.current.pick(inverse(e.clientX, e.clientY));
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      const before = c.z;
      zoom(Math.exp(-e.deltaY * 0.0015));
      c.x += ((e.clientX - w / 2) / scale) * (1 - before / c.z);
      c.y += ((e.clientY - h / 2) / scale) * (1 - before / c.z);
    }
    el.onpointerdown = down;
    el.onpointermove = move;
    el.onpointerup = el.onpointercancel = up;
    el.onwheel = wheel;
    function line(points: P[], color: string, width = 1) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    function circle(
      [x, y]: P,
      r: number,
      color: string,
      fill: string,
      width = 1.5,
    ) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    let layer: HTMLCanvasElement | undefined,
      lastRows: Trial[] | undefined,
      key = "";
    const shores = land
      .filter((r) => r.some(([x, y]) => x > 123 && x < 130 && y > 30 && y < 35))
      .map((r) => {
        const pts = r.map((p) => merc(p as P));
        return {
          pts,
          left: Math.min(...pts.map((p) => p.x)),
          right: Math.max(...pts.map((p) => p.x)),
          top: Math.min(...pts.map((p) => p.y)),
          bottom: Math.max(...pts.map((p) => p.y)),
        };
      });
    function frame(now: number) {
      id = requestAnimationFrame(frame);
      if (now - last < 1000 / 12 || document.hidden) return;
      const dt = Math.min(160, now - last);
      last = now;
      const {
        cfg,
        flow,
        routes,
        active,
        time,
        light,
        flowMotion,
        fix,
        nextWaypoint,
        centerRequest,
        comparison,
      } = state.current;
      if (centerRequest && centerRequest !== lastCenterRequest && fix) {
        lastCenterRequest = centerRequest;
        const [lon, lat] = geo(fix.point);
        const location = merc([clamp(lon, 122, 132), clamp(lat, 29, 40)]);
        Object.assign(c, { x: location.x, y: location.y });
      }
      const sea = light ? "#F0F5F8" : "#0A0E12",
        ink = light ? "#152C40" : "#E6EDF3",
        grid = light ? "#d2dfe7" : "#19222b",
        tick = light ? "#506777" : "#97a9bb";
      const ratio = Math.min(devicePixelRatio, 1.5);
      if (w !== el.clientWidth || h !== el.clientHeight) {
        w = el.clientWidth;
        h = el.clientHeight;
        el.width = w * ratio;
        el.height = h * ratio;
        backdrop.width = el.width;
        backdrop.height = el.height;
        display.setTransform(ratio, 0, 0, ratio, 0, 0);
        background.setTransform(ratio, 0, 0, ratio, 0, 0);
        baseKey = "";
      }
      if (!w || !h) return;
      const mobile = w < 760 || h < 520;
      scale = Math.min(w / (mobile ? 1.42 : 1.48), h / 2.12) * 360 * c.z;
      c.x = clamp(c.x, merc([122, 32]).x, merc([132, 32]).x);
      c.y = clamp(c.y, merc([126, 36]).y, merc([126, 29]).y);
      const pixelsPerDegree = scale / 360;
      const [l, s, r, n] = flow.bounds;
      const [left, bottom] = screen([l, s]);
      const [right, top] = screen([r, n]);
      const cameraKey = [w, h, c.x, c.y, scale, light, l, s, r, n].join(",");
      const currentRenderKey = cameraKey + "," + flowMotion;
      if (
        !flowMotion &&
        renderKey === currentRenderKey &&
        lastState === state.current
      )
        return;
      renderKey = currentRenderKey;
      lastState = state.current;
      if (baseKey !== cameraKey) {
        baseKey = cameraKey;
        ctx = background;
        ctx.fillStyle = sea;
        ctx.fillRect(0, 0, w, h);
        const visibleShores = shores.filter(
          (ring) =>
            ring.top <= c.y + h / 2 / scale &&
            ring.bottom >= c.y - h / 2 / scale &&
            ring.left <= c.x + w / 2 / scale &&
            ring.right >= c.x - w / 2 / scale,
        );
        for (const ring of visibleShores) {
          line(
            ring.pts.map((p) => [
              (p.x - c.x) * scale + w / 2,
              (p.y - c.y) * scale + h / 2,
            ]),
            light ? "#6f8c83" : "#718675",
            1.4,
          );
          ctx.fillStyle = light ? "#d1ded1" : "#293d38";
          ctx.fill();
        }
        ctx.font = '12px "Asta Sans Variable", sans-serif';
        ctx.textAlign = "center";
        ctx.fillStyle = tick;
        const interval =
          pixelsPerDegree > 2200
            ? 0.05
            : pixelsPerDegree > 1050
              ? 0.1
              : pixelsPerDegree > 475
                ? 0.2
                : pixelsPerDegree > 230
                  ? 0.5
                  : 1;
        for (let k = -24; k <= 60; k++) {
          const longitude = 126 + k * interval;
          const latitude = 34 + k * interval;
          const [x] = project([longitude, 34]);
          const y = Math.abs(latitude) <= 85 ? project([126, latitude])[1] : -1;
          if (x > 0 && x < w) {
            line(
              [
                [x, 0],
                [x, h],
              ],
              grid,
              0.7,
            );
            if (!mobile && x > 265 && x < w - 220)
              ctx.fillText((126 + k * interval).toFixed(3) + "° E", x, h - 14);
            for (let j = -15; j <= 55; j++) {
              const latitude = 34 + j * interval;
              if (Math.abs(latitude) > 85) continue;
              const yy = project([126, latitude])[1];
              if (yy > 0 && yy < h) {
                line(
                  [
                    [x - 3, yy],
                    [x + 3, yy],
                  ],
                  light ? "#a4b6c2" : "#40505c",
                );
                line(
                  [
                    [x, yy - 3],
                    [x, yy + 3],
                  ],
                  light ? "#a4b6c2" : "#40505c",
                );
              }
            }
          }
          if (y > 0 && y < h) {
            line(
              [
                [0, y],
                [w, y],
              ],
              grid,
              0.7,
            );
            if (!mobile && y > 190 && y < h - 155)
              ctx.fillText((34 + k * interval).toFixed(3) + "° N", 48, y - 6);
          }
        }
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = light ? "#95a9b7" : "#344452";
        ctx.strokeRect(left, top, right - left, bottom - top);
        ctx.setLineDash([]);
        const labelX = clamp(left + 10, 14, w - 125);
        if (right > 125 && left < w - 125 && top > 20 && top < h - 80) {
          ctx.textAlign = "left";
          ctx.font = '500 12px "Asta Sans Variable", sans-serif';
          ctx.fillStyle = light ? "#456479" : "#b0c3d4";
          ctx.strokeStyle = sea;
          ctx.lineWidth = 3;
          ctx.strokeText("해류 예보 영역", labelX, top - 8);
          ctx.fillText("해류 예보 영역", labelX, top - 8);
        }
        shoreMask = new Path2D();
        shoreMask.rect(0, 0, w, h);
        for (const ring of visibleShores) {
          ring.pts.forEach((p, i) => {
            const x = (p.x - c.x) * scale + w / 2;
            const y = (p.y - c.y) * scale + h / 2;
            if (i === 0) shoreMask.moveTo(x, y);
            else shoreMask.lineTo(x, y);
          });
          shoreMask.closePath();
        }
        ctx = display;
      }
      ctx.drawImage(backdrop, 0, 0, w, h);
      const visibleWidth = Math.max(0, Math.min(w, right) - Math.max(0, left));
      const visibleHeight = Math.max(0, Math.min(h, bottom) - Math.max(0, top));
      const count = clamp(
        Math.round((visibleWidth * visibleHeight) / 300),
        180,
        mobile ? 700 : 1600,
      );
      if (prev !== scale) {
        positions = [];
        prev = scale;
      }
      const lo = inverse(0, h),
        hi = inverse(w, 0),
        x0 = Math.max(l, lo[0]),
        x1 = Math.min(r, hi[0]),
        y0 = Math.max(s, lo[1]),
        y1 = Math.min(n, hi[1]);
      const px = scale / (360 * X);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      ctx.clip(shoreMask, "evenodd");
      const traces = Array.from({ length: 6 }, () => new Path2D());
      for (let i = 0; i < count && x0 < x1 && y0 < y1; i++) {
        let a = positions[i];
        if (!a || a[2] > 1 || a[0] < x0 || a[0] > x1 || a[1] < y0 || a[1] > y1)
          a = positions[i] = [
            x0 + Math.random() * (x1 - x0),
            y0 + Math.random() * (y1 - y0),
            Math.random() * 0.85,
            Math.random(),
          ];
        const p: P = [a[0], a[1]],
          v = flow.at(p, cfg.hour),
          [x, y] = screen(p);
        if (flowMotion) a[2] += dt / (1800 + a[3] * 2100);
        const edgeFade =
          !mobile && x > w - 190 && y > h - 310
            ? 0.22
            : mobile && y > h - 210 && h > 510
              ? 0.25
              : 1;
        const opacity =
          edgeFade *
          (state.current.trials?.length ? 0.55 : 1) *
          Math.sin(a[2] * Math.PI) *
          (0.28 + 0.56 * a[3]) *
          clamp(Math.min(y - 55, h - y - 62) / 110, 0.13, 1);
        const f = (mobile ? 32 : 58) * (0.55 + a[3]);
        const dx = v[0] * f,
          dy = -v[1] * f;
        const intensity = clamp(Math.round(opacity * 5), 0, 5);
        const trace = traces[intensity];
        trace.moveTo(x - dx, y - dy);
        trace.lineTo(x, y);
        if (flowMotion) {
          a[0] += (v[0] * dt * 0.092) / px;
          a[1] += (v[1] * dt * 0.092) / px;
        }
      }
      ctx.strokeStyle = light ? "#28475c" : "#beccda";
      ctx.lineWidth = 0.85;
      traces.forEach((trace, i) => {
        ctx.globalAlpha = 0.08 + i * 0.15;
        ctx.stroke(trace);
      });
      ctx.restore();
      for (const place of places) {
        if (place.detail && pixelsPerDegree < 300) continue;
        let [x, y] = project(place.point);
        if (mobile && place.name === "해남") {
          const panel = el.parentElement
            ?.querySelector("main")
            ?.getBoundingClientRect();
          if (panel && y < panel.bottom + 12)
            x = Math.min(w - 35, Math.max(x, panel.right + 27));
        }
        if (x < 35 || x > w - 35 || y < 22 || y > h - 75) continue;
        if (
          place.detail &&
          [cfg.start, cfg.end].some((p) => {
            const q = screen(p);
            return Math.hypot(q[0] - x, q[1] - y) < 24;
          })
        )
          continue;
        const primary =
          place.name === "제주도" ||
          place.name === "해남" ||
          place.name === "진도";
        ctx.textAlign = "center";
        ctx.font = `${primary ? "700 17" : "500 12"}px "Asta Sans Variable", sans-serif`;
        ctx.strokeStyle = sea;
        ctx.lineWidth = 3;
        ctx.fillStyle = primary ? ink : tick;
        ctx.strokeText(place.name, x, y);
        ctx.fillText(place.name, x, y);
      }
      ctx.lineJoin = "round";
      if (comparison) {
        ctx.setLineDash([6, 5]);
        line(
          comparison.before.path.map((a) => screen(a.p)),
          light ? "#657686" : "#b6c5d3",
          2,
        );
        ctx.setLineDash([]);
      }
      if (!comparison)
        routes?.forEach((route, i) => {
          if (i !== active) {
            ctx.setLineDash([6, 6]);
            line(
              route.path.map((a) => screen(a.p)),
              light ? "rgba(19,42,62,.38)" : "rgba(230,237,243,.30)",
              1.7,
            );
            ctx.setLineDash([]);
          }
        });
      const rows = state.current.trials;
      if (!comparison && rows?.length) {
        const k = [w, h, c.x, c.y, scale, active, light].join(",");
        if (key !== k || rows !== lastRows) {
          layer = probabilityLayer(rows, active, screen, w, h, light);
          lastRows = rows;
          key = k;
        }
        if (layer) ctx.drawImage(layer, 0, 0);
      }
      const path = comparison?.after.path ?? routes?.[active]?.path;
      if (path)
        line(
          path.map((a) => screen(a.p)),
          blue,
          2,
        );
      ctx.textAlign = "center";
      const start = screen(cfg.start),
        end = screen(cfg.end);
      for (const [p, label, offset] of [
        [start, endpointName(cfg.start, "start"), 26],
        [end, endpointName(cfg.end, "end"), -19],
      ] as const) {
        circle(p, 8, ink, sea, 2);
        circle(p, 3, blue, blue);
        ctx.font = '600 14px "Asta Sans Variable",sans-serif';
        ctx.strokeStyle = sea;
        ctx.lineWidth = 4;
        ctx.strokeText(label, p[0], p[1] + offset);
        ctx.fillStyle = ink;
        ctx.fillText(label, p[0], p[1] + offset);
      }
      if (path && path.length > 1 && time > 0) {
        let t = time,
          k = 1;
        while (k < path.length - 1 && t > path[k].t) t -= path[k++].t;
        const a = screen(path[k - 1].p),
          b = screen(path[k].p),
          f = clamp(t / path[k].t, 0, 1);
        ctx.save();
        ctx.translate(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
        ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
        line(
          [
            [14, 0],
            [-10, -8],
            [-6, 0],
            [-10, 8],
            [14, 0],
          ],
          sea,
          3,
        );
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.restore();
      }
      if (nextWaypoint) {
        const waypoint = screen(nextWaypoint);
        circle(waypoint, 6, "#D29922", sea, 2);
        ctx.fillStyle = light ? "#775000" : "#e0b25b";
        ctx.font = '600 12px "Asta Sans Variable",sans-serif';
        ctx.textAlign = "center";
        ctx.strokeStyle = sea;
        ctx.lineWidth = 3;
        if (
          [start, end].every(
            (p) => Math.hypot(p[0] - waypoint[0], p[1] - waypoint[1]) > 32,
          )
        ) {
          ctx.strokeText("다음 WP", waypoint[0], waypoint[1] - 12);
          ctx.fillText("다음 WP", waypoint[0], waypoint[1] - 12);
        }
      }
      if (
        fix &&
        geo(fix.point)[0] >= 122 &&
        geo(fix.point)[0] <= 132 &&
        geo(fix.point)[1] >= 29 &&
        geo(fix.point)[1] <= 36
      ) {
        const p = screen(fix.point);
        const stale = Date.now() - fix.timestamp > 30000;
        const gpsColor = stale ? tick : "#3CB5A2";
        const accuracy = fix.accuracy * px;
        if (accuracy > 3 && accuracy < Math.max(w, h) * 2)
          circle(p, accuracy, gpsColor, "rgba(60,181,162,.13)", 1);
        circle(p, 7, sea, gpsColor, 2);
        if (fix.heading !== null) {
          const angle = (fix.heading * Math.PI) / 180;
          line(
            [p, [p[0] + Math.sin(angle) * 19, p[1] - Math.cos(angle) * 19]],
            gpsColor,
            2,
          );
        }
        ctx.fillStyle = gpsColor;
        ctx.font = '600 13px "Asta Sans Variable",sans-serif';
        ctx.textAlign = "center";
        ctx.strokeStyle = sea;
        ctx.lineWidth = 3;
        const label = stale ? "GPS 이전 위치" : "내 위치";
        ctx.strokeText(label, p[0], p[1] + 22);
        ctx.fillText(label, p[0], p[1] + 22);
      }
      {
        const research = el.parentElement?.classList.contains("research");
        let scaleY = mobile ? (research ? h - 18 : h * 0.41) : h - 81;
        if (mobile && !research && Math.abs(top - scaleY) < 32) scaleY -= 42;
        const scaleX = mobile ? (research ? w - 145 : 16) : 34;
        const nm =
          [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100]
            .filter((v) => v * 1852 * px < 125)
            .at(-1) ?? 0.1;
        const x = scaleX + nm * 1852 * px;
        line(
          [
            [scaleX, scaleY - 5],
            [scaleX, scaleY],
            [x, scaleY],
            [x, scaleY - 5],
          ],
          tick,
        );
        ctx.fillStyle = tick;
        ctx.textAlign = "left";
        ctx.font = '12px "Asta Sans",sans-serif';
        ctx.fillText(
          nm + " nm · " + Number((nm * 1.852).toFixed(3)) + " km",
          scaleX,
          scaleY - 10,
        );
      }
    }
    id = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(id);
    };
  }, []);
  return (
    <>
      <canvas
        ref={canvas}
        style={{ cursor: props.selecting ? "crosshair" : "grab" }}
        aria-label="해남 제주 해협 해류 지도"
      />
      <aside>
        <button
          className="north"
          title="해남 제주 전체 지도"
          aria-label="해남 제주 전체 지도"
          onClick={() =>
            Object.assign(camera.current, { x: center.x, y: center.y, z: 1 })
          }
        >
          N
          <svg viewBox="0 0 40 40">
            <circle cx="20" cy="20" r="19" fill="none" stroke="#576470" />
            <path fill="currentColor" d="M20 5L26 26L20 22L14 26Z" />
          </svg>
        </button>
        <button
          className="route-focus"
          title="항로 확대"
          aria-label="항로 확대"
          onClick={() => {
            const [l, b, r, t] = props.flow.bounds;
            const middle = merc(geo([(l + r) / 2, (b + t) / 2]));
            const a = merc(geo([l, b]));
            const z = merc(geo([r, t]));
            const width = canvas.current?.clientWidth ?? 1;
            const height = canvas.current?.clientHeight ?? 1;
            const mobile = width < 760 || height < 520;
            const base =
              Math.min(width / (mobile ? 1.42 : 1.48), height / 2.12) * 360;
            const fit = Math.min(
              (width * 0.82) / (z.x - a.x),
              (height * 0.7) / (a.y - z.y),
            );
            Object.assign(camera.current, {
              x: middle.x,
              y: middle.y,
              z: fit / base,
            });
          }}
        >
          항로
        </button>
        <button aria-label="확대" onClick={() => zoom(1.25)}>
          +
        </button>
        <button aria-label="축소" onClick={() => zoom(0.8)}>
          −
        </button>
        <button
          className="map-tool"
          aria-pressed={props.flowMotion}
          aria-label={
            props.flowMotion ? "해류 애니메이션 정지" : "해류 애니메이션 재생"
          }
          title="해류 애니메이션 · 12 fps"
          onClick={props.toggleFlow}
        >
          해류 <span>{props.flowMotion ? "ON" : "OFF"}</span>
        </button>
        <button
          className="map-tool guidance"
          aria-pressed={props.guidanceOpen}
          aria-label="운항 안내"
          onClick={props.toggleGuidance}
        >
          운항
          <br />
          안내
        </button>
      </aside>
    </>
  );
}
