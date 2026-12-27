"use client";

import { useEffect, useRef, useState } from "react";
import { Package } from "lucide-react";
import { CHART_SLOTS, formatCompact, formatNumber, type Metrics } from "../dashboard-utils";

function niceMax(value: number): number {
  if (!value || value <= 0) return 1;
  /* Para conteos pequeños, un máximo múltiplo de 4 deja las cuatro divisiones
     del eje en números enteros (p. ej. total 1 → eje 0, 1, 2, 3, 4). */
  if (value < 100) return Math.max(4, Math.ceil((value * 1.05) / 4) * 4);
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const multipliers = [1, 1.2, 1.5, 2, 2.4, 2.5, 3, 4, 5, 6, 8, 10, 12];
  const target = value * 1.05;
  for (const multiplier of multipliers) {
    const candidate = multiplier * magnitude;
    if (candidate >= target) return candidate;
  }
  return 10 * magnitude;
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] || points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return path;
}

export default function VolumeChart({ metrics }: { metrics: Metrics }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [hostWidth, setHostWidth] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setHostWidth(host.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0) setHostWidth(width);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  if (metrics.total === 0) {
    return (
      <div ref={hostRef} className="d-chart-empty" role="img" aria-label="Sin pedidos en el periodo seleccionado">
        <Package aria-hidden="true" size={22} />
        <p>Sin pedidos en el periodo seleccionado.</p>
        <span>Cambia el periodo o el rango de fechas para ver la distribución.</span>
      </div>
    );
  }

  const compact = hostWidth > 0 && hostWidth < 520;
  const values = metrics.hourly;
  const width = compact ? 400 : 720;
  const height = compact ? 204 : 230;
  const padLeft = compact ? 34 : 56;
  const padRight = compact ? 8 : 18;
  const padTop = compact ? 18 : 26;
  const padBottom = compact ? 36 : 42;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const baselineY = padTop + plotHeight;
  const maxValue = Math.max(...values, 1);
  const yMax = niceMax(maxValue);

  const points = values.map((value, index) => ({
    value,
    label: CHART_SLOTS[index],
    x: padLeft + (plotWidth * index) / (values.length - 1),
    y: padTop + plotHeight - (value / yMax) * plotHeight,
  }));

  const linePath = smoothPath(points);
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`;

  const grid = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const y = padTop + plotHeight - fraction * plotHeight;
    const value = yMax * fraction;
    return (
      <g key={`grid-${fraction}`}>
        <line
          x1={padLeft}
          y1={y.toFixed(2)}
          x2={width - padRight}
          y2={y.toFixed(2)}
          stroke="#e2e8f0"
          strokeWidth="1"
          strokeDasharray={fraction === 0 ? undefined : "4 5"}
        />
        <text x={padLeft - (compact ? 5 : 9)} y={(y + 3.5).toFixed(2)} textAnchor="end" fontSize={compact ? 9 : 10} fill="#94a3b8">
          {formatCompact(value)}
        </text>
      </g>
    );
  });

  const markers = points.map((point) => (
    <g key={point.label} className="d-chart-point-group">
      <circle cx={point.x.toFixed(2)} cy={point.y.toFixed(2)} r="13" fill="transparent" />
      <circle
        className="d-chart-point"
        cx={point.x.toFixed(2)}
        cy={point.y.toFixed(2)}
        r="4"
        fill="#ffffff"
        stroke="#FF6B00"
        strokeWidth="2.5"
      >
        <title>{`${point.label} · ${formatNumber(point.value)} pedido${point.value === 1 ? "" : "s"}`}</title>
      </circle>
      {point.value > 0 && (
        <text
          x={point.x.toFixed(2)}
          y={Math.max(compact ? 10 : 14, point.y - (compact ? 7 : 10)).toFixed(2)}
          textAnchor="middle"
          fontSize={compact ? 9.5 : 10}
          fontWeight="700"
          fill="#334155"
        >
          {formatCompact(point.value)}
        </text>
      )}
      <text x={point.x.toFixed(2)} y={height - 12} textAnchor="middle" fontSize={compact ? 9.5 : 10.5} fontWeight="600" fill="#64748b">
        {point.label}
      </text>
    </g>
  ));

  return (
    <div ref={hostRef} className="d-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={`Pedidos por franja horaria. Total del periodo: ${formatNumber(metrics.total)} pedidos.`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id="d-volume-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF6B00" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FF6B00" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {grid}
        <path d={areaPath} fill="url(#d-volume-gradient)" />
        <path d={linePath} fill="none" stroke="#FF6B00" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {markers}
      </svg>
    </div>
  );
}
