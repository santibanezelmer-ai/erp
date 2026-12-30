import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";

/**
 * Envío de tickets a la impresora. Hay tres entornos:
 *
 *  - "android": app de Operix. El ticket se envía en ESC/POS a la impresora guardada en el equipo.
 *  - "directa": Chrome/Edge abierto con --kiosk-printing. El navegador imprime en la impresora
 *    predeterminada del sistema sin mostrar su ventana.
 *  - "navegador": cualquier otro caso. Los navegadores no permiten que una página imprima sin
 *    confirmación, así que se muestra su ventana y se ofrece configurar la impresión directa.
 */
export type AnchoTicket = 58 | 80;
export type ModoImpresion = "android" | "directa" | "navegador";

export type ImpresoraAndroid =
  | { tipo: "bluetooth"; direccion: string; nombre: string }
  | { tipo: "red"; host: string; puerto: number };

const CLAVE_DIRECTA = "operix:impresion-directa";
const CLAVE_IMPRESORA = "operix:impresora-android";
const EVENTO_CONFIGURAR = "operix:configurar-impresion";

const leer = (clave: string): string | null => {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
};

export function modoImpresion(): ModoImpresion {
  if (Capacitor.isNativePlatform()) return "android";
  return leer(CLAVE_DIRECTA) === "1" ? "directa" : "navegador";
}

/**
 * Una página no puede saber si el navegador se abrió con --kiosk-printing. Por eso el acceso
 * directo usa un perfil propio que entra por /impresion-directa: solo ese perfil queda marcado.
 */
export function marcarImpresionDirecta(activa: boolean) {
  try {
    if (activa) localStorage.setItem(CLAVE_DIRECTA, "1");
    else localStorage.removeItem(CLAVE_DIRECTA);
  } catch {}
}

export function impresoraAndroid(): ImpresoraAndroid | null {
  try {
    return JSON.parse(leer(CLAVE_IMPRESORA) || "null");
  } catch {
    return null;
  }
}

export function guardarImpresoraAndroid(impresora: ImpresoraAndroid) {
  localStorage.setItem(CLAVE_IMPRESORA, JSON.stringify(impresora));
}

/** Las versiones antiguas de la app no incluyen el puente nativo de impresión. */
export const puenteAndroidDisponible = () => Capacitor.isPluginAvailable("OperixPrinter");

export const abrirConfigImpresion = () => window.dispatchEvent(new Event(EVENTO_CONFIGURAR));

export function alPedirConfigImpresion(fn: () => void): () => void {
  window.addEventListener(EVENTO_CONFIGURAR, fn);
  return () => window.removeEventListener(EVENTO_CONFIGURAR, fn);
}

const accionConfigurar = { label: "Configurar", onClick: abrirConfigImpresion };

let imprimiendo = false;

/** Imprime el HTML de un ticket. Devuelve true si se entregó a la impresora o al navegador. */
export async function imprimirHtml(html: string, ancho: AnchoTicket): Promise<boolean> {
  // Un doble toque no debe sacar dos tickets
  if (imprimiendo) return false;
  imprimiendo = true;
  try {
    const modo = modoImpresion();
    if (modo === "android") return await imprimirEnAndroid(html, ancho);

    if (modo === "navegador" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      // Los navegadores móviles no imprimen un marco oculto: necesitan una página propia
      return imprimirEnVentana(html, ancho);
    }

    const marco = await montarTicket(html, ancho);
    if (modo === "navegador") {
      fijarTamanoPapel(marco.contentDocument!, ancho);
    } else {
      // Sin ventana, el papel lo pone el controlador (p. ej. 58 x 210mm). Si se pide otro alto,
      // Chrome centra el ticket en esa hoja y agrega la fecha: queda papel en blanco arriba.
      marco.contentDocument!.getElementById("tamano-papel")!.textContent = "@page { margin: 0; }";
    }
    const inicio = performance.now();
    marco.contentWindow!.print();
    const demora = performance.now() - inicio;

    if (modo === "navegador") {
      toast.info("Para imprimir sin esta ventana, configura la impresión directa.", {
        id: "impresion-directa",
        action: accionConfigurar,
      });
    } else if (demora > 4000) {
      toast.warning("Si apareció la ventana de impresión, abre Operix desde su acceso directo.", {
        id: "impresion-directa",
        action: accionConfigurar,
      });
    }
    return true;
  } catch (err) {
    toast.error(err instanceof Error && err.message ? err.message : "No se pudo imprimir el ticket", {
      action: accionConfigurar,
    });
    return false;
  } finally {
    imprimiendo = false;
  }
}

// ── Navegador ───────────────────────────────────────────────────────────────

let marcoActual: HTMLIFrameElement | null = null;

/** Carga el ticket en un marco oculto (sin scripts), con logo y tipografías listos. */
async function montarTicket(html: string, ancho: AnchoTicket): Promise<HTMLIFrameElement> {
  marcoActual?.remove();
  const marco = document.createElement("iframe");
  marcoActual = marco;
  marco.setAttribute("sandbox", "allow-same-origin allow-modals");
  marco.setAttribute("aria-hidden", "true");
  marco.tabIndex = -1;
  marco.style.cssText = `position:fixed;left:-10000px;top:0;width:${ancho}mm;height:100mm;border:0;`;
  const cargado = new Promise<void>((listo) => {
    marco.onload = () => listo();
    // Un logo que no responde no debe impedir la impresión
    setTimeout(listo, 6000);
  });
  marco.srcdoc = html;
  document.body.appendChild(marco);
  await cargado;
  await marco.contentDocument?.fonts?.ready;
  if (!marco.contentDocument?.body?.childElementCount) throw new Error("No se pudo preparar el ticket");
  return marco;
}

/** "80mm auto" no es válido en @page: se fija el alto real del ticket en mm. */
function fijarTamanoPapel(doc: Document, ancho: AnchoTicket) {
  const altoMm = Math.ceil((doc.body.getBoundingClientRect().height * 25.4) / 96) + 2;
  // Nunca menor que el ancho, para que el navegador no gire la hoja
  doc.getElementById("tamano-papel")!.textContent =
    `@page { margin: 0; size: ${ancho}mm ${Math.max(altoMm, ancho + 1)}mm; }`;
}

function imprimirEnVentana(html: string, ancho: AnchoTicket): boolean {
  const ventana = window.open("", "_blank", "width=400,height=600");
  if (!ventana) {
    toast.error("Habilita las ventanas emergentes para imprimir desde este navegador.");
    return false;
  }
  ventana.document.open();
  ventana.document.write(html);
  ventana.document.close();
  setTimeout(() => {
    fijarTamanoPapel(ventana.document, ancho);
    ventana.onafterprint = () => ventana.close();
    ventana.print();
  }, 500);
  return true;
}

// ── App Android ─────────────────────────────────────────────────────────────

async function imprimirEnAndroid(html: string, ancho: AnchoTicket): Promise<boolean> {
  if (!puenteAndroidDisponible()) {
    throw new Error("Esta versión de la app no puede imprimir. Actualiza la app de Operix.");
  }
  const impresora = impresoraAndroid();
  if (!impresora) {
    abrirConfigImpresion();
    return false;
  }
  const marco = await montarTicket(await incrustarImagenes(html), ancho);
  const bytes = await ticketAEscPos(marco.contentDocument!, ancho);
  const { printEscPosOverBluetoothClassic, printEscPosOverLan } = await import(
    "./capacitor/native-bridge"
  );
  if (impresora.tipo === "bluetooth") {
    await printEscPosOverBluetoothClassic(impresora.direccion, bytes);
  } else {
    await printEscPosOverLan(impresora.host, bytes, impresora.puerto);
  }
  toast.success("Ticket enviado a la impresora");
  return true;
}

/** El lienzo solo admite imágenes incrustadas. Si el logo no se puede leer, se omite. */
async function incrustarImagenes(html: string): Promise<string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  await Promise.all(
    Array.from(doc.images).map(async (img) => {
      if (img.src.startsWith("data:")) return;
      try {
        const res = await fetch(img.src, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        img.src = await new Promise<string>((listo, falla) => {
          const lector = new FileReader();
          lector.onload = () => listo(lector.result as string);
          lector.onerror = falla;
          lector.readAsDataURL(blob);
        });
      } catch {
        img.remove();
      }
    })
  );
  return "<!DOCTYPE html>" + doc.documentElement.outerHTML;
}

const PUNTOS_POR_MM = 8; // 203 dpi, el estándar de las térmicas

/**
 * Convierte el ticket ya maquetado en una imagen ESC/POS (GS v 0). Se envía como imagen y no
 * como texto para conservar el mismo diseño que en el navegador.
 */
export async function ticketAEscPos(doc: Document, ancho: AnchoTicket): Promise<Uint8Array> {
  const anchoPx = ancho === 58 ? 384 : 576; // zona imprimible: 48mm o 72mm
  const escala = (PUNTOS_POR_MM * 25.4) / 96;
  const altoCss = Math.ceil(doc.body.getBoundingClientRect().height);
  const altoPx = Math.ceil(altoCss * escala);

  const xml = new XMLSerializer();
  const estilos = Array.from(doc.querySelectorAll("style")).map((e) => xml.serializeToString(e));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${anchoPx}" height="${altoPx}" ` +
    `viewBox="0 0 ${anchoPx / escala} ${altoPx / escala}">` +
    `<foreignObject width="100%" height="100%">${estilos.join("")}${xml.serializeToString(doc.body)}</foreignObject></svg>`;

  const imagen = new Image();
  imagen.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await imagen.decode();

  const lienzo = document.createElement("canvas");
  lienzo.width = anchoPx;
  lienzo.height = altoPx;
  const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, anchoPx, altoPx);
  ctx.drawImage(imagen, 0, 0);
  const { data } = ctx.getImageData(0, 0, anchoPx, altoPx);

  const gris = new Float32Array(anchoPx * altoPx);
  for (let i = 0; i < gris.length; i++) {
    gris[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  // El texto queda nítido con un corte fijo; el logo necesita trama para no perder los colores
  for (const img of Array.from(doc.images)) {
    const r = img.getBoundingClientRect();
    tramar(gris, anchoPx, altoPx, r.left * escala, r.top * escala, r.right * escala, r.bottom * escala);
  }
  return codificarRaster(gris, anchoPx, altoPx, ancho === 80);
}

/** Difusión de error (Floyd–Steinberg) dentro de un rectángulo. */
function tramar(
  gris: Float32Array,
  ancho: number,
  alto: number,
  izq: number,
  arriba: number,
  der: number,
  abajo: number
) {
  const x0 = Math.max(0, Math.floor(izq));
  const x1 = Math.min(ancho, Math.ceil(der));
  const y1 = Math.min(alto, Math.ceil(abajo));
  for (let y = Math.max(0, Math.floor(arriba)); y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * ancho + x;
      const nuevo = gris[i] < 128 ? 0 : 255;
      const error = gris[i] - nuevo;
      gris[i] = nuevo;
      if (x + 1 < x1) gris[i + 1] += (error * 7) / 16;
      if (y + 1 < y1) {
        if (x > x0) gris[i + ancho - 1] += (error * 3) / 16;
        gris[i + ancho] += (error * 5) / 16;
        if (x + 1 < x1) gris[i + ancho + 1] += error / 16;
      }
    }
  }
}

function codificarRaster(gris: Float32Array, ancho: number, alto: number, cortar: boolean): Uint8Array {
  const bytesFila = ancho / 8;
  const FILAS = 128; // en bloques, para no llenar la memoria de impresoras pequeñas
  const partes: number[] = [0x1b, 0x40]; // ESC @
  for (let y0 = 0; y0 < alto; y0 += FILAS) {
    const filas = Math.min(FILAS, alto - y0);
    partes.push(0x1d, 0x76, 0x30, 0, bytesFila & 0xff, bytesFila >> 8, filas & 0xff, filas >> 8);
    for (let y = y0; y < y0 + filas; y++) {
      for (let b = 0; b < bytesFila; b++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          if (gris[y * ancho + b * 8 + bit] < 150) byte |= 0x80 >> bit;
        }
        partes.push(byte);
      }
    }
  }
  partes.push(0x1b, 0x64, 4); // avanzar papel hasta pasar el borde de corte
  if (cortar) partes.push(0x1d, 0x56, 0x42, 0); // GS V: las de 58mm no tienen cortador
  return new Uint8Array(partes);
}
