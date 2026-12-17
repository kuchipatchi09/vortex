import { area, areas } from "./query.js";
import { useState, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/asta-sans";
import "./styles/global.css";
import "./styles/research.css";
import "./styles/theme.css";
import { ocean, type Snapshot } from "./services/oceanApi";
import { field, geo, xy, dist, type P } from "./engine/interpolation";
import { safe, totals, type Config, type Route } from "./engine/physics";
import OceanMap from "./components/OceanMap";
import Showcase from "./components/Showcase";
import VoyageGuide from "./components/VoyageGuide";
import type { VesselFix } from "./engine/navigation";
import { Control, pad } from "./components/Controls";
import ResearchMode, { type Results } from "./components/ResearchMode";
import type { RouteComparison } from "./components/TrainingInsights";
import { model, names, trainingOptions } from "./config/experimentConfig";
import { defaultRoute, endpointName } from "./config/route";
import {
  trainingKey,
  readTraining,
  writeTraining,
} from "./services/trainingCache";
import type { Trial } from "./research/monteCarlo";
const kst = (ms: number) =>
  new Date(ms + 32400000).toISOString().slice(0, 16).replace("T", " ");
function App({ snapshot, label }: { snapshot: Snapshot; label: string }) {
  const [light, theme] = useState(() => {
    try {
      return localStorage.vortexTheme === "light";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    try {
      localStorage.vortexTheme = light ? "light" : "dark";
    } catch {}
  }, [light]);
  const flow = useMemo(() => field(snapshot), [snapshot]);
  const [cfg, change] = useState<Config>({
    start: xy(defaultRoute.start),
    end: xy(defaultRoute.end),
    hour: 9,
    weight: 35,
    speedKnots: model.cruiseKnots,
    trainingEpisodes: model.episodes,
  });
  const [active, select] = useState(2),
    [result, show] = useState<Results>(),
    [status, report] = useState("학습 준비");
  const [which, choose] = useState<"start" | "end" | null>(null),
    [err, warn] = useState("");
  const [trials, layer] = useState<Trial[]>([]);
  const [baseline, setBaseline] = useState<Route[]>();
  const [comparison, setComparison] = useState<RouteComparison>();
  const [flowMotion, setFlowMotion] = useState(true);
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  const [fix, setFix] = useState<VesselFix>();
  const [nextWaypoint, setNextWaypoint] = useState<P>();
  const [centerRequest, centerVessel] = useState(0);
  function closeGuide() {
    setGuidanceOpen(false);
    setFix(undefined);
    setNextWaypoint(undefined);
  }
  function toggleGuide() {
    if (guidanceOpen) closeGuide();
    else {
      toggle(false);
      setGuidanceOpen(true);
    }
  }
  const [analysis, toggle] = useState(false),
    [playing, play] = useState(false),
    [time, seek] = useState(0);
  useEffect(() => {
    show(undefined);
    setBaseline(undefined);
    setComparison(undefined);
    layer([]);
    toggle(false);
    report("학습 준비");
    play(false);
    seek(0);
    let worker: Worker | undefined;
    let cancelled = false;
    const key = trainingKey(snapshot, cfg);
    const count = cfg.trainingEpisodes ?? model.episodes;
    const completed = (data: Results, cached = false) => {
      show(data);
      report(
        data.routes[2].ok
          ? "학습 완료 · " +
              count.toLocaleString("ko-KR") +
              "회" +
              (cached ? " · 저장" : "")
          : "학습 실패 · 미도달",
      );
    };
    const timer = setTimeout(async () => {
      const saved = await readTraining(key);
      if (cancelled) return;
      if (saved) {
        completed(saved, true);
        return;
      }
      worker = new Worker(
        new URL("./workers/training.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = ({ data }) => {
        if (data.baseline) {
          setBaseline(data.baseline);
          return;
        }
        if (data.progress) {
          report(
            "학습 중 " +
              Math.round((data.progress / count) * 100) +
              "% · 평가 도달 " +
              Math.round((data.evaluation?.successRate ?? 0) * 100) +
              "%",
          );
          return;
        }
        completed(data);
        void writeTraining(key, data);
        worker?.terminate();
      };
      worker.onerror = () => report("학습 오류");
      worker.postMessage({ snapshot, config: cfg });
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [snapshot, cfg]);
  const displayedRoutes = result?.routes ?? baseline;
  const route = displayedRoutes?.[active],
    s = route && totals(route),
    duration = s?.t ?? 0;
  useEffect(() => {
    play(false);
    seek(0);
  }, [active]);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now(),
      from = time;
    let id = 0,
      last = 0;
    function run(now: number) {
      const v = from + ((now - start) * duration) / 25000;
      if (now - last >= 1000 / 12 || v >= duration) {
        seek(Math.min(v, duration));
        last = now;
      }
      if (v < duration) id = requestAnimationFrame(run);
      else play(false);
    }
    id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  }, [playing, duration]);
  function pick(
    p: P,
    key = which ?? (dist(p, cfg.start) < dist(p, cfg.end) ? "start" : "end"),
  ) {
    if (!safe(p, p, flow)) {
      warn("예보 범위 안의 바다를 선택하세요.");
      return false;
    }
    if (dist(p, cfg[key === "start" ? "end" : "start"]) <= 650) {
      warn("두 지점을 650 m보다 멀리 지정하세요.");
      return false;
    }
    warn("");
    choose(null);
    change({ ...cfg, [key]: p });
    return true;
  }
  const places = area.places
    .map((p) => ({
      name: String(p[0]),
      point: [Number(p[1]), Number(p[2])] as P,
    }))
    .filter((p) => safe(xy(p.point), xy(p.point), flow));
  const date = snapshot.rows[0].hourly.time[0].slice(5, 10).replace("-", ".");
  const when =
    snapshot.rows[0].hourly.time[Math.floor(cfg.hour)]
      .slice(5, 13)
      .replace("-", ".")
      .replace("T", " ") +
    ":" +
    pad((cfg.hour % 1) * 60);
  const firstForecast = Date.parse(snapshot.rows[0].hourly.time[0] + "+09:00");
  const mins = Math.round(duration / 60);
  const averageSpeed = duration && s ? s.d / duration : 0;
  return (
    <>
      <Showcase />
      <div
        className={
          analysis
            ? "research"
            : "navigation" + (guidanceOpen ? " guide-open" : "")
        }
      >
        <OceanMap
          light={light}
          flowMotion={flowMotion}
          toggleFlow={() => setFlowMotion((v) => !v)}
          guidanceOpen={guidanceOpen}
          toggleGuidance={toggleGuide}
          fix={fix}
          nextWaypoint={nextWaypoint}
          centerRequest={centerRequest}
          trials={analysis ? trials : undefined}
          flow={flow}
          cfg={cfg}
          active={active}
          time={time}
          routes={displayedRoutes}
          comparison={analysis ? comparison : undefined}
          pick={analysis ? () => {} : pick}
          selecting={!!which}
        />
        <button
          className="theme"
          aria-label={light ? "다크 모드" : "라이트 모드"}
          title={light ? "다크 모드" : "라이트 모드"}
          onClick={() => theme(!light)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          >
            {light ? (
              <path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z" />
            ) : (
              <>
                <circle cx="12" cy="12" r="4.5" />
                <path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4" />
              </>
            )}
          </svg>
        </button>
        {!analysis && (
          <>
            <main>
              <div className="brand">
                <svg viewBox="0 0 40 40">
                  {Array.from({ length: 7 }, (_, i) => (
                    <path
                      key={i}
                      transform={"rotate(" + (i * 360) / 7 + " 20 20)"}
                      d="M21 1Q5 7 15 22Q10 10 27 3Z"
                      fill="currentColor"
                    />
                  ))}
                </svg>
                VORTEX
              </div>
              <details className="route-presets">
                <summary>해역과 대표 위경도 선택</summary>
                <label>
                  해역
                  <select
                    aria-label="시험 해역"
                    value={area.id}
                    onChange={(e) => {
                      const u = new URL(location.href);
                      u.searchParams.set("area", e.target.value);
                      location.assign(u.href);
                    }}
                  >
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                {(["start", "end"] as const).map((k) => (
                  <label key={k}>
                    {k === "start" ? "출발" : "도착"}
                    <select
                      aria-label={
                        k === "start" ? "대표 출발 지역" : "대표 도착 지역"
                      }
                      value={
                        places.find((p) => dist(xy(p.point), cfg[k]) < 10)
                          ?.name ?? ""
                      }
                      onChange={(e) => {
                        const p = places.find((p) => p.name === e.target.value);
                        if (p) pick(xy(p.point), k);
                      }}
                    >
                      <option value="" disabled>
                        지도에서 선택한 좌표
                      </option>
                      {places.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name} ({p.point[1].toFixed(3)}°N,{" "}
                          {p.point[0].toFixed(3)}°E)
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </details>
              {(["start", "end"] as const).map((k, i) => {
                const [lon, lat] = geo(cfg[k]),
                  text = lat.toFixed(4) + "° N, " + lon.toFixed(4) + "° E";
                return (
                  <div
                    key={k}
                    className={"coord " + (which === k ? "chosen" : "")}
                  >
                    <button
                      onClick={() => {
                        choose(which === k ? null : k);
                        warn("");
                      }}
                    >
                      {i ? "도착" : "출발"}
                    </button>
                    <input
                      key={text}
                      aria-label={i ? "도착지" : "출발지"}
                      defaultValue={text}
                      onFocus={(e) => {
                        choose(k);
                        e.target.select();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.currentTarget.value = text;
                          choose(null);
                          e.currentTarget.blur();
                        }
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        if (e.target.value === text) return;
                        const nums = e.target.value
                          .match(/-?\d+(?:\.\d+)?/g)
                          ?.map(Number);
                        if (nums?.length !== 2) {
                          warn("위도, 경도 순서로 입력하세요.");
                          e.target.value = text;
                        } else if (!pick(xy([nums[1], nums[0]]), k))
                          e.target.value = text;
                      }}
                    />
                  </div>
                );
              })}
              <small className="route-caption">
                {err ||
                  (which
                    ? (which === "start" ? "출발" : "도착") +
                      " 지점을 지도에서 선택하세요."
                    : endpointName(cfg.start, "start") +
                      " → " +
                      endpointName(cfg.end, "end"))}
              </small>
              <div className="speed-control">
                <label
                  htmlFor="ship-speed"
                  title="고속 추진 기준. 절전 선속은 설정값의 85%"
                >
                  설정 선속
                </label>
                <strong>
                  {cfg.speedKnots} <em>kn</em>
                </strong>
                <span>{(cfg.speedKnots * 1.852).toFixed(1)} km/h</span>
                <input
                  id="ship-speed"
                  type="range"
                  min={model.minKnots}
                  max={model.referenceKnots}
                  step={1}
                  value={cfg.speedKnots}
                  onChange={(e) =>
                    change({ ...cfg, speedKnots: Number(e.target.value) })
                  }
                />
                <small>5 kn</small>
                <small>35 kn</small>
              </div>
            </main>
            <nav>
              <span>NAVIGATION</span>
              {names.map((a, i) => (
                <button
                  key={a}
                  className={active === i ? "on" : ""}
                  onClick={() => select(i)}
                >
                  {a}
                </button>
              ))}
              <button
                disabled={!result}
                onClick={() => {
                  closeGuide();
                  toggle(true);
                  play(false);
                }}
              >
                <svg width="16" height="15" viewBox="0 0 16 15">
                  <path
                    d="M2 14V9M8 14V2M14 14V6"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                </svg>
                ANALYSIS
              </button>
              <small>
                {status}
                {route && !route.ok && active !== 2 ? " · 항로 미도달" : ""}
              </small>
              <label className="training-depth">
                학습량{" "}
                <select
                  aria-label="학습 에피소드 수"
                  value={cfg.trainingEpisodes ?? model.episodes}
                  onChange={(e) =>
                    change({ ...cfg, trainingEpisodes: Number(e.target.value) })
                  }
                >
                  {trainingOptions.map((n) => (
                    <option key={n} value={n}>
                      {n / 10000}만 회
                    </option>
                  ))}
                </select>
              </label>
            </nav>
            <div className="source">
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noreferrer"
              >
                Open-Meteo Marine
              </a>{" "}
              · {label} <br />
              {kst(snapshot.saved)} KST · Natural Earth
            </div>
            <div className="metrics">
              {[
                [
                  route && !route.ok ? "중단까지 소요 시간" : "예상 소요 시간",
                  s ? (
                    <>
                      {Math.floor(mins / 60)}
                      <em>h</em> {pad(mins % 60)}
                      <em>min</em>
                    </>
                  ) : (
                    "—"
                  ),
                ],
                [
                  route && !route.ok ? "중단까지 거리" : "이동 거리",
                  s ? (
                    <>
                      {(s.d / 1852).toFixed(2)}
                      <em>nm</em>
                      <span className="metric-detail">
                        {(s.d / 1000).toFixed(1)} km
                      </span>
                    </>
                  ) : (
                    "—"
                  ),
                ],
                [
                  "평균 선속",
                  s ? (
                    <>
                      {((averageSpeed * 3600) / 1852).toFixed(2)}
                      <em>kts</em>
                      <span className="metric-detail">
                        {(averageSpeed * 3.6).toFixed(1)} km/h
                      </span>
                      <span
                        className="current-detail"
                        title="항로에서의 최대 해류 속력"
                      >
                        최대 해류 {((s.v * 3600) / 1852).toFixed(2)} kts
                      </span>
                    </>
                  ) : (
                    "—"
                  ),
                ],
              ].map(([k, v]) => (
                <div key={String(k)}>
                  <small>{k}</small>
                  {v}
                </div>
              ))}
            </div>
            <div className="transport">
              <button
                className="play"
                disabled={!duration}
                aria-label={playing ? "일시 정지" : "항로 재생"}
                onClick={() => {
                  if (time >= duration) seek(0);
                  play(!playing);
                }}
              >
                <svg viewBox="0 0 24 24">
                  <path
                    fill="currentColor"
                    d={
                      playing
                        ? "M6 4H10V20H6ZM14 4H18V20H14Z"
                        : "M7 3L21 12L7 21Z"
                    }
                  />
                </svg>
              </button>
              <Control
                value={cfg.hour}
                set={(hour) => change({ ...cfg, hour })}
                date={when || date}
              />
              <Control
                dial
                value={cfg.weight}
                set={(weight) => change({ ...cfg, weight })}
              />
            </div>
          </>
        )}
        {analysis && comparison && (
          <div className="checkpoint-map-key">
            <span>이전 항로 · 점선</span>
            <b>개선 후 항로 · 파란 실선</b>
          </div>
        )}
        {guidanceOpen && !analysis && (
          <VoyageGuide
            cfg={cfg}
            flow={flow}
            route={route}
            active={active}
            departure={firstForecast + cfg.hour * 3600000}
            firstForecast={firstForecast}
            fix={fix}
            onFix={setFix}
            onNext={setNextWaypoint}
            onCenter={() => centerVessel((n) => n + 1)}
            onStart={(point) => pick(point, "start")}
            onNow={(hour) => change({ ...cfg, hour })}
            close={closeGuide}
          />
        )}
      </div>
      {result && (
        <ResearchMode
          open={analysis}
          cfg={cfg}
          snapshot={snapshot}
          layer={layer}
          result={result}
          active={active}
          select={select}
          onCompare={setComparison}
          close={() => {
            setComparison(undefined);
            toggle(false);
          }}
        />
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
root.render(<p>해류 예보 불러오는 중…</p>);
ocean((snapshot, label) =>
  root.render(<App snapshot={snapshot} label={label} />),
).catch(() =>
  root.render(
    <p>
      예보를 불러오지 못했습니다.{" "}
      <button onClick={() => location.reload()}>다시 시도</button>
    </p>,
  ),
);
