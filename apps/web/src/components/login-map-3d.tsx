"use client";

import { useRef } from "react";

// ===== Proyección isométrica (vista elevada, cercana a cenital 45°) =====
const OX = 400;
const OY = 250;
const KX = 0.75;
const KY = 0.66;
const KZ = 0.58;

type P = [number, number];

function iso(x: number, y: number, z = 0): P {
  return [OX + (x - y) * KX, OY + (x + y) * KY - z * KZ];
}

function pts(...ps: P[]): string {
  return ps.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
}

// Proyección local (para vehículos dibujados alrededor de su origen)
function liso(x: number, y: number, z = 0): P {
  return [(x - y) * KX, (x + y) * KY - z * KZ];
}

function lpts(...ps: Array<[number, number, number]>): string {
  return ps.map(([x, y, z]) => {
    const p = liso(x, y, z);
    return `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  }).join(" ");
}

// Caja isométrica global
function Box({
  x, y, w, d, h, top, right, front, z = 0,
}: {
  x: number; y: number; w: number; d: number; h: number;
  top: string; right: string; front: string; z?: number;
}) {
  return (
    <g>
      <polygon points={pts(iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x + w, y, z))} fill={right} />
      <polygon points={pts(iso(x, y + d, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x, y + d, z))} fill={front} />
      <polygon points={pts(iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h))} fill={top} />
    </g>
  );
}

// Caja isométrica local
function LBox({
  x, y, w, d, h, top, right, front, z = 0,
}: {
  x: number; y: number; w: number; d: number; h: number;
  top: string; right: string; front: string; z?: number;
}) {
  return (
    <g>
      <polygon points={lpts([x + w, y, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x + w, y, z])} fill={right} />
      <polygon points={lpts([x, y + d, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x, y + d, z])} fill={front} />
      <polygon points={lpts([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h])} fill={top} />
    </g>
  );
}

// ===== Datos de la ciudad =====
const ROADS = [-140, -70, 0, 70, 140];
const CELLS = [-210, -105, -35, 35, 105, 210];

const TONE_KEYS = ["blue", "cyan", "warm"] as const;
const TONES: Record<(typeof TONE_KEYS)[number], { top: string; right: string; front: string }> = {
  blue: { top: "#33496f", right: "#24385a", front: "#1a2a44" },
  cyan: { top: "#2b5c73", right: "#1f4859", front: "#173643" },
  warm: { top: "#4a435f", right: "#353149", front: "#252238" },
};

const BUILDINGS: Array<{ x: number; y: number; w: number; d: number; h: number; tone: (typeof TONE_KEYS)[number] }> = [];
for (let i = 0; i < 6; i++) {
  for (let j = 0; j < 6; j++) {
    if ((i === 2 || i === 3) && (j === 2 || j === 3)) continue; // intersección central libre
    if ((i * 7 + j * 13) % 9 === 0) continue; // algunas celdas vacías
    const cx = CELLS[i];
    const cy = CELLS[j];
    const w = 22 + ((i * 5 + j * 3) % 12);
    const d = 22 + ((i * 3 + j * 7) % 12);
    const h = 16 + ((i * 11 + j * 5) % 20);
    BUILDINGS.push({ x: cx - w / 2, y: cy - d / 2, w, d, h, tone: TONE_KEYS[(i + j) % 3] });
  }
}

const PACKAGES: Array<[number, number]> = [
  [-180, -160], [-100, -160], [-40, 160], [60, -160], [140, 160], [180, -40],
  [-180, 40], [100, -40], [-60, 40], [40, 100], [-140, 100], [160, 100],
];

const PINS: Array<[number, number]> = [
  [-70, -40], [70, -40], [110, 110], [-110, 110], [0, 150],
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
  { points: [[0, -280], [0, -70], [-140, -70], [-140, 280]] },
  { points: [[-280, 70], [-70, 70], [-70, 0], [280, 0]], cyan: true },
  { points: [[70, 280], [70, 70], [280, 70]], dash: true },
  { points: [[-70, -280], [-70, -140], [0, -140]], cyan: true, dash: true },
];

function roadD(from: number, to: number, y: number): string {
  const a = iso(from, y, 0);
  const b = iso(to, y, 0);
  return `M${a[0].toFixed(1)} ${a[1].toFixed(1)} L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
}

const MOVING_TRUCKS = [
  { y: 0, from: -260, to: 260, dur: 10, begin: "0s" },
  { y: -70, from: -260, to: 260, dur: 13, begin: "-3s" },
  { y: 70, from: -260, to: 260, dur: 11, begin: "-6s" },
];

// ===== Camión de reparto (dibujado alrededor de su origen) =====
function Truck() {
  return (
    <g>
      {/* sombra de contacto */}
      <polygon points={lpts([-3, 4, 0], [55, 4, 0], [59, 24, 0], [1, 24, 0])} fill="rgba(0,0,0,0.30)" filter="url(#blur-sm)" />
      {/* ruedas (detrás) */}
      <ellipse cx={liso(9, 18, 4)[0]} cy={liso(9, 18, 4)[1]} rx="6.5" ry="4.6" fill="#0a1220" />
      <ellipse cx={liso(27, 18, 4)[0]} cy={liso(27, 18, 4)[1]} rx="6.5" ry="4.6" fill="#0a1220" />
      <ellipse cx={liso(45, 18, 4)[0]} cy={liso(45, 18, 4)[1]} rx="6.5" ry="4.6" fill="#0a1220" />
      {/* caja de carga */}
      <LBox x={4} y={0} w={36} d={18} h={26} z={8} top="url(#truck-top)" right="url(#truck-side)" front="url(#truck-front)" />
      {/* franja naranja */}
      <polygon points={lpts([4, 18, 20], [40, 18, 20], [40, 18, 17], [4, 18, 17])} fill="#F7931E" />
      {/* logo */}
      <polygon points={lpts([15, 18, 31], [30, 18, 31], [30, 18, 25], [15, 18, 25])} fill="#0e1a2e" opacity="0.7" />
      {/* cabina */}
      <LBox x={40} y={2} w={12} d={16} h={20} z={4} top="url(#cab-top)" right="url(#cab-side)" front="url(#cab-front)" />
      {/* parabrisas */}
      <polygon points={lpts([43, 18, 21], [51, 18, 21], [51, 18, 12], [43, 18, 12])} fill="url(#glass)" />
      {/* llantas delanteras */}
      <ellipse cx={liso(9, 18, 4)[0]} cy={liso(9, 18, 4)[1]} rx="4" ry="2.8" fill="#2e425e" />
      <ellipse cx={liso(27, 18, 4)[0]} cy={liso(27, 18, 4)[1]} rx="4" ry="2.8" fill="#2e425e" />
      <ellipse cx={liso(45, 18, 4)[0]} cy={liso(45, 18, 4)[1]} rx="4" ry="2.8" fill="#2e425e" />
    </g>
  );
}

// ===== Marcador de ubicación =====
function Pin({ x, y, color = "#F7931E" }: { x: number; y: number; color?: string }) {
  const [px, py] = iso(x, y, 0);
  return (
    <g transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)})`}>
      <ellipse cx="0" cy="0" rx="10" ry="4.6" fill="rgba(0,0,0,0.4)" filter="url(#blur-sm)" />
      <path d="M0 0 C-3 -9 -14 -15 -14 -28 C-14 -37 -8 -43 0 -43 C8 -43 14 -37 14 -28 C14 -15 3 -9 0 0 Z" fill={color} />
      <path d="M0 -6 C-1.5 -11 -8 -15 -8 -24 C-8 -30 -4 -35 0 -35 C4 -35 8 -30 8 -24 C8 -15 1.5 -11 0 -6 Z" fill="#ffffff" opacity="0.25" />
      <circle cx="0" cy="-28" r="5" fill="#ffffff" />
    </g>
  );
}

export default function LoginMap3D({ transition = false }: { transition?: boolean }) {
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

  return (
    <div
      className="map3d"
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      role="img"
      aria-label={transition ? "Rutas y camiones de reparto en movimiento" : "Ciudad logística isométrica 3D con rutas y camiones de reparto"}
    >
      <svg className="map3d-svg" viewBox="0 0 800 480" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="map-bg" cx="50%" cy="42%" r="78%">
            <stop offset="0" stopColor="#16294a" />
            <stop offset="0.55" stopColor="#0b1628" />
            <stop offset="1" stopColor="#040810" />
          </radialGradient>
          <linearGradient id="map-ground" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1d304f" />
            <stop offset="0.5" stopColor="#122038" />
            <stop offset="1" stopColor="#0b1628" />
          </linearGradient>
          <radialGradient id="map-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#F7931E" stopOpacity="0.2" />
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
          <linearGradient id="truck-top" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e7eefb" />
          </linearGradient>
          <linearGradient id="truck-side" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dbe6f5" />
            <stop offset="1" stopColor="#c3d2e8" />
          </linearGradient>
          <linearGradient id="truck-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#bccde4" />
            <stop offset="1" stopColor="#a7b8d0" />
          </linearGradient>
          <linearGradient id="cab-top" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f0f6ff" />
            <stop offset="1" stopColor="#d3e0f2" />
          </linearGradient>
          <linearGradient id="cab-side" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c9d7ea" />
            <stop offset="1" stopColor="#b0c2db" />
          </linearGradient>
          <linearGradient id="cab-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#aebfd8" />
            <stop offset="1" stopColor="#98abc7" />
          </linearGradient>
          <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#35506f" />
            <stop offset="1" stopColor="#122034" />
          </linearGradient>
          <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="blur-sm" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2" />
          </filter>
        </defs>

        <rect width="800" height="480" fill="url(#map-bg)" />
        <ellipse cx="400" cy="250" rx="380" ry="220" fill="url(#map-halo)" />

        <polygon
          points={pts(iso(-280, -280), iso(280, -280), iso(280, 280), iso(-280, 280))}
          fill="url(#map-ground)"
          stroke="rgba(130,180,255,0.3)"
          strokeWidth="1.5"
        />

        <g stroke="rgba(130,180,255,0.09)" strokeWidth="0.6">
          {[-280, -210, -140, -70, 0, 70, 140, 210, 280].map((g) => (
            <line key={`gx-${g}`} x1={iso(g, -280)[0]} y1={iso(g, -280)[1]} x2={iso(g, 280)[0]} y2={iso(g, 280)[1]} />
          ))}
          {[-280, -210, -140, -70, 0, 70, 140, 210, 280].map((g) => (
            <line key={`gy-${g}`} x1={iso(-280, g)[0]} y1={iso(-280, g)[1]} x2={iso(280, g)[0]} y2={iso(280, g)[1]} />
          ))}
        </g>

        <g>
          {ROADS.map((rx) => (
            <polygon key={`v-${rx}`} points={pts(iso(rx - 9, -280), iso(rx + 9, -280), iso(rx + 9, 280), iso(rx - 9, 280))} fill="#142641" />
          ))}
          {ROADS.map((ry) => (
            <polygon key={`h-${ry}`} points={pts(iso(-280, ry - 9), iso(280, ry - 9), iso(280, ry + 9), iso(-280, ry + 9))} fill="#142641" />
          ))}
          {ROADS.map((rx) => (
            <polyline key={`vl-${rx}`} points={pts(iso(rx, -280), iso(rx, 280))} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="9 11" />
          ))}
          {ROADS.map((ry) => (
            <polyline key={`hl-${ry}`} points={pts(iso(-280, ry), iso(280, ry))} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="9 11" />
          ))}
        </g>

        <g fill="none" strokeLinecap="round" strokeLinejoin="round" filter="url(#glow)">
          {ROUTES.map((r, i) => (
            <path
              key={`route-${i}`}
              className={r.dash ? "lc-route-dash" : "lc-route-solid"}
              d={routePath(r.points)}
              stroke={r.cyan ? "url(#route-cyan)" : "url(#route-orange)"}
              strokeWidth="3.6"
              strokeDasharray={r.dash ? "9 11" : undefined}
              opacity="0.95"
            />
          ))}
        </g>

        {PACKAGES.map(([px, py], i) => (
          <g key={`pkg-${i}`}>
            <polygon points={pts(iso(px, py), iso(px + 9, py), iso(px + 11, py + 3), iso(px + 2, py + 3))} fill="rgba(0,0,0,0.25)" />
            <Box x={px} y={py} w={9} d={9} h={9}
              top={i % 3 === 0 ? "#e8b874" : "#d9a56b"}
              right={i % 3 === 0 ? "#c99552" : "#b9824b"}
              front="#9c6b3a"
            />
          </g>
        ))}

        {BUILDINGS.map((b, i) => {
          const pal = TONES[b.tone];
          const rows = Math.max(0, Math.floor((b.h - 6) / 13));
          const cols = Math.max(0, Math.floor((b.w - 6) / 9));
          return (
            <g key={`bld-${i}`}>
              <polygon points={pts(iso(b.x, b.y, 0), iso(b.x + b.w, b.y, 0), iso(b.x + b.w + 7, b.y + 7, 0), iso(b.x + 7, b.y + 7, 0))} fill="rgba(0,0,0,0.22)" filter="url(#blur-sm)" />
              <Box x={b.x} y={b.y} w={b.w} d={b.d} h={b.h} top={pal.top} right={pal.right} front={pal.front} />
              <polyline
                points={pts(iso(b.x, b.y, b.h), iso(b.x + b.w, b.y, b.h), iso(b.x + b.w, b.y + b.d, b.h), iso(b.x, b.y + b.d, b.h))}
                fill="none"
                stroke="rgba(180,215,255,0.25)"
                strokeWidth="0.8"
              />
              {Array.from({ length: rows }).map((_, r) =>
                Array.from({ length: cols }).map((_, c) => {
                  const lit = (i * 7 + r * 3 + c * 5) % 4 === 0;
                  const wx = b.x + 4 + c * 9;
                  const wz = 5 + r * 13;
                  return (
                    <polygon
                      key={`win-${i}-${r}-${c}`}
                      points={pts(iso(wx, b.y + b.d, wz + 5), iso(wx + 4, b.y + b.d, wz + 5), iso(wx + 4, b.y + b.d, wz), iso(wx, b.y + b.d, wz))}
                      fill={lit ? "#ffc46b" : "#16243c"}
                      opacity={lit ? 0.85 : 0.5}
                    />
                  );
                })
              )}
            </g>
          );
        })}

        {transition ? (
          MOVING_TRUCKS.map((t, i) => (
            <g key={`mt-${i}`}>
              <Truck />
              <animateMotion dur={`${t.dur}s`} begin={t.begin} repeatCount="indefinite" path={roadD(t.from, t.to, t.y)} />
            </g>
          ))
        ) : (
          <>
            <g transform={`translate(${iso(76, 0)[0]}, ${iso(76, 0)[1]})`}><Truck /></g>
            <g transform={`translate(${iso(-80, -70)[0]}, ${iso(-80, -70)[1]})`}><Truck /></g>
            <g transform={`translate(${iso(60, 70)[0]}, ${iso(60, 70)[1]})`}><Truck /></g>
          </>
        )}

        {!transition && PINS.map(([px, py], i) => (
          <Pin key={`pin-${i}`} x={px} y={py} />
        ))}
      </svg>
      <div className="map3d-sheen" aria-hidden="true" />
    </div>
  );
}
