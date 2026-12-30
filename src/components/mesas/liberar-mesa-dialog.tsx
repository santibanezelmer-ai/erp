"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/format";
import { cuentasDeMesa, liberarMesa, type CuentaPendiente } from "@/lib/mesas";

const mensajeDe = (err: unknown, alterno: string) =>
  (err as { message?: string } | null)?.message || alterno;

/** Confirma la liberación de una mesa o, si tiene cuentas abiertas, lleva a cobrarlas. */
export function LiberarMesaDialog({
  mesa,
  negocioId,
  alCerrar,
  alLiberar,
}: {
  mesa: { id: string; numero: string };
  negocioId: string;
  alCerrar: () => void;
  alLiberar: (mesaId: string) => void;
}) {
  // null = todavía consultando
  const [pendientes, setPendientes] = useState<CuentaPendiente[] | null>(null);
  const [liberando, setLiberando] = useState(false);

  useEffect(() => {
    let vigente = true;
    cuentasDeMesa(createClient(), negocioId, mesa.id)
      .then((c) => vigente && setPendientes(c.pendientes))
      .catch((err) => {
        if (!vigente) return;
        toast.error(mensajeDe(err, "No se pudieron revisar los pedidos de la mesa"));
        alCerrar();
      });
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [negocioId, mesa.id]);

  const confirmar = async () => {
    setLiberando(true);
    try {
      const faltan = await liberarMesa(createClient(), negocioId, mesa.id);
      if (faltan.length > 0) {
        setPendientes(faltan);
        return;
      }
      toast.success(`Mesa ${mesa.numero} disponible`);
      alLiberar(mesa.id);
      alCerrar();
    } catch (err) {
      toast.error(mensajeDe(err, "No se pudo liberar la mesa"));
    } finally {
      setLiberando(false);
    }
  };

  const conPedidos = !!pendientes?.length;

  return (
    <Dialog open onOpenChange={(v) => !v && !liberando && alCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            {conPedidos && <AlertTriangle className="h-5 w-5 text-amber-600" />}
            {conPedidos
              ? `La Mesa ${mesa.numero} tiene pedidos sin cobrar`
              : `¿Liberar la Mesa ${mesa.numero}?`}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {pendientes === null
              ? "Revisando si tiene pedidos pendientes..."
              : conPedidos
              ? "Antes de liberarla debes cobrar estos pedidos. ¿Quieres ir a cobrar ahora?"
              : "No tiene pedidos por cobrar. Quedará disponible para nuevos clientes."}
          </DialogDescription>
        </DialogHeader>

        {pendientes === null && (
          <div className="flex justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        )}

        {conPedidos && (
          <ul className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            {pendientes.map((c) => (
              <li key={c.id} className="flex justify-between gap-3">
                <span>
                  Comanda #{c.id.slice(0, 6).toUpperCase()} · {c.productos}{" "}
                  {c.productos === 1 ? "producto" : "productos"}
                </span>
                <strong>{formatMoney(c.total)}</strong>
              </li>
            ))}
          </ul>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" onClick={alCerrar} disabled={liberando}>
            Cancelar
          </Button>
          {conPedidos ? (
            <Button asChild size="sm" className="gap-1.5 font-bold">
              <Link href={`/comandas?mesa=${mesa.id}&cobrar=1`}>
                <CreditCard className="h-4 w-4" />
                Ir a cobrar
              </Link>
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={confirmar}
              disabled={pendientes === null || liberando}
              className="gap-1.5 font-bold"
            >
              {liberando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Liberar mesa
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
