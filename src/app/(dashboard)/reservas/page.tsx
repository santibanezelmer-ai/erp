"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTenant } from "@/contexts/tenant-context";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { prepararMesas } from "@/lib/mesas";
import { useAccesoPro } from "@/lib/plan";
import { enlaceWhatsApp } from "@/lib/whatsapp";
import {
  aFecha,
  COLUMNAS_RESERVA,
  deFecha,
  estaVigente,
  fechaLarga,
  horaCorta,
  lunesDe,
  sumarDias,
  type Reserva,
} from "@/lib/reservas";
import { ReservaDialog } from "@/components/reservas/reserva-dialog";

type Mesa = Database["public"]["Tables"]["mesas"]["Row"];
type Area = Pick<Database["public"]["Tables"]["areas"]["Row"], "id" | "nombre">;

const ESTADOS: Record<string, { nombre: string; color: string }> = {
  pendiente: { nombre: "Por confirmar", color: "bg-amber-500 text-white" },
  confirmada: { nombre: "Confirmada", color: "bg-blue-600 text-white" },
  completada: { nombre: "Llegó", color: "bg-emerald-600 text-white" },
  cancelada: { nombre: "Cancelada", color: "bg-muted text-muted-foreground" },
};

export default function ReservasPage() {
  const { negocio } = useTenant();
  const [intento, setIntento] = useState(0);
  const acceso = useAccesoPro(negocio?.id, negocio?.plan, intento);

  if (!negocio || acceso === "cargando") {
    return (
      <div className="py-20 flex justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (acceso !== "si") {
    return (
      <Card className="max-w-lg mx-auto mt-8 text-center">
        <CardContent className="py-10 space-y-4">
          {acceso === "error" ? (
            <>
              <h1 className="font-bold text-lg">No pudimos revisar tu plan</h1>
              <p className="text-sm text-muted-foreground">Comprueba tu conexión e inténtalo otra vez.</p>
              <Button onClick={() => setIntento((n) => n + 1)}>Reintentar</Button>
            </>
          ) : (
            <>
              <Lock className="h-10 w-10 text-primary mx-auto" />
              <h1 className="font-bold text-lg">Reservas está incluido en el plan Pro</h1>
              <p className="text-sm text-muted-foreground">
                Agenda a tus clientes, asígnales mesa y confírmales por WhatsApp.
              </p>
              <Button asChild>
                <Link href="/planes">Ver planes</Link>
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    );
  }

  return <Agenda key={negocio.id} negocioId={negocio.id} nombreNegocio={negocio.nombre} />;
}

function Agenda({ negocioId, nombreNegocio }: { negocioId: string; nombreNegocio: string }) {
  const hoy = aFecha(new Date());
  const [fecha, setFecha] = useState(hoy);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [semanaCargada, setSemanaCargada] = useState("");
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [cambiandoId, setCambiandoId] = useState<string | null>(null);
  // undefined = cerrado, null = nueva
  const [enEdicion, setEnEdicion] = useState<Reserva | null | undefined>(undefined);
  const consulta = useRef(0);
  // Vuelve a consultar siempre la semana que se está viendo, aunque se haya cambiado mientras tanto
  const [version, setVersion] = useState(0);
  const recargar = () => setVersion((n) => n + 1);

  const lunes = lunesDe(fecha);
  const domingo = sumarDias(lunes, 6);
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));

  useEffect(() => {
    const cargar = async () => {
      const turno = ++consulta.current;
      const supabase = createClient();
      const [res, mes, are] = await Promise.all([
        supabase
          .from("reservas")
          .select(COLUMNAS_RESERVA)
          .eq("negocio_id", negocioId)
          .gte("fecha", lunes)
          .lte("fecha", domingo)
          .order("fecha")
          .order("hora"),
        supabase.from("mesas").select("*").eq("negocio_id", negocioId),
        supabase.from("areas").select("id, nombre").eq("negocio_id", negocioId),
      ]);
      // Una respuesta atrasada de otra semana no debe pisar la actual
      if (turno !== consulta.current) return;
      const error = res.error || mes.error || are.error;
      setErrorCarga(error ? error.message : null);
      if (!error) {
        setReservas(res.data as Reserva[]);
        setMesas(prepararMesas(mes.data || []));
        setAreas(are.data || []);
      }
      setSemanaCargada(lunes);
    };

    cargar();
    const alVolver = () => document.visibilityState === "visible" && cargar();
    document.addEventListener("visibilitychange", alVolver);
    const refresco = setInterval(alVolver, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      clearInterval(refresco);
    };
  }, [negocioId, lunes, domingo, version]);

  const cambiarEstado = async (r: Reserva, estado: string) => {
    setCambiandoId(r.id);
    const supabase = createClient();
    try {
      // Solo si nadie la cambió antes desde otro equipo
      const { data, error } = await supabase
        .from("reservas")
        .update({ estado })
        .eq("id", r.id)
        .eq("negocio_id", negocioId)
        .eq("estado", r.estado)
        .select("id");
      if (error) throw error;
      if (!data?.length) {
        toast.warning("La reserva ya fue modificada desde otro equipo.");
        return;
      }

      if (estado === "completada" && r.mesa_id) {
        const { data: mesa, error: errMesa } = await supabase
          .from("mesas")
          .update({ estado: "ocupada" })
          .eq("id", r.mesa_id)
          .eq("negocio_id", negocioId)
          .in("estado", ["libre", "reservada"])
          .select("id");
        if (errMesa) throw errMesa;
        if (mesa?.length) toast.success(`${r.cliente_nombre} llegó. Su mesa quedó ocupada.`);
        else toast.warning(`${r.cliente_nombre} llegó, pero su mesa ya estaba ocupada.`);
      } else {
        toast.success(`Reserva de ${r.cliente_nombre}: ${ESTADOS[estado].nombre.toLowerCase()}`);
      }
    } catch (err) {
      toast.error((err as Error).message || "Error al actualizar la reserva");
    } finally {
      setCambiandoId(null);
      recargar();
    }
  };

  const cancelar = (r: Reserva) => {
    if (confirm(`¿Cancelar la reserva de ${r.cliente_nombre}?`)) cambiarEstado(r, "cancelada");
  };

  const mensaje = (r: Reserva) =>
    `Hola ${r.cliente_nombre}, te escribimos de ${nombreNegocio} por tu reserva del ${fechaLarga(r.fecha)} a las ${horaCorta(r.hora)} para ${r.personas} ${r.personas === 1 ? "persona" : "personas"}. ¿Nos confirmas tu asistencia?`;

  const cargando = semanaCargada !== lunes;
  const visibles = cargando ? [] : reservas;
  const delDia = visibles.filter((r) => r.fecha === fecha);
  const esperadas = delDia.filter(estaVigente);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reservas</h1>
          <p className="text-sm text-muted-foreground">Agenda de clientes y mesas</p>
        </div>
        <Button size="sm" onClick={() => setEnEdicion(null)} className="gap-1.5 self-start sm:self-auto">
          <Plus className="h-4 w-4" />
          Nueva Reserva
        </Button>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Semana anterior" onClick={() => setFecha(sumarDias(fecha, -7))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" aria-label="Semana siguiente" onClick={() => setFecha(sumarDias(fecha, 7))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setFecha(hoy)} disabled={fecha === hoy}>
            Hoy
          </Button>
          <Input
            type="date"
            aria-label="Ir a una fecha"
            value={fecha}
            onChange={(e) => e.target.value && setFecha(e.target.value)}
            className="w-auto"
          />
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {dias.map((d) => {
            const cantidad = visibles.filter((r) => r.fecha === d && estaVigente(r)).length;
            const elegido = d === fecha;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={elegido}
                aria-label={`${fechaLarga(d)}, ${cantidad} reservas`}
                onClick={() => setFecha(d)}
                className={cn(
                  "rounded-lg border py-2 text-center transition-colors",
                  elegido
                    ? "bg-primary text-primary-foreground border-primary"
                    : d === hoy
                      ? "border-primary bg-card hover:bg-muted"
                      : "border-border bg-card hover:bg-muted"
                )}
              >
                <span className="block text-[11px] capitalize">
                  {deFecha(d).toLocaleDateString("es-CL", { weekday: "short" }).replace(".", "")}
                </span>
                <span className="block text-lg font-bold leading-tight">{Number(d.slice(8))}</span>
                <span className="block text-[11px] font-semibold h-4">{cantidad > 0 ? cantidad : ""}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold first-letter:uppercase">{fechaLarga(fecha)}</h2>
        {esperadas.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {esperadas.length} por llegar · {esperadas.reduce((a, r) => a + r.personas, 0)} personas
          </p>
        )}
      </div>

      {cargando ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : errorCarga ? (
        <Card className="text-center py-12 border-dashed">
          <CardContent className="space-y-3">
            <h3 className="font-bold">No se pudieron cargar las reservas</h3>
            <p className="text-xs text-muted-foreground">{errorCarga}</p>
            <Button size="sm" variant="outline" onClick={recargar}>
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : delDia.length === 0 ? (
        <Card className="text-center py-12 border-dashed">
          <CardContent className="space-y-3">
            <CalendarDays className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <h3 className="font-bold">No hay reservas este día</h3>
            {fecha >= hoy && (
              <Button size="sm" variant="outline" onClick={() => setEnEdicion(null)}>
                Agregar una reserva
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {delDia.map((r) => {
            const estado = ESTADOS[r.estado] ?? { nombre: r.estado, color: "bg-muted text-muted-foreground" };
            const mesa = mesas.find((m) => m.id === r.mesa_id);
            const ocupado = cambiandoId === r.id;
            return (
              <li
                key={r.id}
                data-reserva={r.id}
                className={cn(
                  "rounded-xl border border-border bg-card p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3",
                  r.estado === "cancelada" && "opacity-60"
                )}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <span className="text-xl font-black tabular-nums">{horaCorta(r.hora)}</span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold break-words min-w-0">{r.cliente_nombre}</span>
                      <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full", estado.color)}>
                        {estado.nombre}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {r.personas}
                      </span>
                      <span>{mesa ? `Mesa ${mesa.numero}` : "Sin mesa"}</span>
                      {r.cliente_telefono && <span>{r.cliente_telefono}</span>}
                    </p>
                    {r.notas && <p className="text-sm break-words">{r.notas}</p>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ocupado && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                  {r.estado === "pendiente" && (
                    <Button size="sm" variant="outline" disabled={ocupado} onClick={() => cambiarEstado(r, "confirmada")}>
                      <Check className="h-4 w-4" />
                      Confirmar
                    </Button>
                  )}
                  {estaVigente(r) && r.fecha === hoy && (
                    <Button size="sm" disabled={ocupado} onClick={() => cambiarEstado(r, "completada")}>
                      <UserCheck className="h-4 w-4" />
                      Llegó
                    </Button>
                  )}
                  {estaVigente(r) && r.cliente_telefono && (
                    <Button asChild size="icon" variant="ghost">
                      <a
                        href={enlaceWhatsApp(r.cliente_telefono, mensaje(r))}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Escribir a ${r.cliente_nombre} por WhatsApp`}
                      >
                        <MessageCircle className="h-4 w-4 text-emerald-600" />
                      </a>
                    </Button>
                  )}
                  {estaVigente(r) && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={ocupado}
                        aria-label={`Editar reserva de ${r.cliente_nombre}`}
                        onClick={() => setEnEdicion(r)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={ocupado}
                        aria-label={`Cancelar reserva de ${r.cliente_nombre}`}
                        onClick={() => cancelar(r)}
                        className="text-destructive hover:text-destructive"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                  {(r.estado === "cancelada" || r.estado === "completada") && r.fecha >= hoy && (
                    <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => cambiarEstado(r, "pendiente")}>
                      <RotateCcw className="h-4 w-4" />
                      Reabrir
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {enEdicion !== undefined && (
        <ReservaDialog
          negocioId={negocioId}
          reserva={enEdicion}
          fechaInicial={fecha}
          mesas={mesas}
          areas={areas}
          alCerrar={() => setEnEdicion(undefined)}
          alGuardar={(dia) => {
            setEnEdicion(undefined);
            setFecha(dia);
            recargar();
          }}
        />
      )}
    </div>
  );
}
