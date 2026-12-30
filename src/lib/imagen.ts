const LADO_MAXIMO = 1600;
const PESO_SIN_CAMBIOS = 1024 * 1024;
const FORMATOS_WEB = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"];

/**
 * Reduce fotos pesadas (las de la cámara suelen pasar los 5 MB) y convierte a JPG los formatos
 * que no todos los navegadores muestran, como HEIC. Las imágenes livianas quedan intactas.
 */
export async function prepararFoto(archivo: File): Promise<File> {
  if (archivo.size <= PESO_SIN_CAMBIOS && FORMATOS_WEB.includes(archivo.type)) return archivo;

  const url = URL.createObjectURL(archivo);
  try {
    // <img> respeta la orientación con que se tomó la foto
    const img = new Image();
    img.src = url;
    await img.decode();

    const escala = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(img.naturalWidth * escala);
    lienzo.height = Math.round(img.naturalHeight * escala);
    const ctx = lienzo.getContext("2d")!;
    ctx.fillStyle = "#fff"; // JPG no admite transparencia
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);

    const jpg = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/jpeg", 0.85));
    return jpg ? new File([jpg], "foto.jpg", { type: "image/jpeg" }) : archivo;
  } catch {
    return archivo; // el navegador no pudo leerla: se intenta subir tal cual
  } finally {
    URL.revokeObjectURL(url);
  }
}
