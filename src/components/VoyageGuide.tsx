import { useEffect, useMemo, useRef, useState } from "react";
import {
  bearing,
  exportGpx,
  routeProgress,
  type VesselFix,
} from "../engine/navigation";
import { dist, geo, xy, type Field, type P } from "../engine/interpolation";
import { safe, type Config, type Route } from "../engine/physics";
import { model, names } from "../config/experimentConfig";

const nm = (m: number) => (m / 1852).toFixed(2);
const heading = (d: number) =>
  String(Math.round(d) % 360).padStart(3, "0") + "°T";
const duration = (s: number) => {
  const m = Math.round(s / 60);
  return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m";
};
const clock = (ms: number) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(ms);

type Props = {
  cfg: Config;
  flow: Field;
  route?: Route;
  active: number;
  departure: number;
  firstForecast: number;
  fix?: VesselFix;
  onFix: (fix?: VesselFix) => void;
  onNext: (point?: P) => void;
  onCenter: () => void;
  onStart: (point: P) => boolean;
  onNow: (hour: number) => void;
  close: () => void;
};
export default function VoyageGuide({
  cfg,
  flow,
  route,
  active,
  departure,
  firstForecast,
  fix,
  onFix,
  onNext,
  onCenter,
  onStart,
  onNow,
  close,
}: Props) {
  const [tracking, setTracking] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now());
  const watch = useRef<number | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      if (watch.current !== null)
        navigator.geolocation?.clearWatch(watch.current);
    };
  }, []);
  function stop() {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setTracking(false);
    setMessage("");
    onFix(undefined);
  }
  function start() {
    if (!navigator.geolocation) {
      setMessage("이 기기는 위치 기능을 지원하지 않습니다.");
      return;
    }
    setTracking(true);
    setMessage("GPS 위치 수신 중…");
    watch.current = navigator.geolocation.watchPosition(
      (location) => {
        if (watch.current === null) return;
        const { latitude, longitude, accuracy, heading, speed } =
          location.coords;
        onFix({
          point: xy([longitude, latitude]),
          accuracy,
          heading,
          speed,
          timestamp: location.timestamp,
        });
        setMessage("");
        setNow(Date.now());
      },
      (err) => {
        if (watch.current === null) return;
        setMessage(
          err.code === 1
            ? "위치 접근이 거부되었습니다. 브라우저 권한을 확인하세요."
            : "위치 수신이 지연되고 있습니다.",
        );
        if (err.code === 1) {
          navigator.geolocation.clearWatch(watch.current);
          watch.current = null;
          setTracking(false);
          onFix(undefined);
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }
  const stale = !!fix && now - fix.timestamp > 30000;
  const accurate = !!fix && !stale && fix.accuracy <= 250;
  const inWater = !!fix && safe(fix.point, fix.point, flow);
  const position = fix?.point ?? cfg.start;
  const guidance = useMemo(
    () => route && routeProgress(route, position),
    [route, position],
  );
  const canGuide =
    !!guidance &&
    (!fix || (accurate && inWater && !message && guidance.nearest <= 926));
  const arrived =
    !!route?.ok &&
    !!fix &&
    accurate &&
    inWater &&
    dist(fix.point, cfg.end) <= model.radius;
  const next = canGuide && !arrived ? guidance.next : undefined;
  useEffect(() => {
    onNext(next);
  }, [next, onNext]);
  const nowHour = Math.round((now - firstForecast) / 900000) / 4;
  const canNow = nowHour >= 0 && nowHour <= 72;
  const [lon, lat] = fix ? geo(fix.point) : [0, 0];
  const canCenter = !!fix && lon >= 122 && lon <= 132 && lat >= 29 && lat <= 36;
  const eta = canGuide
    ? (fix ? now : departure) + guidance.seconds * 1000
    : undefined;
  return (
    <section className="voyage-guide" aria-label="운항 안내 패널">
      <header>
        <div>
          <small>VOYAGE PLAN</small>
          <h2>운항 안내</h2>
        </div>
        <button onClick={close} aria-label="운항 안내 닫기">
          ×
        </button>
      </header>
      <div className="voyage-actions">
        <button
          className={tracking ? "active" : ""}
          onClick={tracking ? stop : start}
        >
          {tracking ? "GPS 정지" : "내 위치 GPS"}
        </button>
        <button disabled={!canNow} onClick={() => onNow(nowHour)}>
          지금 출항
        </button>
        <button onClick={() => route && exportGpx(route)} disabled={!route?.ok}>
          GPX ↓
        </button>
      </div>
      <div className="voyage-status">
        {fix ? (
          <>
            <b>
              {stale ? "GPS 수신 지연" : "GPS 위치"} · ±
              {Math.round(fix.accuracy)} m
            </b>
            <small>
              {lat.toFixed(5)}° N · {lon.toFixed(5)}° E
            </small>
            <small>
              SOG{" "}
              {fix.speed !== null
                ? ((fix.speed * 3600) / 1852).toFixed(1) + " kn"
                : "—"}{" "}
              · COG {fix.heading !== null ? heading(fix.heading) : "—"}
            </small>
            <div className="voyage-actions">
              <button disabled={!canCenter} onClick={onCenter}>
                지도 중심
              </button>
              <button
                disabled={!accurate || !inWater || !!message}
                onClick={() => {
                  if (!onStart(fix.point))
                    setMessage("출발점으로 지정할 수 없습니다.");
                }}
              >
                현재 위치에서 출발
              </button>
            </div>
          </>
        ) : (
          <b>
            {tracking ? "GPS 수신 대기 · 계획 출발점 기준" : "계획 출발점 기준"}
          </b>
        )}
        {message && <small role="status">{message}</small>}
        {!canNow && <small>현재 시각은 예보 시간 범위 밖입니다.</small>}
      </div>
      {route && !route.ok ? (
        <p className="voyage-alert">
          선택한 {names[active]} 항법은 목적지에 도달하지 못했습니다. 다른
          항법이나 설정을 선택하세요.
        </p>
      ) : !guidance ? (
        <p className="voyage-alert">항로 계산 중…</p>
      ) : fix && !canGuide ? (
        <p className="voyage-alert">
          {stale
            ? "위치 정보가 오래되었습니다."
            : !accurate
              ? "GPS 정확도가 낮습니다."
              : !inWater
                ? "현재 위치가 예보 해역 밖이거나 육지에 있습니다."
                : message
                  ? "GPS 수신 상태를 확인하세요."
                  : "계획 항로에서 떨어져 있습니다."}{" "}
          {accurate && "항로와 거리 " + nm(guidance.nearest) + " nm"}
        </p>
      ) : arrived ? (
        <p className="voyage-alert">계획상 도착 반경에 진입했습니다.</p>
      ) : (
        <>
          <div className="voyage-primary">
            <div>
              <small>
                다음 경유점 · WP {String(guidance.nextIndex).padStart(2, "0")}
              </small>
              <strong>{heading(guidance.nextBearing)}</strong>
              <small>
                거리 {nm(guidance.nextDistance)} nm ·{" "}
                {(guidance.nextDistance / 1000).toFixed(1)} km
              </small>
            </div>
            <div
              className="voyage-compass"
              aria-label="진북 기준 다음 경유점 방위"
            >
              <small>N</small>
              <svg
                viewBox="0 0 64 64"
                role="img"
                aria-label={heading(guidance.nextBearing)}
              >
                <circle
                  cx="32"
                  cy="32"
                  r="30"
                  fill="none"
                  stroke="currentColor"
                  opacity=".4"
                />
                <path
                  d="M32 6L41 41L32 35L23 41Z"
                  fill="var(--accent)"
                  transform={"rotate(" + guidance.nextBearing + " 32 32)"}
                />
              </svg>
            </div>
          </div>
          <div className="voyage-data">
            <div>
              <small>남은 거리</small>
              <strong>
                {nm(guidance.remaining)} <em>nm</em>
              </strong>
              <small>{(guidance.remaining / 1000).toFixed(1)} km</small>
            </div>
            <div>
              <small>예상 남은 시간</small>
              <strong>{duration(guidance.seconds)}</strong>
              <small>계획 속도 기준</small>
            </div>
          </div>
          <div className="voyage-eta">
            <small>예상 도착 · KST</small>
            <strong>{eta !== undefined ? clock(eta) : "—"}</strong>
          </div>
          <div className="voyage-progress">
            <span style={{ width: guidance.percent + "%" }} />
          </div>
          <small>
            항로 진행 {guidance.percent.toFixed(1)}%
            {fix ? " · 편차 " + nm(guidance.nearest) + " nm" : ""}
          </small>
        </>
      )}
      {route?.ok && (
        <details className="voyage-waypoints">
          <summary>
            경유점 목록 ({route.path.length}) · {names[active]}
          </summary>
          <div>
            <table>
              <thead>
                <tr>
                  <th>WP</th>
                  <th>위도 / 경도</th>
                  <th>방위</th>
                  <th>거리 nm</th>
                </tr>
              </thead>
              <tbody>
                {route.path.map((point, i) => {
                  const [x, y] = geo(point.p);
                  return (
                    <tr key={i} className={next === point.p ? "next" : ""}>
                      <td>{String(i).padStart(2, "0")}</td>
                      <td>
                        {y.toFixed(4)} / {x.toFixed(4)}
                      </td>
                      <td>
                        {i
                          ? heading(bearing(route.path[i - 1].p, point.p))
                          : "—"}
                      </td>
                      <td>{i ? nm(point.d) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <small className="voyage-note">
        해류 예보 기반 참고 항로 · 수심, 암초, 통항규제 및 주변 선박 정보
        미포함. 실제 운항은{" "}
        <a href="https://www.khoa.go.kr/" target="_blank" rel="noreferrer">
          국립해양조사원 해도·항행정보
        </a>
        로 확인하세요.
      </small>
    </section>
  );
}
