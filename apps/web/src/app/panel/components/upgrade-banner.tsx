"use client";

import Link from "next/link";

export default function UpgradeBanner({ onClose }: { onClose: () => void }) {
  return (
    <div className="d-upgrade-banner" role="status">
      <div className="d-upgrade-text">
        <strong>Tu plan actual es Gratis.</strong>
        <span>Amplía pedidos, equipo y funciones premium. <Link href="/panel/facturacion">Ver planes</Link></span>
      </div>
      <button type="button" className="d-upgrade-close" aria-label="Cerrar aviso" onClick={onClose}>×</button>
    </div>
  );
}
