"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, ChefHat, Flame, Loader2, Martini, Minimize2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ESTACIONES,
  NOMBRE_ESTACION,
  resumenPreparacion,
  type Estacion,
  type IdsEstaciones,
  type ItemPreparacion,
} from "@/lib/estaciones";

export interface PedidoKds extends ItemPreparacion {
  id: string;
  comanda_id: string;
  nombre: string;
  qty: number;
  notas: string | null;
  created_at: string;
  mesa_numero?: string;
  comanda_notas?: string | null;
}

interface Props {
  estacion: Estacion;
  onEstacion: (e: Estacion) => void;
  porHacer: (e: Estacion) => number;
  pendientes: PedidoKds[];
  enPreparacion: PedidoKds[];
  listos: PedidoKds[];
  /** Todos los productos de las comandas abiertas, para el avance por estación */
  todos: PedidoKds[];
  ids: IdsEstaciones | null;
  aviso: string | null;
  enLinea: boolean;
  actualizandoId: string | null;
  onCambiar: (id: string, nuevo: string, anterior: string) => void;
  onActualizar: () => void;
  onSalir: () => void;
}

// Todo se mide en "em": al cambiar la letra del tablero, crece o se achica completo
const LETRA_MAXIMA = 32;
const LETRA_MINIMA = 6;
const ANCHO_TARJETA = 14;

/** Reparte las columnas disponibles entre los tres estados, según cuántos pedidos tiene cada uno. */
function repartirColumnas(total: number, cantidades: number[]) {
  const columnas = cantidades.map(() => 1);
  for (let libres = total - cantidades.length; libres > 0; libres--) {
    let mayor = -1;
    cantidades.forEach((n, i) => {
      if (columnas[i] < n && (mayor < 0 || n / columnas[i] > cantidades[mayor] / columnas[mayor])) mayor = i;
    });
    if (mayor < 0) break;
    columnas[mayor]++;
  }
  return columnas;
}

/** Busca la letra más grande con la que caben todos los pedidos, lado a lado o apilados. */
function ajustar(tablero: HTMLElement) {
  const secciones = Array.from(tablero.children) as HTMLElement[];
  const cantidades = secciones.map((s) => Number(s.dataset.cantidad));
  const ancho = tablero.clientWidth;
  const alto = tablero.clientHeight;
  if (!secciones.length || !ancho || !alto) return;

  const aplicar = (letra: number, apilado: boolean) => {
    const caben = Math.floor(ancho / (ANCHO_TARJETA * letra));
    if (caben < (apilado ? 1 : secciones.length)) return false;
    const columnas = apilado
      ? cantidades.map((n) => Math.max(1, Math.min(caben, n)))
      : repartirColumnas(caben, cantidades);
    tablero.style.fontSize = `${letra}px`;
    tablero.style.flexDirection = apilado ? "column" : "row";
    secciones.forEach((s, i) => {
      s.style.flex = apilado ? "0 0 auto" : `${columnas[i]} 1 0`;
      s.style.width = apilado ? "100%" : "auto";
      (s.lastElementChild as HTMLElement).style.columnCount = String(columnas[i]);
    });
    const altos = secciones.map((s) => s.getBoundingClientRect().height);
    const usado = apilado ? altos.reduce((a, b) => a + b, 0) : Math.max(...altos);
    return usado <= alto;
  };

  tablero.style.overflowY = "hidden";
  for (let letra = LETRA_MAXIMA; letra >= LETRA_MINIMA; letra -= letra > 14 ? 1 : 0.5) {
    if (aplicar(letra, false) || aplicar(letra, true)) return;
  }
  // Ni con la letra mínima caben: mejor deslizar que esconder un pedido
  tablero.style.overflowY = "auto";
}

export function PantallaCompleta({
  estacion,
  onEstacion,
  porHacer,
  pendientes,
  enPreparacion,
  listos,
  todos,
  ids,
  aviso,
  enLinea,
  actualizandoId,
  onCambiar,
  onActualizar,
  onSalir,
}: Props) {
  const tableroRef = useRef<HTMLDivElement>(null);
  const salirRef = useRef(onSalir);

  useEffect(() => {
    salirRef.current = onSalir;
  });

  // Tras cada cambio de pedidos, antes de pintar
  useLayoutEffect(() => {
    if (tableroRef.current) ajustar(tableroRef.current);
  });

  useEffect(() => {
    const alRedimensionar = () => tableroRef.current && ajustar(tableroRef.current);
    const alCambiarPantalla = () => {
      if (!document.fullscreenElement) salirRef.current();
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") salirRef.current();
    };
    window.addEventListener("resize", alRedimensionar);
    document.addEventListener("fullscreenchange", alCambiarPantalla);
    document.addEventListener("keydown", alTeclear);

    // Evita que el equipo se apague mientras muestra pedidos (donde el navegador lo permite)
    let bloqueo: WakeLockSentinel | undefined;
    let vigente = true;
    const mantenerEncendida = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const nuevo = await navigator.wakeLock?.request("screen");
        if (vigente) bloqueo = nuevo;
        else nuevo?.release();
      } catch {}
    };
    mantenerEncendida();
    document.addEventListener("visibilitychange", mantenerEncendida);

    const scrollPrevio = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";

    return () => {
      vigente = false;
      window.removeEventListener("resize", alRedimensionar);
      document.removeEventListener("fullscreenchange", alCambiarPantalla);
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("visibilitychange", mantenerEncendida);
      bloqueo?.release().catch(() => {});
      document.documentElement.style.overflow = scrollPrevio;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const columnas = [
    {
      titulo: "Pendientes",
      items: pendientes,
      Icono: AlertCircle,
      cabecera: "bg-destructive text-destructive-foreground",
      borde: "border-l-destructive",
      boton: "bg-amber-500 text-white",
      accion: "Empezar",
      de: "pendiente",
      a: "preparando",
    },
    {
      titulo: "En preparación",
      items: enPreparacion,
      Icono: Flame,
      cabecera: "bg-amber-500 text-white",
      borde: "border-l-amber-500",
      boton: "bg-emerald-600 text-white",
      accion: "¡Listo!",
      de: "preparando",
      a: "listo",
    },
    {
      titulo: "Listos",
      items: listos,
      Icono: CheckCircle2,
      cabecera: "bg-emerald-600 text-white",
      borde: "border-l-emerald-500",
      boton: "bg-muted text-foreground border border-border",
      accion: "Despachar",
      de: "listo",
      a: "entregado",
    },
  ];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pedidos de ${NOMBRE_ESTACION[estacion]} en pantalla completa`}
      className="fixed inset-0 z-[100] h-dvh bg-background text-foreground flex flex-col"
    >
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-border shrink-0">
        {ESTACIONES.map((e) => {
          const Icono = e === "bar" ? Martini : ChefHat;
          const cantidad = porHacer(e);
          return (
            <button
              key={e}
              type="button"
              aria-pressed={estacion === e}
              onClick={() => onEstacion(e)}
              className={cn(
                "h-9 px-3 rounded-lg text-sm font-bold flex items-center gap-1.5",
                estacion === e ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              )}
            >
              <Icono className="h-4 w-4" />
              {NOMBRE_ESTACION[e]}
              {cantidad > 0 && <span className="tabular-nums">({cantidad})</span>}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onActualizar}
          aria-label="Actualizar"
          className="ml-auto h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onSalir}
          className="h-9 px-3 rounded-lg text-sm font-semibold flex items-center gap-1.5 border border-border hover:bg-muted"
        >
          <Minimize2 className="h-4 w-4" />
          Salir
        </button>
      </div>

      {!enLinea && (
        <p role="alert" className="shrink-0 bg-destructive px-3 py-1.5 text-center font-bold text-destructive-foreground">
          Sin conexión: puede haber pedidos nuevos que no se ven aquí. Reintentando...
        </p>
      )}

      {aviso ? (
        <div className="flex-1 flex items-center justify-center p-6 text-center text-2xl font-bold text-muted-foreground">
          {aviso}
        </div>
      ) : (
        <div ref={tableroRef} className="flex-1 min-h-0 flex items-start overflow-x-hidden">
          {columnas.map(({ titulo, items, Icono, cabecera, borde, boton, accion, de, a }) => (
            <section key={titulo} data-cantidad={items.length} className="min-w-0 p-[0.3em]">
              <h2
                className={cn(
                  "flex items-center justify-between gap-[0.4em] rounded-[0.4em] px-[0.6em] py-[0.2em] mb-[0.4em] font-bold leading-tight",
                  cabecera
                )}
              >
                <span className="flex items-center gap-[0.4em]">
                  <Icono className="h-[1em] w-[1em]" />
                  {titulo}
                </span>
                {items.length}
              </h2>
              <div className="gap-[0.4em]">
                {items.map((item) => {
                  const avance = resumenPreparacion(
                    todos.filter((i) => i.comanda_id === item.comanda_id),
                    ids
                  );
                  const ocupado = actualizandoId === item.id;
                  return (
                    <article
                      key={item.id}
                      data-pedido={item.id}
                      className={cn(
                        "break-inside-avoid mb-[0.4em] rounded-[0.4em] border border-border border-l-[0.3em] bg-card p-[0.4em] leading-tight",
                        borde
                      )}
                    >
                      <div className="flex items-center justify-between gap-[0.4em]">
                        <span className="font-bold">
                          {item.mesa_numero === "Para Llevar" ? item.mesa_numero : `Mesa ${item.mesa_numero}`}
                        </span>
                        <span className="text-[0.75em] text-muted-foreground whitespace-nowrap">
                          #{item.comanda_id.slice(0, 6).toUpperCase()} ·{" "}
                          {new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      <div className="flex items-end justify-between gap-[0.4em] mt-[0.2em]">
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <p className="font-black">
                            {item.qty}× {item.nombre}
                          </p>
                          {item.notas && (
                            <p className="text-[0.85em] font-semibold text-amber-700 dark:text-amber-400">
                              ⚠️ {item.notas}
                            </p>
                          )}
                          {item.comanda_notas && (
                            <p className="text-[0.75em] text-muted-foreground">Pedido: {item.comanda_notas}</p>
                          )}
                          {avance.estaciones.length > 1 && (
                            <p className="text-[0.75em] text-muted-foreground">
                              {avance.estaciones
                                .map((e) => `${NOMBRE_ESTACION[e.estacion]} ${e.listos}/${e.total}`)
                                .join(" · ")}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => onCambiar(item.id, a, item.estado || de)}
                          className={cn(
                            "shrink-0 rounded-[0.4em] px-[0.6em] py-[0.35em] text-[0.8em] font-bold disabled:opacity-60",
                            boton
                          )}
                        >
                          {ocupado ? <Loader2 className="h-[1em] w-[1em] animate-spin" /> : accion}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}
