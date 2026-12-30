"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { AlertTriangle, Loader2 } from "lucide-react";
import { aFecha, choqueDeMesa, COLUMNAS_RESERVA, horaCorta, type Reserva } from "@/lib/reservas";

type Mesa = Database["public"]["Tables"]["mesas"]["Row"];
type Area = Pick<Database["public"]["Tables"]["areas"]["Row"], "id" | "nombre">;

interface Props {
  negocioId: string;
  /** null = reserva nueva */
  reserva: Reserva | null;
  fechaInicial: string;
  mesas: Mesa[];
  areas: Area[];
  alCerrar: () => void;
  alGuardar: (fecha: string) => void;
}

export function ReservaDialog({ negocioId, reserva, fechaInicial, mesas, areas, alCerrar, alGuardar }: Props) {
  const hoy = aFecha(new Date());
  const [nombre, setNombre] = useState(reserva?.cliente_nombre ?? "");
  const [telefono, setTelefono] = useState(reserva?.cliente_telefono ?? "");
  const [personas, setPersonas] = useState(String(reserva?.personas ?? 2));
  const [fecha, setFecha] = useState(reserva?.fecha ?? (fechaInicial < hoy ? hoy : fechaInicial));
  const [hora, setHora] = useState(reserva ? horaCorta(reserva.hora) : "20:00");
  const [mesaId, setMesaId] = useState(reserva?.mesa_id ?? "");
  const [notas, setNotas] = useState(reserva?.notas ?? "");
  const [delDia, setDelDia] = useState<Reserva[]>([]);
  const [guardando, setGuardando] = useState(false);

  const consultarDia = async (dia: string) => {
    const { data, error } = await createClient()
      .from("reservas")
      .select(COLUMNAS_RESERVA)
      .eq("negocio_id", negocioId)
      .eq("fecha", dia);
    if (error) throw error;
    return data as Reserva[];
  };

  // Para avisar qué mesas ya están tomadas ese día
  useEffect(() => {
    if (!fecha) return;
    let vigente = true;
    consultarDia(fecha)
      .then((r) => vigente && setDelDia(r))
      .catch(() => vigente && setDelDia([]));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [negocioId, fecha]);

  const choqueEn = (id: string) => choqueDeMesa(delDia, id, hora, reserva?.id);
  const choque = choqueEn(mesaId);
  const mesa = mesas.find((m) => m.id === mesaId);
  const cantidad = Number(personas);
  const chica = mesa && cantidad > mesa.capacidad;
  const areaDe = (m: Mesa) => areas.find((a) => a.id === m.area_id)?.nombre;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      toast.error("Escribe el nombre del cliente");
      return;
    }
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      toast.error("Indica cuántas personas vienen");
      return;
    }
    if (fecha < hoy && fecha !== reserva?.fecha) {
      toast.error("La fecha de la reserva ya pasó");
      return;
    }

    setGuardando(true);
    try {
      // Otro equipo pudo tomar la mesa mientras se llenaba el formulario
      if (mesaId && !choque) {
        const actuales = await consultarDia(fecha);
        if (choqueDeMesa(actuales, mesaId, hora, reserva?.id)) {
          setDelDia(actuales);
          toast.warning("Esa mesa se acaba de reservar. Revisa el aviso antes de guardar.");
          return;
        }
      }

      const datos = {
        mesa_id: mesaId || null,
        cliente_nombre: nombre.trim(),
        cliente_telefono: telefono.trim() || null,
        fecha,
        hora,
        personas: cantidad,
        notas: notas.trim() || null,
      };
      const supabase = createClient();
      const { data, error } = reserva
        ? await supabase
            .from("reservas")
            .update(datos)
            .eq("id", reserva.id)
            .eq("negocio_id", negocioId)
            .select("id")
        : await supabase
            .from("reservas")
            .insert({ ...datos, negocio_id: negocioId, estado: "pendiente" })
            .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("La reserva no se pudo guardar. Revisa tus permisos.");

      toast.success(reserva ? "Reserva actualizada" : "Reserva creada");
      alGuardar(fecha);
    } catch (err) {
      toast.error((err as Error).message || "Error al guardar la reserva");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && !guardando && alCerrar()}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <form onSubmit={guardar} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{reserva ? "Editar Reserva" : "Nueva Reserva"}</DialogTitle>
            <DialogDescription>La mesa se puede elegir ahora o después.</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="r-nom">Nombre del cliente *</Label>
            <Input id="r-nom" value={nombre} onChange={(e) => setNombre(e.target.value)} required disabled={guardando} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="r-tel">Teléfono</Label>
              <Input
                id="r-tel"
                type="tel"
                placeholder="9 1234 5678"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                disabled={guardando}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="r-per">Personas *</Label>
              <Input
                id="r-per"
                type="number"
                inputMode="numeric"
                min="1"
                value={personas}
                onChange={(e) => setPersonas(e.target.value)}
                required
                disabled={guardando}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="r-fec">Fecha *</Label>
              <Input
                id="r-fec"
                type="date"
                min={reserva && reserva.fecha < hoy ? reserva.fecha : hoy}
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
                disabled={guardando}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="r-hor">Hora *</Label>
              <Input
                id="r-hor"
                type="time"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                required
                disabled={guardando}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="r-mesa">Mesa</Label>
            <select
              id="r-mesa"
              value={mesaId}
              onChange={(e) => setMesaId(e.target.value)}
              disabled={guardando}
              className="w-full text-sm rounded-lg border border-border bg-background p-2 text-foreground"
            >
              <option value="">Sin asignar</option>
              {mesas.map((m) => {
                const tomada = choqueEn(m.id);
                return (
                  <option key={m.id} value={m.id}>
                    Mesa {m.numero} · {m.capacidad} pers.
                    {areaDe(m) ? ` · ${areaDe(m)}` : ""}
                    {tomada ? ` · Reservada ${horaCorta(tomada.hora)}` : ""}
                  </option>
                );
              })}
            </select>
            {(choque || chica) && (
              <div
                role="alert"
                className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  {choque && (
                    <p>
                      La mesa {mesa?.numero} ya está reservada a las {horaCorta(choque.hora)} por{" "}
                      {choque.cliente_nombre}.
                    </p>
                  )}
                  {chica && (
                    <p>
                      La mesa {mesa.numero} es para {mesa.capacidad} personas.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="r-not">Notas</Label>
            <Textarea
              id="r-not"
              rows={2}
              placeholder="Ej: cumpleaños, silla para bebé"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              disabled={guardando}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={alCerrar} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
              {choque ? "Guardar igual" : reserva ? "Guardar" : "Crear Reserva"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
