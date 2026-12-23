"use client";

import { formatDate } from "@/lib/api";

export function AttendanceRing({
  value,
  threshold = 75,
  size = 132,
  label = "Attendance",
}: {
  value: number;
  threshold?: number;
  size?: number;
  label?: string;
}) {
  const safe = Math.max(0, Math.min(100, value || 0));
  const color = safe >= threshold ? (safe >= 85 ? "#157f5b" : "#b07d18") : "#b42318";
  const background = `conic-gradient(${color} ${safe * 3.6}deg, #e7ebf0 0deg)`;
  return (
    <div className="ring-wrap" style={{ width: size }}>
      <div className="ring" style={{ background, width: size, height: size }}>
        <div className="ring-inner" style={{ width: size - 20, height: size - 20 }}>
          <strong>{safe.toFixed(safe % 1 === 0 ? 0 : 1)}%</strong>
          <span>{label}</span>
        </div>
      </div>
      <p className="ring-caption">Required: {threshold}%</p>
    </div>
  );
}

interface TrendPoint {
  date: string;
  percentage: number;
  present?: number;
  total?: number;
}

export function TrendChart({
  data,
  threshold = 75,
}: {
  data: TrendPoint[];
  threshold?: number;
}) {
  if (!data?.length) {
    return <div className="chart-empty">No attendance data for this period yet.</div>;
  }
  const width = 640;
  const height = 210;
  const padding = { top: 16, right: 16, bottom: 34, left: 38 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const stepX = data.length > 1 ? innerW / (data.length - 1) : innerW;
  const point = (value: number, index: number) => {
    const x = padding.left + index * stepX;
    const y = padding.top + innerH - (Math.max(0, Math.min(100, value)) / 100) * innerH;
    return [x, y] as const;
  };
  const points = data.map((item, index) => point(item.percentage, index));
  const line = points.map(([x, y]) => `${x},${y}`).join(" ");
  const area = [
    `${padding.left},${padding.top + innerH}`,
    ...points.map(([x, y]) => `${x},${y}`),
    `${padding.left + innerW},${padding.top + innerH}`,
  ].join(" ");
  const thresholdY = padding.top + innerH - (threshold / 100) * innerH;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Attendance trend for the last seven days">
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padding.top + innerH - (tick / 100) * innerH;
          return (
            <g key={tick}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="chart-grid" />
              <text x={padding.left - 8} y={y + 4} textAnchor="end" className="chart-axis">
                {tick}
              </text>
            </g>
          );
        })}
        <line
          x1={padding.left}
          x2={width - padding.right}
          y1={thresholdY}
          y2={thresholdY}
          className="chart-threshold"
        />
        <text x={width - padding.right} y={thresholdY - 6} textAnchor="end" className="chart-threshold-label">
          {threshold}% threshold
        </text>
        <polygon points={area} className="chart-area" />
        <polyline points={line} className="chart-line" />
        {points.map(([x, y], index) => (
          <g key={data[index].date}>
            <circle cx={x} cy={y} r={4} className="chart-dot">
              <title>
                {formatDate(data[index].date)}: {data[index].percentage}%
              </title>
            </circle>
            <text x={x} y={height - 10} textAnchor="middle" className="chart-axis">
              {new Date(`${data[index].date}T00:00:00`).toLocaleDateString("en-IN", {
                weekday: "short",
              })}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function MiniBars({
  attended,
  conducted,
  threshold = 75,
}: {
  attended: number;
  conducted: number;
  threshold?: number;
}) {
  const pct = conducted ? (attended / conducted) * 100 : 0;
  const color = pct >= threshold ? "#157f5b" : "#b42318";
  return (
    <div className="mini-bars">
      <div className="mini-track">
        <span style={{ width: `${Math.min(100, pct)}%`, background: color }} />
      </div>
      <span className="mini-caption">
        {attended}/{conducted} lectures
      </span>
    </div>
  );
}
