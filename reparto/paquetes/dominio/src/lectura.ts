// Documentos leídos desde fotos → la misma tabla que una planilla de carga.
// La IA devuelve filas con las columnas de la plantilla (sin «conductor»: eso lo decide el administrador).
import { CAMPOS, ENCABEZADOS_PLANTILLA, type Campo } from "./planilla";

export const TIPOS_DOCUMENTO: Record<string, string> = {
  guia_despacho: "guía de despacho",
  lista_pedidos: "lista de pedidos",
  guia_firmada: "guía firmada",
  factura: "factura",
  otro: "otro documento",
  ilegible: "documento ilegible",
};

/** Columnas que salen de una lectura (todas las de la plantilla menos «conductor»). */
export const COLUMNAS_LECTURA = CAMPOS.filter((c): c is Exclude<Campo, "conductor"> => c !== "conductor");

const texto = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").trim();

/** Fecha ISO (2026-12-26) a como la escribe una persona en Chile (26-12-2026). */
export function fechaChilena(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}

/**
 * Tabla con encabezados de la plantilla + una fila por entrega leída.
 * Las filas sin fecha toman `fechaPorOmision` (ISO o dd-mm-aaaa).
 */
export function tablaDesdeLectura(filas: readonly Record<string, unknown>[], fechaPorOmision = ""): string[][] {
  const fecha = fechaChilena(fechaPorOmision.trim());
  return [
    COLUMNAS_LECTURA.map((c) => ENCABEZADOS_PLANTILLA[c]),
    ...filas.map((f) => COLUMNAS_LECTURA.map((c) => (c === "fecha" ? texto(f[c]) || fecha : texto(f[c])))),
  ];
}

/** Tabla del Excel de una lectura con plantilla: encabezados = columnas de la plantilla. */
export function tablaDePlantilla(columnas: string[], filas: Record<string, string>[]): string[][] {
  return [columnas, ...filas.map((f) => columnas.map((c) => f[c] ?? ""))];
}

/** Nombre de archivo sin tildes, espacios ni símbolos (algunos teléfonos los cambian al guardar). */
export function nombreArchivo(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "documento";
}
