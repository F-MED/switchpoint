import { useRef } from "react";
import { stores, type Line, switches } from "../core/model";

export function Curve({
  lines,
  percent,
  setPercent,
  lowBound,
  highBound,
}: {
  lines: Line[];
  lowBound: number;
  highBound: number;
  percent: number;
  setPercent: (v: number) => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const low = Math.min(...lines.map((l) => l.base)),
    high = Math.max(...lines.map((l) => l.base + l.fee));
  const raw = Math.max((high - low) / 4, 1),
    power = 10 ** Math.floor(Math.log10(raw));
  const step =
    ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => power * n >= raw) ?? 10) *
    power;
  const min = Math.max(0, Math.floor((low - step * 0.18) / step) * step);
  const count = Math.max(3, Math.ceil((high + step * 0.15 - min) / step));
  const y = (v: number) => 100 - (100 * (v - min)) / (count * step);
  const marks = switches(lines);
  const move = (clientX: number) => {
    if (!plot.current) return;
    const { left, width } = plot.current.getBoundingClientRect();
    setPercent(
      Math.max(0, Math.min(100, Math.round(((clientX - left) / width) * 100))),
    );
  };
  return (
    <div className="chart" style={{ paddingLeft: high >= 1000000 ? 82 : 60 }}>
      <div
        className="plot"
        ref={plot}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e.clientX);
        }}
      >
        {highBound > lowBound && (
          <div
            aria-hidden="true"
            className="band"
            style={{ left: lowBound + "%", width: highBound - lowBound + "%" }}
          />
        )}
        {Array.from({ length: count + 1 }, (_, i) => (
          <div
            className="gridline"
            key={i}
            style={{ top: (i / count) * 100 + "%" }}
          >
            <span>
              {"$" +
                Number(
                  ((min + (count - i) * step) / 100).toFixed(2),
                ).toLocaleString("en-US")}
            </span>
          </div>
        ))}
        {[0, 20, 40, 60, 80, 100].map((n) => (
          <span className="xval" key={n} style={{ left: n + "%" }}>
            {n}%
          </span>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {lines.map((l, i) => (
            <line
              key={l.id}
              x1="0"
              x2="100"
              y1={y(l.base)}
              y2={y(l.base + l.fee)}
              vectorEffect="non-scaling-stroke"
              stroke={stores[i].color}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          ))}
        </svg>
        {marks.map((m, i) => (
          <div key={i} className="switchline" style={{ left: m.p * 100 + "%" }}>
            <span className="cross" style={{ top: y(m.cost) + "%" }} />
            {marks.length === 1 && (
              <span
                className="marker"
                style={{
                  left: 0,
                  transform:
                    "translateX(" +
                    (m.p < 0.18 ? "-18%" : m.p > 0.82 ? "-88%" : "-50%") +
                    ")",
                }}
              >
                {(m.p * 100).toFixed(1)}% switch
              </span>
            )}
          </div>
        ))}
        <div className="guide" style={{ left: percent + "%" }} />
        {lines.map((l, i) => (
          <span
            key={l.id}
            className="dot"
            style={{
              left: percent + "%",
              top: y(l.base + (l.fee * percent) / 100) + "%",
              background: stores[i].color,
            }}
          />
        ))}
      </div>
    </div>
  );
}
