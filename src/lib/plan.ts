"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// "paid" es el nombre antiguo del plan pagado
const PLANES_PRO = ["pro", "enterprise", "paid"];

export type AccesoPro = "cargando" | "si" | "no" | "error";

/** Si la tienda tiene un plan Pro (o superior) vigente. La suscripción manda sobre negocios.plan. */
export function useAccesoPro(
  negocioId: string | undefined,
  planNegocio: string | null | undefined,
  intento = 0
): AccesoPro {
  const [resultado, setResultado] = useState<{ clave: string; acceso: AccesoPro } | null>(null);
  const clave = `${negocioId}:${planNegocio}:${intento}`;

  useEffect(() => {
    if (!negocioId) return;
    let vigente = true;
    createClient()
      .from("suscripciones")
      .select("plan, estado, vence_at")
      .eq("negocio_id", negocioId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!vigente) return;
        let acceso: AccesoPro;
        if (error) acceso = "error";
        else if (!data) acceso = planNegocio === "pro" || planNegocio === "enterprise" ? "si" : "no";
        else {
          const alDia = !data.vence_at || new Date(data.vence_at) > new Date();
          acceso =
            PLANES_PRO.includes(data.plan) && ["activa", "trial"].includes(data.estado) && alDia ? "si" : "no";
        }
        setResultado({ clave, acceso });
      });
    return () => {
      vigente = false;
    };
  }, [negocioId, planNegocio, clave]);

  return resultado?.clave === clave ? resultado.acceso : "cargando";
}
