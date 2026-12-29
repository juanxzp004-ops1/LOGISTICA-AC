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

// Caja isométrica (cara superior + cara derecha + cara frontal)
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
    if ((i === 2 || i === 3) && (j === 2 || j === 3)) continue; // centro libre (moto)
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

// ===== Camión de reparto =====
function Truck({ x, y }: { x: number; y: number }) {
  return (
    <g>
      {/* sombra de contacto */}
      <polygon
        points={pts(iso(x - 3, y + 4, 0), iso(x + 55, y + 4, 0), iso(x + 59, y + 24, 0), iso(x + 1, y + 24, 0))}
        fill="rgba(0,0,0,0.30)"
        filter="url(#blur-sm)"
      />
      {/* ruedas (detrás de la carrocería) */}
      <ellipse cx={iso(x + 9, y + 18, 4)[0]} cy={iso(x + 9, y + 18, 4)[1]} rx="6.5" ry="4.6" fill="#0a1220" />
      <ellipse cx={iso(x + 27, y + 18, 4)[0]} cy={iso(x + 27, y + 18, 4)[1]} rx="6.5" ry="4.6" fill="#0a1220" />
      <ellipse cx={iso(x + 45, y + 18, 4)[0]} cy={iso(x + 45, y + 18, 4)[1]} rx="6.5" ry="4.6" fill="#0a1220" />

      {/* caja de carga */}
      <Box x={x + 4} y={y} w={36} d={18} h={26} z={8} top="url(#truck-top)" right="url(#truck-side)" front="url(#truck-front)" />
      {/* franja naranja en la caja */}
      <polygon
        points={pts(iso(x + 4, y + 18, 20), iso(x + 40, y + 18, 20), iso(x + 40, y + 18, 17), iso(x + 4, y + 18, 17))}
        fill="#F7931E"
      />
      {/* logo A&C */}
      <polygon points={pts(iso(x + 15, y + 18, 31), iso(x + 30, y + 18, 31), iso(x + 30, y + 18, 25), iso(x + 15, y + 18, 25))} fill="#0e1a2e" opacity="0.7" />

      {/* cabina */}
      <Box x={x + 40} y={y + 2} w={12} d={16} h={20} z={4} top="url(#cab-top)" right="url(#cab-side)" front="url(#cab-front)" />
      {/* parabrisas */}
      <polygon points={pts(iso(x + 43, y + 18, 21), iso(x + 51, y + 18, 21), iso(x + 51, y + 18, 12), iso(x + 43, y + 18, 12))} fill="url(#glass)" />
      {/* llantas delanteras (sobre la carrocería) */}
      <ellipse cx={iso(x + 9, y + 18, 4)[0]} cy={iso(x + 9, y + 18, 4)[1]} rx="4" ry="2.8" fill="#2e425e" />
      <ellipse cx={iso(x + 27, y + 18, 4)[0]} cy={iso(x + 27, y + 18, 4)[1]} rx="4" ry="2.8" fill="#2e425e" />
      <ellipse cx={iso(x + 45, y + 18, 4)[0]} cy={iso(x + 45, y + 18, 4)[1]} rx="4" ry="2.8" fill="#2e425e" />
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

// ===== Moto de reparto + conductor =====
function MotoRider() {
  return (
    <g transform="translate(400, 262)">
      {/* sombra de contacto */}
      <ellipse cx="0" cy="10" rx="104" ry="20" fill="rgba(0,0,0,0.5)" filter="url(#blur-md)" />

      {/* ===== RUEDA TRASERA ===== */}
      <g transform="translate(-50, -32)">
        <circle r="25" fill="#0a1320" />
        <circle r="25" fill="none" stroke="#31455f" strokeWidth="5" />
        <circle r="15" fill="#415872" />
        <circle r="15" fill="none" stroke="#60789a" strokeWidth="1.5" />
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <line key={a} x1="0" y1="0" x2={15 * Math.cos((a * Math.PI) / 180)} y2={15 * Math.sin((a * Math.PI) / 180)} stroke="#60789a" strokeWidth="1.4" opacity="0.7" />
        ))}
        <circle r="4.5" fill="#0a1320" />
        <circle r="4.5" fill="none" stroke="#7f96b0" strokeWidth="1" />
      </g>

      {/* ===== RUEDA DELANTERA ===== */}
      <g transform="translate(54, -32)">
        <circle r="25" fill="#0a1320" />
        <circle r="25" fill="none" stroke="#31455f" strokeWidth="5" />
        <circle r="15" fill="#415872" />
        <circle r="15" fill="none" stroke="#60789a" strokeWidth="1.5" />
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <line key={a} x1="0" y1="0" x2={15 * Math.cos((a * Math.PI) / 180)} y2={15 * Math.sin((a * Math.PI) / 180)} stroke="#60789a" strokeWidth="1.4" opacity="0.7" />
        ))}
        <circle r="4.5" fill="#0a1320" />
        <circle r="4.5" fill="none" stroke="#7f96b0" strokeWidth="1" />
      </g>

      {/* guardabarros delantero */}
      <path d="M30 -58 A24 24 0 0 1 70 -30" fill="none" stroke="#d96412" strokeWidth="9" strokeLinecap="round" />

      {/* chasis / bastidor */}
      <path d="M-46 -26 L-26 -30 L8 -30 L34 -30 L50 -34" stroke="#3a4d66" strokeWidth="7" strokeLinecap="round" fill="none" />

      {/* escape */}
      <path d="M-14 -26 L-48 -24" stroke="#6b7a90" strokeWidth="6" strokeLinecap="round" />
      <circle cx="-50" cy="-24" r="3.5" fill="#8a9bb3" />

      {/* motor */}
      <path d="M-22 -30 L4 -30 L10 -22 L-16 -22 Z" fill="url(#metal)" />

      {/* carrocería (carena naranja con sombreado) */}
      <path d="M-58 -34 C-60 -48 -50 -60 -34 -62 L-10 -64 C-2 -64 4 -60 5 -52 L8 -42 L24 -36 L30 -28 L12 -24 L-14 -26 L-36 -24 Z" fill="url(#moto-body)" />
      <path d="M-50 -34 C-52 -46 -44 -58 -32 -61 L-12 -62 C-4 -62 2 -58 4 -50 L6 -42 L10 -40 L-6 -46 L-28 -52 Z" fill="#ffffff" opacity="0.22" />
      <path d="M-14 -26 L-36 -24 L-34 -40 L-8 -42 Z" fill="#c95311" opacity="0.85" />

      {/* asiento */}
      <path d="M-52 -68 L-18 -72 L-12 -64 L-44 -60 Z" fill="url(#seat)" />

      {/* depósito */}
      <path d="M-6 -66 L18 -62 L26 -48 L2 -44 Z" fill="url(#moto-body)" />

      {/* horquilla delantera */}
      <line x1="54" y1="-32" x2="34" y2="-72" stroke="#546a86" strokeWidth="7" strokeLinecap="round" />

      {/* manillar */}
      <line x1="16" y1="-78" x2="44" y2="-74" stroke="#c9d4e2" strokeWidth="5" strokeLinecap="round" />
      <circle cx="44" cy="-74" r="3" fill="#0a1320" />
      {/* espejo retrovisor */}
      <line x1="42" y1="-76" x2="50" y2="-88" stroke="#8a9bb3" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="51" cy="-90" rx="4" ry="2.5" fill="#3a4d66" />

      {/* faro */}
      <circle cx="40" cy="-58" r="13" fill="#FFE9A8" opacity="0.3" filter="url(#glow)" />
      <circle cx="40" cy="-58" r="7" fill="#FFE9A8" />
      <circle cx="40" cy="-58" r="3" fill="#fff" />
      {/* luz trasera */}
      <circle cx="-58" cy="-40" r="4" fill="#ff5b5b" />
      <circle cx="-58" cy="-40" r="7" fill="#ff5b5b" opacity="0.3" />

      {/* ===== CONDUCTOR ===== */}
      {/* pierna */}
      <path d="M-32 -60 L-12 -42 L8 -30" stroke="#1d2a42" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <ellipse cx="11" cy="-25" rx="9" ry="5" fill="#0a1320" />
      {/* torso */}
      <path d="M-42 -66 C-42 -84 -34 -98 -20 -100 L-4 -98 C6 -94 8 -80 2 -66 Z" fill="url(#rider-torso)" />
      {/* chaleco naranja con cinta reflectante */}
      <path d="M-36 -70 C-36 -86 -28 -96 -16 -97 L-2 -94 C4 -88 4 -78 0 -70 Z" fill="url(#moto-body)" />
      <path d="M-34 -80 L-2 -80 L-1 -74 L-33 -74 Z" fill="#eafffb" opacity="0.8" />
      {/* brazo */}
      <path d="M-10 -90 L14 -78 L32 -74" stroke="#1d2a42" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="34" cy="-74" r="5" fill="#0a1320" />
      {/* casco */}
      <circle cx="-8" cy="-116" r="16" fill="url(#helmet)" />
      <circle cx="-8" cy="-116" r="16" fill="none" stroke="#c9d4e2" strokeWidth="1.5" />
      <path d="M-3 -126 C8 -126 15 -119 15 -111 C15 -104 9 -99 4 -102 L-4 -109 Z" fill="#0f1b2e" />
      <path d="M-20 -116 A16 16 0 0 0 -20 -92 L-12 -96 A8 8 0 0 1 -12 -112 Z" fill="#ffb454" opacity="0.35" />
      {/* mochila de reparto */}
      <rect x="-62" y="-102" width="26" height="36" rx="7" fill="url(#moto-body)" />
      <rect x="-58" y="-96" width="18" height="9" rx="3" fill="#ffffff" opacity="0.85" />
      <rect x="-58" y="-80" width="13" height="3" rx="1.5" fill="#131B2D" opacity="0.5" />
    </g>
  );
}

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

          {/* materiales vehículos */}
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
          <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6b7f98" />
            <stop offset="1" stopColor="#3c4f68" />
          </linearGradient>
          <linearGradient id="moto-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffb04a" />
            <stop offset="1" stopColor="#e2701a" />
          </linearGradient>
          <linearGradient id="seat" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1a273c" />
            <stop offset="1" stopColor="#0c1626" />
          </linearGradient>
          <linearGradient id="rider-torso" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a3a58" />
            <stop offset="1" stopColor="#141f33" />
          </linearGradient>
          <radialGradient id="helmet" cx="35%" cy="30%" r="80%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#c7d2e0" />
          </radialGradient>

          <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="blur-sm" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2" />
          </filter>
          <filter id="blur-md" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        {/* fondo */}
        <rect width="800" height="480" fill="url(#map-bg)" />
        <ellipse cx="400" cy="250" rx="380" ry="220" fill="url(#map-halo)" />

        {/* suelo (plataforma isométrica) */}
        <polygon
          points={pts(iso(-280, -280), iso(280, -280), iso(280, 280), iso(-280, 280))}
          fill="url(#map-ground)"
          stroke="rgba(130,180,255,0.3)"
          strokeWidth="1.5"
        />

        {/* cuadrícula isométrica */}
        <g stroke="rgba(130,180,255,0.09)" strokeWidth="0.6">
          {[-280, -210, -140, -70, 0, 70, 140, 210, 280].map((g) => (
            <line key={`gx-${g}`} x1={iso(g, -280)[0]} y1={iso(g, -280)[1]} x2={iso(g, 280)[0]} y2={iso(g, 280)[1]} />
          ))}
          {[-280, -210, -140, -70, 0, 70, 140, 210, 280].map((g) => (
            <line key={`gy-${g}`} x1={iso(-280, g)[0]} y1={iso(-280, g)[1]} x2={iso(280, g)[0]} y2={iso(280, g)[1]} />
          ))}
        </g>

        {/* red de calles */}
        <g>
          {ROADS.map((rx) => (
            <polygon key={`v-${rx}`} points={pts(iso(rx - 9, -280), iso(rx + 9, -280), iso(rx + 9, 280), iso(rx - 9, 280))} fill="#142641" />
          ))}
          {ROADS.map((ry) => (
            <polygon key={`h-${ry}`} points={pts(iso(-280, ry - 9), iso(280, ry - 9), iso(280, ry + 9), iso(-280, ry + 9))} fill="#142641" />
          ))}
          {/* líneas de carril */}
          {ROADS.map((rx) => (
            <polyline key={`vl-${rx}`} points={pts(iso(rx, -280), iso(rx, 280))} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="9 11" />
          ))}
          {ROADS.map((ry) => (
            <polyline key={`hl-${ry}`} points={pts(iso(-280, ry), iso(280, ry))} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="9 11" />
          ))}
        </g>

        {/* rutas luminosas */}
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

        {/* paquetes / cajas */}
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

        {/* edificios (pequeños, de atrás hacia adelante) */}
        {BUILDINGS.map((b, i) => {
          const pal = TONES[b.tone];
          const rows = Math.max(0, Math.floor((b.h - 6) / 13));
          const cols = Math.max(0, Math.floor((b.w - 6) / 9));
          return (
            <g key={`bld-${i}`}>
              {/* sombra proyectada */}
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

        {/* camiones */}
        <Truck x={76} y={0} />
        <Truck x={-80} y={-70} />
        <Truck x={60} y={70} />

        {/* marcadores */}
        {PINS.map(([px, py], i) => (
          <Pin key={`pin-${i}`} x={px} y={py} />
        ))}

        {/* moto + conductor (centro) */}
        <MotoRider />
      </svg>
      <div className="map3d-sheen" aria-hidden="true" />
    </div>
  );
}
