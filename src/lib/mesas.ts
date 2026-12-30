import type { createClient } from "@/lib/supabase/client";

type Cliente = ReturnType<typeof createClient>;

/** Las pantallas y tickets ya anteponen "Mesa": una guardada como "Mesa 1" se muestra como "1". */
export const numeroDeMesa = (numero: string) =>
  numero.trim().replace(/^mesa\b[\s#:.-]*(?=\S)/i, "");

/** Mesas listas para mostrar, en orden natural: 1, 2, 3... 10 (la base las ordena como texto). */
export function prepararMesas<T extends { numero: string }>(mesas: T[]): T[] {
  return mesas
    .map((m) => ({ ...m, numero: numeroDeMesa(m.numero) }))
    .sort((a, b) => a.numero.localeCompare(b.numero, "es", { numeric: true }));
}

/** Comanda abierta de una mesa que todavía no se cobra. */
export interface CuentaPendiente {
  id: string;
  productos: number;
  total: number;
}

interface CuentasMesa {
  pendientes: CuentaPendiente[];
  /** Comandas abiertas sin ningún producto: no hay nada que cobrar en ellas */
  vacias: string[];
}

/** Consulta la base (no la pantalla) para saber qué falta cobrar en la mesa. */
export async function cuentasDeMesa(
  supabase: Cliente,
  negocioId: string,
  mesaId: string
): Promise<CuentasMesa> {
  const { data: comandas, error } = await supabase
    .from("comandas")
    .select("id")
    .eq("negocio_id", negocioId)
    .eq("mesa_id", mesaId)
    .eq("estado", "abierta")
    .order("created_at", { ascending: true });
  if (error) throw error;
  const ids = (comandas || []).map((c) => c.id);
  if (ids.length === 0) return { pendientes: [], vacias: [] };

  const { data: items, error: errItems } = await supabase
    .from("comanda_items")
    .select("comanda_id, qty, precio, estado")
    .eq("negocio_id", negocioId)
    .in("comanda_id", ids);
  if (errItems) throw errItems;

  const cuentas = ids.map((id) => {
    const propios = (items || []).filter((i) => i.comanda_id === id && i.estado !== "cancelado");
    return {
      id,
      productos: propios.reduce((a, i) => a + i.qty, 0),
      total: propios.reduce((a, i) => a + i.qty * Number(i.precio), 0),
    };
  });
  return {
    pendientes: cuentas.filter((c) => c.productos > 0),
    vacias: cuentas.filter((c) => c.productos === 0).map((c) => c.id),
  };
}

async function cambiarEstado(
  supabase: Cliente,
  negocioId: string,
  mesaId: string,
  estado: "libre" | "ocupada"
) {
  const { data, error } = await supabase
    .from("mesas")
    .update({ estado })
    .eq("id", mesaId)
    .eq("negocio_id", negocioId)
    .select("id");
  if (error) throw error;
  // Sin permiso, la base no da error: simplemente no cambia ninguna fila
  if (!data?.length) throw new Error("La mesa no se pudo actualizar. Revisa tus permisos.");
}

/**
 * Libera la mesa solo si no le queda nada por cobrar. Devuelve las cuentas pendientes que lo
 * impiden, o una lista vacía si quedó libre.
 */
export async function liberarMesa(
  supabase: Cliente,
  negocioId: string,
  mesaId: string
): Promise<CuentaPendiente[]> {
  const { pendientes, vacias } = await cuentasDeMesa(supabase, negocioId, mesaId);
  if (pendientes.length > 0) return pendientes;

  // Una comanda abierta sin productos no se puede cobrar y dejaría la mesa ocupada para siempre
  if (vacias.length > 0) {
    const { error } = await supabase
      .from("comandas")
      .update({ estado: "cancelada", closed_at: new Date().toISOString() })
      .in("id", vacias)
      .eq("negocio_id", negocioId)
      .eq("estado", "abierta");
    if (error) throw error;

    // Si justo le estaban agregando productos desde otro equipo, se vuelve a abrir
    const { data: nuevos, error: errNuevos } = await supabase
      .from("comanda_items")
      .select("comanda_id")
      .in("comanda_id", vacias)
      .neq("estado", "cancelado");
    if (errNuevos) throw errNuevos;
    if (nuevos?.length) {
      const { error: errReabrir } = await supabase
        .from("comandas")
        .update({ estado: "abierta", closed_at: null })
        .in("id", nuevos.map((n) => n.comanda_id))
        .eq("negocio_id", negocioId)
        .eq("estado", "cancelada");
      if (errReabrir) throw errReabrir;
      return (await cuentasDeMesa(supabase, negocioId, mesaId)).pendientes;
    }
  }

  await cambiarEstado(supabase, negocioId, mesaId, "libre");

  // Un pedido tomado mientras se confirmaba vuelve a ocupar la mesa
  const despues = await cuentasDeMesa(supabase, negocioId, mesaId);
  if (despues.pendientes.length > 0) {
    await cambiarEstado(supabase, negocioId, mesaId, "ocupada");
  }
  return despues.pendientes;
}

/**
 * El cobro deja la mesa libre por sí solo en la base. Se mantiene ocupada hasta que el usuario
 * confirme que se desocupó. Si esto falla, la mesa queda libre, como antes.
 */
export async function mantenerOcupadaTrasCobro(supabase: Cliente, negocioId: string, mesaId: string) {
  await supabase
    .from("mesas")
    .update({ estado: "ocupada" })
    .eq("id", mesaId)
    .eq("negocio_id", negocioId)
    .eq("estado", "libre");
}
