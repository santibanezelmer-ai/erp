"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { aFecha, COLUMNAS_RESERVA, estaVigente, type Reserva } from "@/lib/reservas";

/**
 * Reservas de hoy que faltan por llegar, por hora. Se consulta otra vez cada minuto y cuando
 * cambia `señal`. Si falla, conserva lo último: la pantalla que la usa debe seguir funcionando.
 */
export function useReservasHoy(negocioId: string | undefined, activo: boolean, señal: unknown): Reserva[] {
  const [reservas, setReservas] = useState<Reserva[]>([]);

  useEffect(() => {
    if (!negocioId || !activo) return;
    let vigente = true;
    const cargar = async () => {
      if (document.visibilityState !== "visible") return;
      const { data, error } = await createClient()
        .from("reservas")
        .select(COLUMNAS_RESERVA)
        .eq("negocio_id", negocioId)
        .eq("fecha", aFecha(new Date()))
        .order("hora");
      if (vigente && !error) setReservas((data as Reserva[]).filter(estaVigente));
    };
    cargar();
    const refresco = setInterval(cargar, 60_000);
    document.addEventListener("visibilitychange", cargar);
    return () => {
      vigente = false;
      clearInterval(refresco);
      document.removeEventListener("visibilitychange", cargar);
    };
  }, [negocioId, activo, señal]);

  return activo ? reservas : [];
}
