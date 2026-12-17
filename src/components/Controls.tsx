import { useRef, useEffect, useState, type PointerEvent } from "react";
import { clamp } from "../engine/interpolation";
export const pad = (n: number) => String(n).padStart(2, "0");
export function Control({
  value,
  set,
  dial = false,
  research = false,
  date = "",
}: {
  value: number;
  set: (v: number) => void;
  research?: boolean;
  dial?: boolean;
  date?: string;
}) {
  const ruler = useRef<HTMLElement>(null);
  const [width, resize] = useState(0);
  useEffect(() => {
    if (!ruler.current) return;
    const observer = new ResizeObserver((entries) =>
      resize(entries[0].contentRect.width),
    );
    observer.observe(ruler.current);
    return () => observer.disconnect();
  }, []);
  const drag = useRef([0, 0, 0]),
    max = research ? 50 : dial ? 100 : 72;
  const update = (v: number) =>
    set(clamp(Math.round(v * (dial ? 1 : 4)) / (dial ? 1 : 4), 0, max));
  const props = {
    role: "slider",
    tabIndex: 0,
    "aria-label": research
      ? "합성 예측 오차"
      : dial
        ? "해류 회피 가중치"
        : "출항 시간",
    "aria-valuemin": 0,
    "aria-valuemax": max,
    "aria-valuenow": value,
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      drag.current = [e.clientX, e.clientY, value];
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        const [x, y, v] = drag.current;
        update(
          v +
            (dial
              ? (e.clientX - x + y - e.clientY) * 0.52
              : (x - e.clientX) / 15),
        );
      }
    },
    onWheel(e: React.WheelEvent) {
      update(value - Math.sign(e.deltaY));
    },
    onKeyDown(e: React.KeyboardEvent) {
      if (e.key.startsWith("Arrow"))
        update(value + (["ArrowUp", "ArrowRight"].includes(e.key) ? 1 : -1));
      if (e.key === "Home") update(0);
      if (e.key === "End") update(max);
    },
  };
  if (dial)
    return (
      <div className="knob" {...props}>
        <svg viewBox="0 0 100 100">
          {Array.from({ length: 51 }, (_, i) => (
            <path
              key={i}
              transform={"rotate(" + (i * 5.4 - 135) + " 50 50)"}
              d={"M50 2V" + (i % 5 ? 7 : 11)}
              stroke={(i * max) / 50 <= value ? "#2f81f7" : "#75828e"}
              strokeWidth={i % 5 ? 1 : 1.5}
            />
          ))}
          <circle
            cx="50"
            cy="50"
            r="34"
            fill="var(--surface)"
            stroke="#3a4755"
          />
          <path
            transform={"rotate(" + ((value * 270) / max - 135) + " 50 50)"}
            d="M50 16V26"
            stroke="#2f81f7"
            strokeWidth="3"
          />
          <text
            x="50"
            y="56"
            fill="var(--text-primary)"
            fontSize="17"
            textAnchor="middle"
          >
            {value}%
          </text>
        </svg>
        <small>{research ? "합성 예측 오차" : "에너지 절감　 해류 회피"}</small>
      </div>
    );
  return (
    <div className="scrub" {...props}>
      <div>
        출항 <strong>{date}</strong> KST
      </div>
      <section ref={ruler}>
        {Array.from({ length: 73 }, (_, i) => (
          <i key={i} style={{ left: "calc(50% + " + (i - value) * 15 + "px)" }}>
            {i % 6 === 0 && Math.abs(i - value) * 15 + 20 <= width / 2 && (
              <small>+{pad(i)}h</small>
            )}
          </i>
        ))}
        <b />
      </section>
    </div>
  );
}
