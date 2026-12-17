import { useState } from "react";
import land from "../land.json";
import "../styles/showcase.css";
export default function Showcase() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="showcase-launch" onClick={() => setOpen(true)}>
        VORTEX 소개 ↗
      </button>
      {open && (
        <section
          className="showcase"
          role="dialog"
          aria-modal="true"
          aria-label="VORTEX 소개"
        >
          <button
            className="showcase-close"
            onClick={() => setOpen(false)}
            aria-label="소개 닫기"
          >
            닫기 ×
          </button>
          <div className="showcase-copy">
            <div className="showcase-eyebrow">
              OCEAN ROUTING RESEARCH / 2026
            </div>
            <h1>
              VORTEX
              <span>
                해류를 읽고,
                <br />
                항로를 배우다.
              </span>
            </h1>
            <p>
              해남에서 제주까지.
              <br />
              변하는 바다 위에서 더 적은 에너지로 도착하는 길을 탐색합니다.
            </p>
            <button className="showcase-enter" onClick={() => setOpen(false)}>
              항로 탐색 시작하기 ↗
            </button>
            <div className="showcase-proof">
              <div>
                <strong>200,000</strong>
                <span>가상 항해 학습 횟수</span>
              </div>
              <div>
                <strong>4,000 / 4,000</strong>
                <span>검증 시뮬레이션 도착</span>
              </div>
            </div>
            <small>
              기본 해남–제주 항로의 저장된 검증 결과입니다. 다른 항로의 결과는
              학습 후 확인하세요.
            </small>
          </div>
          <div className="showcase-map">
            <svg viewBox="0 0 600 720" aria-label="해남 제주 항로 개념도">
              <defs>
                <pattern
                  id="seaGrid"
                  width="60"
                  height="60"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M60 0H0V60"
                    fill="none"
                    stroke="#214753"
                    strokeWidth=".5"
                  />
                </pattern>
                <linearGradient id="routeGlow" x2="0" y2="1">
                  <stop stopColor="#86f3ce" />
                  <stop offset="1" stopColor="#438fff" />
                </linearGradient>
              </defs>
              <rect width="600" height="720" fill="url(#seaGrid)" />
              <g fill="#244640" stroke="#5a8175" strokeWidth=".7">
                {land.map((poly, i) => (
                  <path
                    key={i}
                    d={
                      poly
                        .map(
                          (p, j) =>
                            (j ? "L" : "M") +
                            ((p[0] - 125.85) * 500).toFixed(1) +
                            "," +
                            ((34.85 - p[1]) * 450).toFixed(1),
                        )
                        .join("") + "Z"
                    }
                  />
                ))}
              </g>
              <path
                className="showcase-route"
                d="M247 126L275 195L275 290L320 370L348 590"
                fill="none"
                stroke="url(#routeGlow)"
                strokeWidth="4"
              />
              <g fill="#b1fce1" stroke="#0d232c" strokeWidth="4">
                <circle cx="247" cy="126" r="8" />
                <circle cx="348" cy="590" r="8" />
              </g>
              <g fill="#e6fff7" fontSize="19">
                <text x="270" y="117">
                  해남 우수영항 외해
                </text>
                <text x="367" y="610">
                  제주항 외해
                </text>
              </g>
              <circle r="6" fill="white">
                <animateMotion
                  dur="8s"
                  repeatCount="indefinite"
                  path="M247 126L275 195L275 290L320 370L348 590"
                />
              </circle>
            </svg>
            <div className="showcase-caption">
              HAENAM / JEJU STRAIT
              <br />
              <span>항로 개념도 · 항해 재생 연출</span>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
