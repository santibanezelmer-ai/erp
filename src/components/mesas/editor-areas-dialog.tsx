"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Area = Database["public"]["Tables"]["areas"]["Row"];
type Mesa = Database["public"]["Tables"]["mesas"]["Row"];

interface Props {
  negocioId: string;
  areas: Area[];
  mesas: Mesa[];
  alCerrar: () => void;
  alCambiar: () => void;
  alEliminar: (areaId: string) => void;
}

type Vista = { tipo: "lista" } | { tipo: "editar" | "eliminar"; area: Area };

export function EditorAreasDialog({ negocioId, areas, mesas, alCerrar, alCambiar, alEliminar }: Props) {
  const [vista, setVista] = useState<Vista>({ tipo: "lista" });
  const [nombre, setNombre] = useState("");
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [destino, setDestino] = useState("");
  const [guardando, setGuardando] = useState(false);

  const mesasDe = (areaId: string) => mesas.filter((m) => m.area_id === areaId);
  const nombreDeArea = (id: string | null) => areas.find((a) => a.id === id)?.nombre;

  const editar = (area: Area) => {
    setNombre(area.nombre);
    setElegidas(new Set(mesasDe(area.id).map((m) => m.id)));
    setVista({ tipo: "editar", area });
  };

  const pedirEliminar = (area: Area) => {
    setDestino(areas.find((a) => a.id !== area.id)?.id ?? "");
    setVista({ tipo: "eliminar", area });
  };

  const alternar = (id: string) =>
    setElegidas((previas) => {
      const nuevas = new Set(previas);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });

  const moverMesas = async (ids: string[], areaId: string | null) => {
    if (ids.length === 0) return;
    const { data, error } = await createClient()
      .from("mesas")
      .update({ area_id: areaId })
      .eq("negocio_id", negocioId)
      .in("id", ids)
      .select("id");
    if (error) throw error;
    if (data.length !== ids.length) {
      throw new Error("No se pudieron mover todas las mesas. Revisa tus permisos.");
    }
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const limpio = nombre.trim();
    if (vista.tipo !== "editar" || !limpio) return;
    const { area } = vista;
    if (areas.some((a) => a.id !== area.id && a.nombre.trim().toLowerCase() === limpio.toLowerCase())) {
      toast.error(`Ya existe un área llamada ${limpio}`);
      return;
    }

    setGuardando(true);
    try {
      if (limpio !== area.nombre) {
        const { data, error } = await createClient()
          .from("areas")
          .update({ nombre: limpio })
          .eq("negocio_id", negocioId)
          .eq("id", area.id)
          .select("id");
        if (error) throw error;
        if (!data.length) throw new Error("El área no se pudo actualizar. Revisa tus permisos.");
      }
      await moverMesas(
        mesas.filter((m) => elegidas.has(m.id) && m.area_id !== area.id).map((m) => m.id),
        area.id
      );
      await moverMesas(
        mesasDe(area.id).filter((m) => !elegidas.has(m.id)).map((m) => m.id),
        null
      );
      toast.success("Área actualizada");
      setVista({ tipo: "lista" });
    } catch (err: any) {
      toast.error(err.message || "Error al actualizar el área");
    } finally {
      setGuardando(false);
      alCambiar();
    }
  };

  const eliminar = async () => {
    if (vista.tipo !== "eliminar") return;
    const { area } = vista;
    setGuardando(true);
    try {
      // Primero las mesas, para que ninguna quede apuntando a un área que ya no existe
      await moverMesas(mesasDe(area.id).map((m) => m.id), destino || null);
      const { data, error } = await createClient()
        .from("areas")
        .delete()
        .eq("negocio_id", negocioId)
        .eq("id", area.id)
        .select("id");
      if (error?.code === "23503") {
        throw new Error("Esta área tiene registros asociados y no se puede eliminar. Puedes cambiarle el nombre.");
      }
      if (error) throw error;
      if (!data.length) throw new Error("El área no se pudo eliminar. Revisa tus permisos.");
      toast.success(`Área ${area.nombre} eliminada`);
      alEliminar(area.id);
      setVista({ tipo: "lista" });
    } catch (err: any) {
      toast.error(err.message || "Error al eliminar el área");
    } finally {
      setGuardando(false);
      alCambiar();
    }
  };

  const volver = (
    <Button type="button" variant="outline" onClick={() => setVista({ tipo: "lista" })} disabled={guardando}>
      Volver
    </Button>
  );

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && !guardando && alCerrar()}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        {vista.tipo === "lista" && (
          <>
            <DialogHeader>
              <DialogTitle>Editar Áreas</DialogTitle>
              <DialogDescription>Cambia el nombre, elige sus mesas o elimina un área.</DialogDescription>
            </DialogHeader>
            {areas.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Aún no hay áreas creadas.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {areas.map((a) => {
                  const cantidad = mesasDe(a.id).length;
                  return (
                    <li key={a.id} className="flex items-center gap-1 p-2 pl-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{a.nombre}</p>
                        <p className="text-xs text-muted-foreground">
                          {cantidad} {cantidad === 1 ? "mesa" : "mesas"}
                        </p>
                      </div>
                      <Button variant="ghost" size="icon" aria-label={`Editar ${a.nombre}`} onClick={() => editar(a)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Eliminar ${a.nombre}`}
                        onClick={() => pedirEliminar(a)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {vista.tipo === "editar" && (
          <form onSubmit={guardar} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Editar {vista.area.nombre}</DialogTitle>
              <DialogDescription>Toca una mesa para agregarla o quitarla de esta área.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="ea-nom">Nombre del Área</Label>
              <Input
                id="ea-nom"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
                disabled={guardando}
              />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Mesas ({elegidas.size})</p>
              <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto">
                {mesas.map((m) => {
                  const elegida = elegidas.has(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={elegida}
                      onClick={() => alternar(m.id)}
                      disabled={guardando}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-left transition-colors",
                        elegida
                          ? "bg-primary text-primary-foreground border-primary"
                          : "border-border hover:bg-muted"
                      )}
                    >
                      <span className="block text-sm font-semibold truncate">Mesa {m.numero}</span>
                      <span className="block text-[11px] opacity-75 truncate">
                        {elegida ? "En esta área" : m.area_id === vista.area.id ? "Se quitará" : nombreDeArea(m.area_id) || "Sin área"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              {volver}
              <Button type="submit" disabled={guardando || !nombre.trim()}>
                {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar
              </Button>
            </DialogFooter>
          </form>
        )}

        {vista.tipo === "eliminar" && (
          <>
            <DialogHeader>
              <DialogTitle>¿Eliminar {vista.area.nombre}?</DialogTitle>
              <DialogDescription>
                {mesasDe(vista.area.id).length > 0
                  ? "Sus mesas no se borran: elige a qué área pasan."
                  : "No tiene mesas asignadas."}
              </DialogDescription>
            </DialogHeader>
            {mesasDe(vista.area.id).length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="ea-dest">Mover {mesasDe(vista.area.id).length} mesa(s) a</Label>
                <select
                  id="ea-dest"
                  value={destino}
                  onChange={(e) => setDestino(e.target.value)}
                  disabled={guardando}
                  className="w-full text-sm rounded-lg border border-border bg-background p-2 text-foreground"
                >
                  {areas
                    .filter((a) => a.id !== vista.area.id)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nombre}
                      </option>
                    ))}
                  <option value="">Sin área</option>
                </select>
              </div>
            )}
            <DialogFooter>
              {volver}
              <Button variant="destructive" onClick={eliminar} disabled={guardando}>
                {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
                Eliminar Área
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
