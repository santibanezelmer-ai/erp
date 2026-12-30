"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export type CambioEnVivo = RealtimePostgresChangesPayload<Record<string, unknown>>;

interface Opciones {
  negocioId: string | undefined;
  tablas: readonly string[];
  /** Vuelve a leer los datos. Debe lanzar el error si falla, para saber que no hay conexión. */
  recargar: () => Promise<void>;
  /** Aviso inmediato de cada cambio, antes de recargar */
  alCambio?: (tabla: string, cambio: CambioEnVivo) => void;
}

// Un pedido genera varios avisos casi juntos: se espera un instante y se recarga una sola vez
const ESPERA_AVISOS = 100;
const RESPALDO_SIN_AVISOS = 5_000;
const RESPALDO_CON_AVISOS = 30_000;
const LIMITE_CARGA = 10_000;

/**
 * Mantiene una pantalla al día. Recarga con cada aviso de la base, al recuperar la conexión y al
 * volver a la pestaña. Si los avisos en vivo no funcionan, consulta cada 5 segundos.
 * Devuelve false mientras no se puedan leer los datos.
 */
export function useTiempoReal({ negocioId, tablas, recargar, alCambio }: Opciones): boolean {
  const [enLinea, setEnLinea] = useState(true);
  const accionesRef = useRef({ recargar, alCambio });
  const claveTablas = tablas.join(",");

  useEffect(() => {
    accionesRef.current = { recargar, alCambio };
  });

  useEffect(() => {
    if (!negocioId) return;
    const supabase = createClient();
    const nombres = claveTablas.split(",");
    const conAvisos = new Set<string>();
    let vigente = true;
    let cargando = false;
    let repetir = false;
    let ultima = 0;
    let espera: ReturnType<typeof setTimeout> | undefined;

    const ejecutar = async () => {
      if (!vigente) return;
      if (cargando) {
        repetir = true;
        return;
      }
      cargando = true;
      let limite: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          accionesRef.current.recargar(),
          new Promise((_, rechazar) => {
            limite = setTimeout(() => rechazar(new Error("Sin respuesta")), LIMITE_CARGA);
          }),
        ]);
        if (vigente) setEnLinea(true);
      } catch {
        if (vigente) setEnLinea(false);
      } finally {
        clearTimeout(limite);
        ultima = Date.now();
        cargando = false;
        if (repetir) {
          repetir = false;
          programar();
        }
      }
    };

    const programar = () => {
      if (!vigente || espera) return;
      espera = setTimeout(() => {
        espera = undefined;
        ejecutar();
      }, ESPERA_AVISOS);
    };

    // Un canal por tabla: si una no tiene avisos activados en la base, no arrastra a las demás
    const canales = nombres.map((tabla) =>
      supabase
        .channel(`vivo-${tabla}-${negocioId}-${Math.random().toString(36).slice(2)}`)
        .on("system", {}, (m) => {
          if (m.extension !== "postgres_changes") return;
          if (m.status === "ok") {
            conAvisos.add(tabla);
            programar(); // recupera lo que pasó mientras no había avisos
          } else conAvisos.delete(tabla);
        })
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: tabla, filter: `negocio_id=eq.${negocioId}` },
          (cambio: CambioEnVivo) => {
            accionesRef.current.alCambio?.(tabla, cambio);
            programar();
          }
        )
        .subscribe((estado) => {
          if (estado !== "SUBSCRIBED") conAvisos.delete(tabla);
        })
    );

    const respaldo = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const cada = conAvisos.size === nombres.length ? RESPALDO_CON_AVISOS : RESPALDO_SIN_AVISOS;
      if (Date.now() - ultima >= cada) ejecutar();
    }, 1_000);
    const alVolver = () => document.visibilityState === "visible" && programar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    ejecutar();

    return () => {
      vigente = false;
      clearTimeout(espera);
      clearInterval(respaldo);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
      canales.forEach((c) => supabase.removeChannel(c));
    };
  }, [negocioId, claveTablas]);

  return enLinea;
}
