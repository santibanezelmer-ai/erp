import { CheckCircle2, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { NOMBRE_ESTACION, type ResumenPreparacion } from "@/lib/estaciones";

/** Avance de cada estación involucrada en una comanda, y si ya está completa. */
export function AvancePreparacion({
  resumen,
  className,
}: {
  resumen: ResumenPreparacion;
  className?: string;
}) {
  if (resumen.estaciones.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 text-[11px] font-semibold", className)}>
      {resumen.estaciones.map(({ estacion, total, listos }) => {
        const lista = listos === total;
        const Icono = lista ? CheckCircle2 : Clock;
        return (
          <span
            key={estacion}
            className={cn(
              "inline-flex items-center gap-1 rounded px-1.5 py-0.5",
              lista
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
            )}
          >
            <Icono className="h-3 w-3" />
            {NOMBRE_ESTACION[estacion]} {listos}/{total}
          </span>
        );
      })}
      {resumen.completa && (
        <span className="text-emerald-700 dark:text-emerald-400">Pedido completo</span>
      )}
    </div>
  );
}
