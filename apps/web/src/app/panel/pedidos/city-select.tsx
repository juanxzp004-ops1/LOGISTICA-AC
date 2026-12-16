"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { COLOMBIA_CITIES } from "@/lib/colombia-cities";

/**
 * Selector de ciudad con búsqueda (combobox) para el formulario de pedidos.
 * Solo permite seleccionar una ciudad válida de la lista de municipios de
 * Colombia; escribir sin seleccionar no cambia el valor, por lo que el campo
 * queda vacío y el formulario lo marca como obligatorio.
 */
export default function CitySelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (city: string) => void;
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Sincroniza el texto visible cuando el valor cambia externamente
  // (nuevo pedido, edición o limpieza del formulario).
  useEffect(() => setQuery(value), [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COLOMBIA_CITIES.slice(0, 50);
    return COLOMBIA_CITIES.filter((city) => city.toLowerCase().includes(q)).slice(0, 100);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function select(city: string) {
    setQuery(city);
    onChange(city);
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, filtered.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = activeIndex >= 0 ? filtered[activeIndex] : filtered[0];
      if (target) select(target);
    }
  }

  return (
    <div className="city-select" ref={rootRef}>
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls="city-select-listbox"
        placeholder="Buscar ciudad…"
        autoComplete="off"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); setActiveIndex(-1); }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
      />
      {open && (
        <div className="city-select-menu" id="city-select-listbox" role="listbox">
          {filtered.length === 0 ? (
            <p className="city-select-empty">Sin resultados para “{query}”.</p>
          ) : (
            filtered.map((city, index) => (
              <button
                key={city}
                type="button"
                role="option"
                aria-selected={city === value}
                className={`city-select-option${index === activeIndex ? " is-active" : ""}${city === value ? " is-selected" : ""}`}
                onMouseDown={(event) => { event.preventDefault(); select(city); }}
              >
                {city}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
