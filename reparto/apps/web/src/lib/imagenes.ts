"use client";

/** Lado mayor de la foto que se sube. Un documento necesita más detalle que una foto de entrega. */
export const LADO_MAXIMO = 2000;
export const TOPE_FOTOS = 10;

/**
 * Achica una foto en el navegador y la deja en JPEG (sin datos de ubicación: el lienzo no copia EXIF).
 * Así se sube rápido aunque la señal sea mala y la IA cobra menos.
 */
export async function achicar(archivo: File): Promise<Blob> {
  const imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
  const ancho = Math.round(imagen.width * escala);
  const alto = Math.round(imagen.height * escala);
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede preparar la foto.");
  ctx.drawImage(imagen, 0, 0, ancho, alto);
  imagen.close();
  return await new Promise<Blob>((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No pude preparar la foto."))), "image/jpeg", 0.82));
}
