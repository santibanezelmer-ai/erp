import type { Database } from "@/types/database.types";

export type Reserva = Pick<
  Database["public"]["Tables"]["reservas"]["Row"],
  | "id"
  | "mesa_id"
  | "cliente_nombre"
  | "cliente_telefono"
  | "fecha"
  | "hora"
  | "personas"
  | "estado"
  | "notas"
>;

export const COLUMNAS_RESERVA =
  "id, mesa_id, cliente_nombre, cliente_telefono, fecha, hora, personas, estado, notas";

/** Tiempo que se considera ocupada una mesa por cada reserva. */
export const MINUTOS_POR_RESERVA = 120;

/** Reservas que todavía esperan al cliente. */
export const estaVigente = (r: Pick<Reserva, "estado">) =>
  r.estado === "pendiente" || r.estado === "confirmada";

/** Fecha local como AAAA-MM-DD (toISOString la correría de día por la zona horaria). */
export const aFecha = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const deFecha = (fecha: string) => new Date(`${fecha}T12:00:00`);

export function sumarDias(fecha: string, dias: number) {
  const d = deFecha(fecha);
  d.setDate(d.getDate() + dias);
  return aFecha(d);
}

export const lunesDe = (fecha: string) => sumarDias(fecha, -((deFecha(fecha).getDay() + 6) % 7));

export const horaCorta = (hora: string) => hora.slice(0, 5);

export const fechaLarga = (fecha: string) =>
  deFecha(fecha).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });

const enMinutos = (hora: string) => {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
};

/** Reserva vigente que usaría la misma mesa a una hora demasiado cercana. */
export function choqueDeMesa(
  reservas: Reserva[],
  mesaId: string,
  hora: string,
  ignorarId?: string
): Reserva | undefined {
  if (!mesaId || !hora) return undefined;
  return reservas.find(
    (r) =>
      r.mesa_id === mesaId &&
      r.id !== ignorarId &&
      estaVigente(r) &&
      Math.abs(enMinutos(r.hora) - enMinutos(hora)) < MINUTOS_POR_RESERVA
  );
}
