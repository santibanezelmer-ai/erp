"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Estaciones de preparación del KDS. */
export type Estacion = "cocina" | "bar";
/** A dónde va un producto al marchar la comanda. */
export type Destino = Estacion | "directo";

export const ESTACIONES: readonly Estacion[] = ["cocina", "bar"];
export const NOMBRE_ESTACION: Record<Estacion, string> = { cocina: "Cocina", bar: "Bar" };

export type IdsEstaciones = Record<Estacion, string>;

export type EstadoEstaciones =
  | { estado: "cargando" | "sin_migrar" | "error"; ids: null }
  | { estado: "lista"; ids: IdsEstaciones };

/** Ids de Cocina y Bar del comercio. Ante un fallo de red reintenta solo. */
export function useEstaciones(negocioId?: string | null): EstadoEstaciones {
  const [valor, setValor] = useState<EstadoEstaciones>({ estado: "cargando", ids: null });

  useEffect(() => {
    if (!negocioId) return;
    let vigente = true;
    let reintento: ReturnType<typeof setTimeout> | undefined;

    const cargar = async () => {
      const { data, error } = await createClient().rpc("obtener_estaciones_kds");
      if (!vigente) return;
      const cocina = data?.find((e) => e.codigo === "cocina")?.id;
      const bar = data?.find((e) => e.codigo === "bar")?.id;
      if (cocina && bar) {
        setValor({ estado: "lista", ids: { cocina, bar } });
      } else if (error?.code === "PGRST202") {
        // Falta aplicar 20261230_kds_cocina_bar.sql: todo sigue yendo a Cocina
        setValor({ estado: "sin_migrar", ids: null });
      } else {
        setValor({ estado: "error", ids: null });
        reintento = setTimeout(cargar, 5000);
      }
    };
    cargar();

    return () => {
      vigente = false;
      clearTimeout(reintento);
    };
  }, [negocioId]);

  return valor;
}

/** Todo lo que no esté asignado a Bar pertenece a Cocina, así nada queda sin estación. */
export function estacionDe(
  estacionId: string | null | undefined,
  ids: IdsEstaciones | null
): Estacion {
  return ids && estacionId === ids.bar ? "bar" : "cocina";
}

export function destinoDeProducto(
  p: { requiere_preparacion: boolean | null; estacion_cocina_id?: string | null },
  ids: IdsEstaciones | null
): Destino {
  return p.requiere_preparacion === false ? "directo" : estacionDe(p.estacion_cocina_id, ids);
}

export interface ItemPreparacion {
  estado: string | null;
  estacion_id?: string | null;
  requiere_preparacion: boolean;
}

const TERMINADOS = ["listo", "entregado"];

export interface ResumenPreparacion {
  estaciones: { estacion: Estacion; total: number; listos: number }[];
  /** true solo cuando todas las estaciones involucradas terminaron sus productos */
  completa: boolean;
}

/** Avance por estación de una comanda (y de la venta que la cobra). */
export function resumenPreparacion(
  items: ItemPreparacion[],
  ids: IdsEstaciones | null
): ResumenPreparacion {
  const aPreparar = items.filter((i) => i.requiere_preparacion && i.estado !== "cancelado");
  const estaciones = ESTACIONES.map((estacion) => {
    const propios = aPreparar.filter((i) => estacionDe(i.estacion_id, ids) === estacion);
    return {
      estacion,
      total: propios.length,
      listos: propios.filter((i) => TERMINADOS.includes(i.estado || "")).length,
    };
  }).filter((e) => e.total > 0);
  return { estaciones, completa: estaciones.every((e) => e.listos === e.total) };
}
