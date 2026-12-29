"use client";

import { useRef } from "react";

// ===== Proyección isométrica =====
const OX = 400;
const OY = 250;
const KX = 0.866;
const KY = 0.5;

type P = [number, number];

function iso(x: number, y: number, z = 0): P {
  return [OX + (x - y) * KX, OY + (x + y) * KY - z];
}

function pts(...ps: P[]): string {
  return ps.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
}

function Box({
  x, y, w, d, h, top, right, front, z = 0,
}: {
  x: number; y: number; w: number; d: number; h: number;
  top: string; right: string; front: string; z?: number;
}) {
  const A = iso(x, y, z + h);
  const B = iso(x + w, y, z + h);
  const C = iso(x + w, y + d, z + h);
  const D = iso(x, y + d, z + h);
  return (
    <g>
      <polygon points={pts(B, C, iso(x + w, y + d, z), iso(x + w, y, z))} fill={right} />
      <polygon points={pts(D, C, iso(x + w, y + d, z), iso(x, y + d, z))} fill={front} />
      <polygon points={pts(A, B, C, D)} fill={top} />
    </g>
  );
}

const TONES = {
  blue: { top: "#2a4168", right: "#1d3050", front: "#16243c" },
  cyan: { top: "#234e63", right: "#1a3c50", front: "#13303f" },
  warm: { top: "#3b3752", right: "#2a2a44", front: "#1d1f36" },
} as const;

const BUILDINGS: Array<{ x: number; y: number; w: number; d: number; h: number; tone: keyof typeof TONES }> = [
  // cuadrante superior-izquierdo
  { x: -180, y: -180, w: 40, d: 40, h: 62, tone: "blue" },
  { x: -120, y: -190, w: 34, d: 34, h: 46, tone: "cyan" },
  { x: -64, y: -185, w: 38, d: 40, h: 88, tone: "warm" },
  { x: -190, y: -110, w: 36, d: 38, h: 40, tone: "blue" },
  { x: -140, y: -120, w: 30, d: 30, h: 70, tone: "cyan" },
  { x: -70, y: -120, w: 34, d: 34, h: 52, tone: "blue" },
  // cuadrante superior-derecho
  { x: 70, y: -185, w: 40, d: 36, h: 58, tone: "cyan" },
  { x: 130, y: -190, w: 36, d: 36, h: 96, tone: "warm" },
  { x: 180, y: -160, w: 28, d: 34, h: 44, tone: "blue" },
  { x: 60, y: -120, w: 34, d: 34, h: 48, tone: "blue" },
  { x: 120, y: -120, w: 40, d: 32, h: 70, tone: "cyan" },
  // cuadrante inferior-izquierdo
  { x: -180, y: 70, w: 40, d: 36, h: 54, tone: "blue" },
  { x: -120, y: 80, w: 34, d: 34, h: 80, tone: "cyan" },
  { x: -60, y: 70, w: 36, d: 38, h: 44, tone: "warm" },
  { x: -190, y: 140, w: 34, d: 34, h: 62, tone: "blue" },
  { x: -130, y: 150, w: 40, d: 32, h: 90, tone: "cyan" },
  // cuadrante inferior-derecho
  { x: 70, y: 70, w: 40, d: 36, h: 50, tone: "blue" },
  { x: 130, y: 80, w: 34, d: 34, h: 76, tone: "warm" },
  { x: 60, y: 140, w: 36, d: 36, h: 66, tone: "cyan" },
  { x: 130, y: 150, w: 40, d: 34, h: 48, tone: "blue" },
  { x: 180, y: 120, w: 26, d: 34, h: 84, tone: "cyan" },
];

const PACKAGES: Array<[number, number]> = [
  [-30, 60], [20, 40], [40, -40], [-40, -50], [90, 20], [-90, 30],
  [20, 90], [-60, 100], [110, 60], [-20, -100], [100, -50], [-100, -30],
  [150, 40], [-150, 40], [40, 170], [-40, 170],
];

const PINS: Array<[number, number]> = [
  [-110, -60], [90, -100], [120, 90], [-90, 110], [40, 30],
];

function routePath(points: Array<[number, number]>): string {
  return points
    .map(([x, y], i) => {
      const p = iso(x, y, 1.5);
      return `${i === 0 ? "M" : "L"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    })
    .join(" ");
}

const ROUTES: Array<{ points: Array<[number, number]>; cyan?: boolean; dash?: boolean }> = [
  { points: [[-195, 0], [-60, 0], [0, 0], [0, -70], [0, -195]] },
  { points: [[0, 195], [0, 70], [0, 0], [70, 0], [195, 0]], cyan: true },
  { points: [[-40, 0], [-40, -130], [-100, -160]], cyan: true, dash: true },
  { points: [[40, 0], [40, 130], [120, 160]], dash: true },
];

// ===== Moto de reparto + conductor (centro) =====
function MotoRider() {
  return (
    <g transform="translate(400, 322)">
      {/* sombra */}
      <ellipse cx="0" cy="8" rx="92" ry="17" fill="rgba(0,0,0,0.55)" />

      {/* rueda trasera */}
      <circle cx="-42" cy="-26" r="21" fill="#0a1220" />
      <circle cx="-42" cy="-26" r="21" fill="none" stroke="#2a3d56" strokeWidth="3.5" />
      <circle cx="-42" cy="-26" r="11" fill="#33475f" />
      <circle cx="-42" cy="-26" r="4" fill="#0a1220" />

      {/* rueda delantera */}
      <circle cx="46" cy="-26" r="21" fill="#0a1220" />
      <circle cx="46" cy="-26" r="21" fill="none" stroke="#2a3d56" strokeWidth="3.5" />
      <circle cx="46" cy="-26" r="11" fill="#33475f" />
      <circle cx="46" cy="-26" r="4" fill="#0a1220" />

      {/* escape */}
      <path d="M-12 -24 L-46 -22" stroke="#64748b" strokeWidth="5.5" strokeLinecap="round" />
      {/* motor */}
      <rect x="-18" y="-32" width="34" height="18" rx="4" fill="#1b2a44" />
      {/* carrocería */}
      <path d="M-62 -32 C-64 -46 -54 -58 -40 -62 L-14 -64 C-6 -64 0 -60 2 -52 L6 -40 L22 -36 L26 -28 L8 -24 L-16 -26 L-36 -24 Z" fill="#F7931E" />
      <path d="M-40 -62 L-14 -64 C-6 -64 0 -60 2 -52 L6 -40 L12 -38 L-6 -42 L-26 -50 Z" fill="#FFC46B" opacity="0.55" />
      {/* asiento */}
      <rect x="-48" y="-68" width="32" height="9" rx="4.5" fill="#101c30" />
      {/* depósito */}
      <path d="M-8 -64 L18 -60 L26 -46 L4 -42 Z" fill="#FFB454" />
      {/* horquilla */}
      <line x1="46" y1="-26" x2="30" y2="-68" stroke="#2a3b54" strokeWidth="5.5" strokeLinecap="round" />
      {/* manillar */}
      <line x1="18" y1="-74" x2="42" y2="-72" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
      {/* faro */}
      <circle cx="38" cy="-58" r="12" fill="#FFE9A8" opacity="0.3" filter="url(#soft-glow)" />
      <circle cx="38" cy="-58" r="6.5" fill="#FFE9A8" />

      {/* pierna */}
      <path d="M-30 -60 L-10 -42 L12 -28" stroke="#1e2c44" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <ellipse cx="14" cy="-24" rx="9" ry="5" fill="#0a1220" />
      {/* torso */}
      <path d="M-40 -66 C-40 -84 -32 -98 -18 -100 L-4 -98 C6 -94 8 -80 2 -66 Z" fill="#1e2c44" />
      {/* chaleco naranja */}
      <path d="M-34 -70 C-34 -86 -26 -96 -14 -97 L-2 -94 C4 -88 4 -78 0 -70 Z" fill="#F7931E" />
      {/* brazo */}
      <path d="M-8 -90 L16 -76 L32 -72" stroke="#1e2c44" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="34" cy="-72" r="5" fill="#0a1220" />
      {/* casco */}
      <circle cx="-8" cy="-114" r="15" fill="#f1f5f9" />
      <path d="M-3 -124 C8 -124 14 -118 14 -110 C14 -104 9 -100 4 -102 L-4 -108 Z" fill="#0f1b2e" />
      {/* mochila de reparto */}
      <rect x="-60" y="-100" width="26" height="34" rx="6" fill="#F7931E" />
      <rect x="-56" y="-94" width="18" height="8" rx="3" fill="#ffffff" opacity="0.85" />
      <rect x="-56" y="-78" width="12" height="3" rx="1.5" fill="#131B2D" opacity="0.5" />
    </g>
  );
}

// ===== Camión blanco de reparto =====
function Truck({ x, y }: { x: number; y: number }) {
  const body = { top: "#f6faff", right: "#dbe6f5", front: "#c3d2e8" };
  const cab = { top: "#eaf2ff", right: "#cfdcef", front: "#b6c6de" };
  return (
    <g>
      {/* sombra */}
      <polygon
        points={pts(iso(x - 2, y + 6, 0), iso(x + 52, y + 6, 0), iso(x + 56, y + 22, 0), iso(x + 2, y + 22, 0))}
        fill="rgba(0,0,0,0.35)"
      />
      {/* caja de carga */}
      <Box x={x + 4} y={y} w={34} d={18} h={26} z={8} {...body} />
      {/* cabina */}
      <Box x={x + 38} y={y + 3} w={12} d={15} h={19} z={4} {...cab} />
      {/* parabrisas */}
      <polygon points={pts(iso(x + 42, y + 18, 20), iso(x + 49, y + 18, 20), iso(x + 49, y + 18, 12), iso(x + 42, y + 18, 12))} fill="#0e1a2e" />
      {/* ruedas */}
      <ellipse cx={iso(x + 9, y + 18, 5)[0]} cy={iso(x + 9, y + 18, 5)[1]} rx="6" ry="4" fill="#0a1220" />
      <ellipse cx={iso(x + 26, y + 18, 5)[0]} cy={iso(x + 26, y + 18, 5)[1]} rx="6" ry="4" fill="#0a1220" />
      <ellipse cx={iso(x + 45, y + 18, 5)[0]} cy={iso(x + 45, y + 18, 5)[1]} rx="6" ry="4" fill="#0a1220" />
    </g>
  );
}

// ===== Marcador de ubicación =====
function Pin({ x, y, color = "#F7931E" }: { x: number; y: number; color?: string }) {
  const [px, py] = iso(x, y, 0);
  return (
    <g transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)})`}>
      <ellipse cx="0" cy="0" rx="10" ry="5" fill="rgba(0,0,0,0.45)" />
      <path d="M0 0 C-3 -8 -13 -14 -13 -26 C-13 -34 -7 -40 0 -40 C7 -40 13 -34 13 -26 C13 -14 3 -8 0 0 Z" fill={color} />
      <circle cx="0" cy="-26" r="5" fill="#ffffff" />
    </g>
  );
}

const GRID = [-200, -150, -100, -50, 0, 50, 100, 150, 200];

export default function LoginMap3D() {
  const ref = useRef<HTMLDivElement>(null);

  function onMove(event: React.MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", ((event.clientX - rect.left) / rect.width - 0.5).toFixed(3));
    el.style.setProperty("--my", ((event.clientY - rect.top) / rect.height - 0.5).toFixed(3));
  }
  function onLeave() {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--mx", "0");
    el.style.setProperty("--my", "0");
  }

  const sortedBuildings = [...BUILDINGS].sort((a, b) => a.x + a.y - (b.x + b.y));

  return (
    <div
      className="map3d"
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      role="img"
      aria-label="Ciudad logística isométrica 3D con rutas, camiones y moto de reparto"
    >
      <svg className="map3d-svg" viewBox="0 0 800 480" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="map-bg" cx="50%" cy="42%" r="75%">
            <stop offset="0" stopColor="#12213c" />
            <stop offset="0.55" stopColor="#0a1426" />
            <stop offset="1" stopColor="#050a14" />
          </radialGradient>
          <linearGradient id="map-ground" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1a2c48" />
            <stop offset="0.5" stopColor="#101d33" />
            <stop offset="1" stopColor="#0a1526" />
          </linearGradient>
          <radialGradient id="map-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#F7931E" stopOpacity="0.18" />
            <stop offset="1" stopColor="#F7931E" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="route-orange" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F7931E" />
            <stop offset="1" stopColor="#FFC46B" />
          </linearGradient>
          <linearGradient id="route-cyan" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#29B9D7" />
            <stop offset="1" stopColor="#7FE3F5" />
          </linearGradient>
          <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="soft-glow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        {/* fondo */}
        <rect width="800" height="480" fill="url(#map-bg)" />
        <ellipse cx="400" cy="260" rx="360" ry="210" fill="url(#map-halo)" />

        {/* suelo (plataforma isométrica) */}
        <polygon
          points={pts(iso(-210, -210), iso(210, -210), iso(210, 210), iso(-210, 210))}
          fill="url(#map-ground)"
          stroke="rgba(120,170,255,0.28)"
          strokeWidth="1.5"
        />

        {/* cuadrícula isométrica */}
        <g stroke="rgba(120,170,255,0.10)" strokeWidth="0.7">
          {GRID.map((g) => (
            <line key={`gx-${g}`} x1={iso(g, -200)[0]} y1={iso(g, -200)[1]} x2={iso(g, 200)[0]} y2={iso(g, 200)[1]} />
          ))}
          {GRID.map((g) => (
            <line key={`gy-${g}`} x1={iso(-200, g)[0]} y1={iso(-200, g)[1]} x2={iso(200, g)[0]} y2={iso(200, g)[1]} />
          ))}
        </g>

        {/* avenidas principales (cruz) */}
        <g>
          <polygon points={pts(iso(-13, -210), iso(13, -210), iso(13, 210), iso(-13, 210))} fill="#0f1d35" />
          <polygon points={pts(iso(-210, -13), iso(210, -13), iso(210, 13), iso(-210, 13))} fill="#0f1d35" />
          <polyline points={pts(iso(0, -210), iso(0, 210))} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="10 12" />
          <polyline points={pts(iso(-210, 0), iso(210, 0))} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="10 12" />
        </g>

        {/* rutas luminosas */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round" filter="url(#glow)">
          {ROUTES.map((r, i) => (
            <path
              key={`route-${i}`}
              className={r.dash ? "lc-route-dash" : "lc-route-solid"}
              d={routePath(r.points)}
              stroke={r.cyan ? "url(#route-cyan)" : "url(#route-orange)"}
              strokeWidth="3.4"
              strokeDasharray={r.dash ? "9 11" : undefined}
              opacity="0.95"
            />
          ))}
        </g>

        {/* paquetes / cajas */}
        {PACKAGES.map(([px, py], i) => (
          <Box key={`pkg-${i}`} x={px} y={py} w={9} d={9} h={9}
            top={i % 3 === 0 ? "#f0c07a" : "#d9a56b"}
            right={i % 3 === 0 ? "#c99552" : "#b9824b"}
            front="#9c6b3a"
          />
        ))}

        {/* edificios (de atrás hacia adelante) */}
        {sortedBuildings.map((b, i) => {
          const pal = TONES[b.tone];
          const rows = Math.max(0, Math.floor((b.h - 10) / 16));
          const cols = Math.max(0, Math.floor((b.w - 8) / 11));
          return (
            <g key={`bld-${i}`}>
              <Box x={b.x} y={b.y} w={b.w} d={b.d} h={b.h} top={pal.top} right={pal.right} front={pal.front} />
              {/* arista superior iluminada */}
              <polyline
                points={pts(iso(b.x, b.y, b.h), iso(b.x + b.w, b.y, b.h), iso(b.x + b.w, b.y + b.d, b.h), iso(b.x, b.y + b.d, b.h))}
                fill="none"
                stroke="rgba(180,215,255,0.22)"
                strokeWidth="0.9"
              />
              {/* ventanas iluminadas */}
              {Array.from({ length: rows }).map((_, r) =>
                Array.from({ length: cols }).map((_, c) => {
                  const lit = (i * 7 + r * 3 + c * 5) % 4 === 0;
                  const wx = b.x + 5 + c * 11;
                  const wz = 8 + r * 16;
                  return (
                    <polygon
                      key={`win-${i}-${r}-${c}`}
                      points={pts(
                        iso(wx, b.y + b.d, wz + 7),
                        iso(wx + 5, b.y + b.d, wz + 7),
                        iso(wx + 5, b.y + b.d, wz),
                        iso(wx, b.y + b.d, wz)
                      )}
                      fill={lit ? "#ffc46b" : "#16243c"}
                      opacity={lit ? 0.85 : 0.55}
                    />
                  );
                })
              )}
            </g>
          );
        })}

        {/* camiones de reparto */}
        <Truck x={64} y={-6} />
        <Truck x={-8} y={-98} />
        <Truck x={112} y={6} />

        {/* marcadores de ubicación */}
        {PINS.map(([px, py], i) => (
          <Pin key={`pin-${i}`} x={px} y={py} />
        ))}

        {/* moto + conductor (elemento central) */}
        <MotoRider />
      </svg>
      <div className="map3d-sheen" aria-hidden="true" />
    </div>
  );
}
