"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const BOTON =
  "shrink-0 h-9 w-8 flex items-center justify-center rounded-lg border border-border bg-background text-foreground hover:bg-muted transition-colors disabled:opacity-30 disabled:pointer-events-none";

/**
 * Fila con desplazamiento lateral: dedo, rueda del mouse o flechas (visibles solo si no cabe todo).
 * El hijo con aria-pressed="true" se mantiene a la vista cuando cambia `activo`.
 */
export function ScrollLateral({
  children,
  activo,
  etiqueta,
  className,
}: {
  children: ReactNode;
  activo?: string;
  etiqueta: string;
  className?: string;
}) {
  const filaRef = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState({ desborda: false, inicio: true, fin: true });

  const medir = useCallback(() => {
    const fila = filaRef.current;
    if (!fila) return;
    const max = fila.scrollWidth - fila.clientWidth;
    const nuevo = {
      desborda: max > 1,
      inicio: fila.scrollLeft <= 1,
      fin: fila.scrollLeft >= max - 1,
    };
    setEstado((previo) =>
      previo.desborda === nuevo.desborda && previo.inicio === nuevo.inicio && previo.fin === nuevo.fin
        ? previo
        : nuevo
    );
  }, []);

  useEffect(() => {
    const fila = filaRef.current;
    if (!fila) return;

    // Listener nativo: React registra onWheel como pasivo y no permite preventDefault
    const alGirarRueda = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = fila.scrollWidth - fila.clientWidth;
      const puedeMover = e.deltaY > 0 ? fila.scrollLeft < max - 1 : fila.scrollLeft > 1;
      if (!puedeMover) return;
      e.preventDefault();
      fila.scrollLeft += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
    };

    const observador = new ResizeObserver(medir);
    observador.observe(fila);
    fila.addEventListener("wheel", alGirarRueda, { passive: false });
    fila.addEventListener("scroll", medir, { passive: true });
    return () => {
      observador.disconnect();
      fila.removeEventListener("wheel", alGirarRueda);
      fila.removeEventListener("scroll", medir);
    };
  }, [medir]);

  // El contenido puede cambiar sin que cambie el ancho de la fila
  useEffect(medir, [children, medir]);

  useEffect(() => {
    const fila = filaRef.current;
    const elegido = fila?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!fila || !elegido) return;
    const f = fila.getBoundingClientRect();
    const b = elegido.getBoundingClientRect();
    fila.scrollBy({ left: b.left + b.width / 2 - (f.left + f.width / 2), behavior: "smooth" });
  }, [activo]);

  const mover = (sentido: 1 | -1) => {
    const fila = filaRef.current;
    fila?.scrollBy({ left: sentido * fila.clientWidth * 0.75, behavior: "smooth" });
  };

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      {estado.desborda && (
        <button type="button" onClick={() => mover(-1)} disabled={estado.inicio} className={BOTON} aria-label={`Ver ${etiqueta} anteriores`}>
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}
      <div
        ref={filaRef}
        role="group"
        aria-label={etiqueta}
        className={cn(
          "flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          className
        )}
      >
        {children}
      </div>
      {estado.desborda && (
        <button type="button" onClick={() => mover(1)} disabled={estado.fin} className={BOTON} aria-label={`Ver más ${etiqueta}`}>
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
