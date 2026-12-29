"use client";

import { useState } from "react";

// Logotipo de marca con respaldo: si la imagen no carga, muestra la marca de texto.
export default function BrandLogo({
  className,
  src = "/brand/logo-app.png",
  alt = "LOGÍSTICA A&C",
}: {
  className?: string;
  src?: string;
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <span className="brand-logo-fallback" aria-label={alt}>A&amp;C</span>;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setFailed(true)}
      draggable={false}
    />
  );
}
