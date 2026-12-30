"use client";

import { useEffect, useState } from "react";
import { Bluetooth, CheckCircle2, Copy, Loader2, Printer, Wifi } from "lucide-react";
import { toast } from "sonner";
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
import { cn } from "@/lib/utils";
import {
  alPedirConfigImpresion,
  guardarImpresoraAndroid,
  impresoraAndroid,
  marcarImpresionDirecta,
  modoImpresion,
  puenteAndroidDisponible,
  type ImpresoraAndroid,
  type ModoImpresion,
} from "@/lib/impresion";
import { imprimirTicketTermico } from "@/lib/ticket";

const imprimirPrueba = () =>
  imprimirTicketTermico(
    {
      negocioNombre: "Operix ERP",
      folio: "PRUEBA",
      items: [{ nombre: "Prueba de impresión", qty: 1, precio: 1000, subtotal: 1000 }],
      subtotal: 1000,
      total: 1000,
      metodoPago: "Prueba",
      mensajePie: "Si lees esto completo, la impresora está lista",
    },
    58
  );

/** Comando que abre Operix en una ventana que imprime sin preguntar, según el sistema. */
function comandoAccesoDirecto(navegador: "chrome" | "msedge"): string {
  const url = `${window.location.origin}/impresion-directa`;
  if (/Mac/i.test(navigator.userAgent)) {
    const app = navegador === "chrome" ? "Google Chrome" : "Microsoft Edge";
    return `open -na "${app}" --args --kiosk-printing --user-data-dir="$HOME/OperixCaja" --app=${url}`;
  }
  if (/Linux|CrOS/i.test(navigator.userAgent)) {
    const app = navegador === "chrome" ? "google-chrome" : "microsoft-edge";
    return `${app} --kiosk-printing --user-data-dir="$HOME/OperixCaja" --app=${url}`;
  }
  return `cmd /c start "" ${navegador} --kiosk-printing --user-data-dir="%LOCALAPPDATA%\\OperixCaja" --app=${url}`;
}

/** Se monta una vez en el panel y se abre con abrirConfigImpresion(). */
export function ConfigImpresion() {
  const [abierto, setAbierto] = useState(false);
  const [modo, setModo] = useState<ModoImpresion>("navegador");

  useEffect(
    () =>
      alPedirConfigImpresion(() => {
        setModo(modoImpresion());
        setAbierto(true);
      }),
    []
  );

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Printer className="h-5 w-5 text-primary" />
            Impresión directa de tickets
          </DialogTitle>
          <DialogDescription className="text-xs">
            La configuración vale solo para este equipo.
          </DialogDescription>
        </DialogHeader>
        {modo === "android" ? (
          <ConfigAndroid alGuardar={() => setAbierto(false)} />
        ) : (
          <ConfigNavegador
            activa={modo === "directa"}
            alDesactivar={() => {
              marcarImpresionDirecta(false);
              setModo("navegador");
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ConfigNavegador({ activa, alDesactivar }: { activa: boolean; alDesactivar: () => void }) {
  const [navegador, setNavegador] = useState<"chrome" | "msedge">(() =>
    /Edg\//.test(navigator.userAgent) ? "msedge" : "chrome"
  );

  if (activa) {
    return (
      <div className="space-y-4 text-sm">
        <p className="flex gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>
            Esta ventana imprime sin preguntar en la <strong>impresora predeterminada</strong> del
            equipo. Eso incluye etiquetas, reportes y cualquier otra cosa que imprimas desde aquí.
          </span>
        </p>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" onClick={alDesactivar}>
            Desactivar aquí
          </Button>
          <Button size="sm" onClick={imprimirPrueba} className="gap-1.5">
            <Printer className="h-4 w-4" />
            Imprimir prueba
          </Button>
        </DialogFooter>
      </div>
    );
  }

  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return (
      <p className="text-sm">
        El navegador del celular o tablet siempre pide confirmar la impresión y no se puede evitar. En
        Android, usa la <strong>app de Operix</strong> para imprimir directo por Bluetooth o Wi-Fi. En
        iPhone y iPad no está disponible.
      </p>
    );
  }

  const comando = comandoAccesoDirecto(navegador);
  const esWindows = /Windows/i.test(navigator.userAgent);

  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">
        Ninguna página web puede saltarse la ventana de impresión por sí sola. Chrome y Edge lo permiten
        si Operix se abre con un acceso directo especial.
      </p>
      <ol className="list-decimal space-y-3 pl-5">
        <li>
          Deja la impresora de tickets como <strong>predeterminada</strong> del equipo.
          {esWindows &&
            " En Windows: Configuración → Impresoras, y apaga «Permitir que Windows administre mi impresora predeterminada»."}
        </li>
        <li>
          {esWindows
            ? "En el escritorio, clic derecho → Nuevo → Acceso directo, y pega esto:"
            : "Ejecuta esto en la terminal:"}
          <div className="mt-2 flex gap-2">
            {(["chrome", "msedge"] as const).map((n) => (
              <Button
                key={n}
                type="button"
                size="sm"
                variant={navegador === n ? "default" : "outline"}
                aria-pressed={navegador === n}
                onClick={() => setNavegador(n)}
                className="h-8 text-xs"
              >
                {n === "chrome" ? "Chrome" : "Edge"}
              </Button>
            ))}
          </div>
          <code className="mt-2 block break-all rounded-lg border bg-muted p-3 text-xs">{comando}</code>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2 gap-1.5"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(comando);
                toast.success("Copiado");
              } catch {
                toast.error("No se pudo copiar. Selecciona el texto y cópialo a mano.");
              }
            }}
          >
            <Copy className="h-3.5 w-3.5" />
            Copiar
          </Button>
        </li>
        <li>Abre Operix desde ahí, inicia sesión y toca Imprimir 58mm. Debe salir sin ventanas.</li>
      </ol>
      <p className="text-xs text-muted-foreground">
        En esa ventana todo se imprime directo en la impresora de tickets. Para etiquetas o reportes, usa
        tu navegador normal.
      </p>
    </div>
  );
}

function ConfigAndroid({ alGuardar }: { alGuardar: () => void }) {
  const [actual] = useState(impresoraAndroid);
  const [tipo, setTipo] = useState<ImpresoraAndroid["tipo"]>(actual?.tipo ?? "bluetooth");
  const [equipos, setEquipos] = useState<{ name: string; address: string }[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [direccion, setDireccion] = useState(actual?.tipo === "bluetooth" ? actual.direccion : "");
  const [host, setHost] = useState(actual?.tipo === "red" ? actual.host : "");
  const [puerto, setPuerto] = useState(actual?.tipo === "red" ? String(actual.puerto) : "9100");

  if (!puenteAndroidDisponible()) {
    return (
      <p className="text-sm">
        Esta versión de la app no incluye la impresión directa. Instala la versión más reciente de la app
        de Operix.
      </p>
    );
  }

  const buscar = async () => {
    setBuscando(true);
    try {
      const { listBondedBluetoothClassicPrinters } = await import("@/lib/capacitor/native-bridge");
      setEquipos(await listBondedBluetoothClassicPrinters());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo consultar el Bluetooth");
    } finally {
      setBuscando(false);
    }
  };

  const elegida: ImpresoraAndroid | null =
    tipo === "bluetooth"
      ? direccion
        ? {
            tipo,
            direccion,
            nombre:
              equipos?.find((e) => e.address === direccion)?.name ??
              (actual?.tipo === "bluetooth" ? actual.nombre : "Impresora"),
          }
        : null
      : host.trim() && Number(puerto) > 0 && Number(puerto) < 65536
      ? { tipo, host: host.trim(), puerto: Number(puerto) }
      : null;

  const lista =
    equipos ??
    (actual?.tipo === "bluetooth" ? [{ name: actual.nombre, address: actual.direccion }] : []);

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-2">
        {(["bluetooth", "red"] as const).map((t) => (
          <Button
            key={t}
            type="button"
            variant={tipo === t ? "default" : "outline"}
            aria-pressed={tipo === t}
            onClick={() => setTipo(t)}
            className="gap-1.5"
          >
            {t === "bluetooth" ? <Bluetooth className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
            {t === "bluetooth" ? "Bluetooth" : "Wi-Fi / red"}
          </Button>
        ))}
      </div>

      {tipo === "bluetooth" ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Primero vincula la impresora en los ajustes de Bluetooth de Android.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={buscar} disabled={buscando}>
            {buscando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Ver equipos vinculados
          </Button>
          {equipos?.length === 0 && <p className="text-xs">No hay equipos Bluetooth vinculados.</p>}
          {lista.map((e) => (
            <button
              key={e.address}
              type="button"
              aria-pressed={direccion === e.address}
              onClick={() => setDireccion(e.address)}
              className={cn(
                "w-full rounded-lg border p-3 text-left",
                direccion === e.address ? "border-primary bg-primary/10" : "border-border"
              )}
            >
              <span className="block font-semibold">{e.name}</span>
              <span className="text-xs text-muted-foreground">{e.address}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="imp-host">Dirección IP</Label>
            <Input
              id="imp-host"
              inputMode="decimal"
              placeholder="192.168.1.50"
              value={host}
              onChange={(e) => setHost(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="imp-puerto">Puerto</Label>
            <Input
              id="imp-puerto"
              inputMode="numeric"
              value={puerto}
              onChange={(e) => setPuerto(e.target.value)}
            />
          </div>
        </div>
      )}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button
          variant="outline"
          size="sm"
          disabled={!elegida}
          onClick={() => {
            guardarImpresoraAndroid(elegida!);
            imprimirPrueba();
          }}
        >
          Guardar e imprimir prueba
        </Button>
        <Button
          size="sm"
          disabled={!elegida}
          onClick={() => {
            guardarImpresoraAndroid(elegida!);
            toast.success("Impresora guardada en este equipo");
            alGuardar();
          }}
        >
          Guardar
        </Button>
      </DialogFooter>
    </div>
  );
}
