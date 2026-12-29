"use client";

import { useRef } from "react";

// Mapa 3D de la red logística: SVG sobre un plano inclinado (CSS 3D) con
// paralaje por mouse, losa con grosor, resplandor y puntos flotantes.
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
      aria-label="Mapa 3D de la red logística LOGÍSTICA A&C"
    >
      <div className="map3d-glow" aria-hidden="true" />
      <div className="map3d-scene" aria-hidden="true">
        <div className="map3d-slab map3d-slab-3" />
        <div className="map3d-slab map3d-slab-2" />
        <div className="map3d-slab map3d-slab-1" />
        <div className="map3d-plane">
          <svg viewBox="0 0 640 340" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="lc-route" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#F7931E" />
                <stop offset="1" stopColor="#FFC46B" />
              </linearGradient>
              <radialGradient id="lc-hub-glow">
                <stop offset="0" stopColor="#F7931E" stopOpacity="0.42" />
                <stop offset="1" stopColor="#F7931E" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="lc-node-glow">
                <stop offset="0" stopColor="#29B9D7" stopOpacity="0.5" />
                <stop offset="1" stopColor="#29B9D7" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="lc-node-glow-orange">
                <stop offset="0" stopColor="#F7931E" stopOpacity="0.55" />
                <stop offset="1" stopColor="#F7931E" stopOpacity="0" />
              </radialGradient>
              <filter id="lc-glow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="2.5" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>

            {/* Manzanas de la ciudad */}
            <g fill="#FFFFFF" fillOpacity="0.03" stroke="#FFFFFF" strokeOpacity="0.07" strokeWidth="1">
              {Array.from({ length: 6 }).map((_, row) =>
                Array.from({ length: 8 }).map((_, col) => (
                  <rect key={`${row}-${col}`} x={26 + col * 74} y={20 + row * 52} width="56" height="34" rx="6" />
                ))
              )}
            </g>

            {/* Avenidas */}
            <g stroke="#FFFFFF" strokeOpacity="0.07" strokeWidth="6" strokeLinecap="round" fill="none">
              <path d="M0 76 C120 70 240 82 360 76 C480 70 560 78 640 74" />
              <path d="M0 140 C120 134 240 146 360 140 C480 134 560 142 640 138" />
              <path d="M0 268 C120 262 240 274 360 268 C480 262 560 270 640 266" />
              <path d="M160 0 C165 110 155 230 160 340" />
              <path d="M384 0 C389 110 379 230 384 340" />
              <path d="M558 0 C563 110 553 230 558 340" />
            </g>

            {/* Rutas con brillo */}
            <g fill="none" strokeLinecap="round" filter="url(#lc-glow)">
              <path className="lc-route-dash" d="M122 128 C190 72 270 64 356 82" stroke="url(#lc-route)" strokeWidth="3.4" strokeDasharray="9 10" />
              <path className="lc-route-dash" d="M122 128 C220 180 300 170 392 150 C450 138 500 130 548 110" stroke="url(#lc-route)" strokeWidth="3.4" strokeDasharray="9 10" />
              <path className="lc-route-dash lc-route-cyan" d="M122 128 C200 210 290 262 392 252" stroke="#29B9D7" strokeWidth="3" strokeDasharray="8 10" />
              <path className="lc-route-dash lc-route-cyan" d="M122 128 C140 190 160 240 180 286" stroke="#29B9D7" strokeWidth="3" strokeDasharray="8 10" />
            </g>

            {/* Bodega (hub) */}
            <circle cx="108" cy="132" r="62" fill="url(#lc-hub-glow)" />
            <g transform="translate(80, 104)">
              <rect x="0" y="16" width="56" height="36" rx="4" fill="#1B2A46" stroke="#F7931E" strokeWidth="1.6" />
              <path d="M-5 18 L28 1 L61 18" stroke="#F7931E" strokeWidth="2.6" strokeLinejoin="round" fill="none" />
              <rect x="20" y="32" width="16" height="20" rx="2" fill="#F7931E" />
              <rect x="6" y="24" width="8" height="7" rx="1.5" fill="#29B9D7" fillOpacity="0.85" />
              <rect x="42" y="24" width="8" height="7" rx="1.5" fill="#29B9D7" fillOpacity="0.85" />
              <rect x="22" y="6" width="12" height="8" rx="1.5" fill="#EAF7FA" fillOpacity="0.9" />
            </g>

            {/* Nodos de distribución */}
            <g transform="translate(360, 82)">
              <circle r="14" fill="url(#lc-node-glow-orange)" className="lc-node-pulse" />
              <circle r="4.5" fill="#F7931E" />
              <circle r="2" fill="#EAF7FA" />
            </g>
            <g transform="translate(548, 110)">
              <circle r="14" fill="url(#lc-node-glow-orange)" className="lc-node-pulse" />
              <circle r="4.5" fill="#F7931E" />
              <circle r="2" fill="#EAF7FA" />
            </g>
            <g transform="translate(392, 252)">
              <circle r="14" fill="url(#lc-node-glow)" className="lc-node-pulse" />
              <circle r="4.5" fill="#29B9D7" />
              <circle r="2" fill="#EAF7FA" />
            </g>
            <g transform="translate(180, 286)">
              <circle r="12" fill="url(#lc-node-glow)" className="lc-node-pulse" />
              <circle r="4" fill="#29B9D7" />
              <circle r="1.8" fill="#EAF7FA" />
            </g>

            {/* Camión de carga */}
            <g transform="translate(196, 38)">
              <ellipse cx="42" cy="38" rx="42" ry="4.5" fill="#000000" opacity="0.28" />
              <rect x="0" y="8" width="50" height="24" rx="3" fill="#EAF7FA" />
              <rect x="0" y="8" width="50" height="8" rx="3" fill="#F7931E" />
              <text x="9" y="26" fontSize="9" fontWeight="800" fill="#131B2D" fontFamily="Inter, sans-serif">A&amp;C</text>
              <path d="M54 14 H68 L78 24 V32 H54 Z" fill="#F7931E" />
              <rect x="58" y="17" width="10" height="7" rx="1.5" fill="#131B2D" opacity="0.85" />
              <circle cx="12" cy="34" r="6" fill="#131B2D" stroke="#EAF7FA" strokeWidth="2" />
              <circle cx="40" cy="34" r="6" fill="#131B2D" stroke="#EAF7FA" strokeWidth="2" />
              <circle cx="68" cy="34" r="6" fill="#131B2D" stroke="#EAF7FA" strokeWidth="2" />
            </g>

            {/* Moto de entrega */}
            <g transform="translate(272, 146)">
              <ellipse cx="22" cy="30" rx="22" ry="4" fill="#000000" opacity="0.28" />
              <circle cx="8" cy="24" r="7.5" fill="none" stroke="#EAF7FA" strokeWidth="2.5" />
              <circle cx="36" cy="24" r="7.5" fill="none" stroke="#EAF7FA" strokeWidth="2.5" />
              <path d="M8 24 L16 12 H30 L36 24 M16 12 L24 24" stroke="#F7931E" strokeWidth="2.5" fill="none" strokeLinecap="round" />
              <path d="M30 12 L38 6" stroke="#EAF7FA" strokeWidth="2.2" strokeLinecap="round" />
              <rect x="13" y="7" width="11" height="4.5" rx="2" fill="#29B9D7" />
              <rect x="2" y="2" width="12" height="11" rx="2" fill="#F7931E" />
              <rect x="4.5" y="4.5" width="7" height="2" rx="1" fill="#FFFFFF" fillOpacity="0.65" />
            </g>

            {/* Etiquetas */}
            <text x="78" y="98" fontSize="9.5" fontWeight="700" fill="#EAF7FA" fillOpacity="0.9" fontFamily="Inter, sans-serif">Bodega Central</text>
            <text x="372" y="68" fontSize="9" fontWeight="600" fill="#FFC46B" fontFamily="Inter, sans-serif">Ruta 1</text>
            <text x="404" y="270" fontSize="9" fontWeight="600" fill="#7FD8EA" fontFamily="Inter, sans-serif">Entrega</text>
          </svg>
        </div>

        {/* Puntos flotantes sobre los nodos (profundidad 3D) */}
        <span className="map3d-float map3d-float-a" />
        <span className="map3d-float map3d-float-b" />
        <span className="map3d-float map3d-float-c" />
        <span className="map3d-float map3d-float-d" />
      </div>
      <div className="map3d-sheen" aria-hidden="true" />
    </div>
  );
}
