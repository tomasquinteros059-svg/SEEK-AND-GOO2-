// Escan: plantillas, documentos y chat guardados EN EL TELÉFONO (sin cuentas ni base de datos).
// La IA la pone el servidor de Escan en Cloudflare (apps/escan-ia), que guarda la clave y no guarda datos.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import type { Foto } from "./fotos";

export const SERVIDOR = (process.env.EXPO_PUBLIC_ESCAN_SERVIDOR ?? "").replace(/\/$/, "");
const CLAVE_APP = process.env.EXPO_PUBLIC_ESCAN_CLAVE ?? "";
export const TOPE_FOTOS = 10;
export const LADO_DOCUMENTO = 2000;

export type Plantilla = { id: string; nombre: string; descripcion: string | null; columnas: string[] };
export type Documento = {
  id: string; estado: "leyendo" | "lista" | "error"; plantilla: string | null; plantilla_pedida: string | null;
  columnas: string[] | null; filas: Record<string, string>[]; avisos: string[]; nota: string | null;
  error: string | null; modelo: string | null; costo_usd: number; creada_en: string; fotos: string[];
};
export type MensajeChat = { id: string; rol: "usuario" | "asistente"; texto: string; creado_en: string };

export const ESTADO_DOCUMENTO: Record<string, string> = { leyendo: "Leyendo…", lista: "Listo", error: "No se pudo leer" };

const K = { aparato: "escan.aparato", plantillas: "escan.plantillas", indice: "escan.documentos", chat: "escan.chat" };
const kDoc = (id: string) => `escan.doc.${id}`;

async function leerJson<T>(clave: string, siNo: T): Promise<T> {
  try {
    const t = await AsyncStorage.getItem(clave);
    return t ? (JSON.parse(t) as T) : siNo;
  } catch {
    return siNo;
  }
}
const guardarJson = (clave: string, v: unknown) => AsyncStorage.setItem(clave, JSON.stringify(v));

// ---------------------------------------------------------------- plantillas
const EJEMPLOS: Omit<Plantilla, "id">[] = [
  { nombre: "Factura", descripcion: "Una fila por cada producto o servicio; los datos de la factura se repiten en cada fila.",
    columnas: ["N° factura", "Fecha", "RUT emisor", "Proveedor", "Descripción", "Cantidad", "Precio unitario", "Total línea", "Total factura"] },
  { nombre: "Guía de despacho", descripcion: "Una fila por cada guía.",
    columnas: ["N° guía", "Fecha", "Cliente", "RUT cliente", "Dirección", "Comuna", "Bultos", "Detalle"] },
  { nombre: "Lista de pedidos", descripcion: "Una fila por cada pedido o línea de la lista, aunque esté escrita a mano.",
    columnas: ["Cliente", "Dirección", "Producto", "Cantidad", "Teléfono", "Notas"] },
];

export async function misPlantillas(): Promise<Plantilla[]> {
  let ps = await leerJson<Plantilla[] | null>(K.plantillas, null);
  if (ps === null) {  // primera vez: tres de ejemplo
    ps = EJEMPLOS.map((p) => ({ ...p, id: randomUUID() }));
    await guardarJson(K.plantillas, ps);
  }
  return [...ps].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Columnas escritas una por línea. Devuelve el error para mostrar, o null. */
export async function guardarPlantilla(id: string | null, nombre: string, columnasTexto: string, descripcion: string): Promise<string | null> {
  const columnas = columnasTexto.split(/[\n;]/).map((c) => c.trim()).filter(Boolean);
  const n = nombre.trim();
  if (n.length < 2 || n.length > 60) return "El nombre debe tener entre 2 y 60 letras.";
  if (columnas.length === 0) return "Escribe al menos una columna.";
  if (columnas.length > 40) return "Máximo 40 columnas.";
  if (columnas.some((c) => c.length > 60)) return "Cada columna puede tener hasta 60 letras.";
  if (new Set(columnas.map((c) => c.toLowerCase())).size !== columnas.length) return "Hay columnas repetidas.";
  const ps = await misPlantillas();
  if (ps.some((p) => p.id !== id && p.nombre.toLowerCase() === n.toLowerCase())) return "Ya tienes una plantilla con ese nombre.";
  if (!id && ps.length >= 30) return "Puedes tener hasta 30 plantillas.";
  const nueva: Plantilla = { id: id ?? randomUUID(), nombre: n, descripcion: descripcion.trim().slice(0, 300) || null, columnas };
  await guardarJson(K.plantillas, id ? ps.map((p) => (p.id === id ? nueva : p)) : [...ps, nueva]);
  return null;
}

export async function borrarPlantilla(id: string) {
  await guardarJson(K.plantillas, (await misPlantillas()).filter((p) => p.id !== id));
}

// ---------------------------------------------------------------- servidor
async function aparato(): Promise<string> {
  let id = await AsyncStorage.getItem(K.aparato);
  if (!id) {
    id = randomUUID();
    await AsyncStorage.setItem(K.aparato, id);
  }
  return id;
}

async function llamar<T>(ruta: "/leer" | "/preguntar", cuerpo: unknown, espera: number): Promise<T> {
  if (!SERVIDOR) throw new Error("Falta configurar el servidor de Escan (EXPO_PUBLIC_ESCAN_SERVIDOR).");
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), espera);
  try {
    const r = await fetch(`${SERVIDOR}${ruta}`, {
      method: "POST", signal: corte.signal, body: JSON.stringify(cuerpo),
      headers: { "Content-Type": "application/json", "X-Escan-Clave": CLAVE_APP, "X-Escan-Aparato": await aparato() },
    });
    const datos = await r.json().catch(() => null) as (T & { error?: string }) | null;
    if (!r.ok || !datos) throw new Error(datos?.error ?? "El servidor no respondió bien. Inténtalo de nuevo.");
    return datos;
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("Tardó demasiado. Revisa la señal e inténtalo de nuevo.");
    if (e instanceof TypeError) throw new Error("Sin conexión. Revisa la señal e inténtalo de nuevo.");
    throw e;
  } finally {
    clearTimeout(reloj);
  }
}

// ---------------------------------------------------------------- fotos
async function base64De(uri: string): Promise<string> {
  if (Platform.OS !== "web") {
    const { File } = await import("expo-file-system");
    return new File(uri).base64();
  }
  const blob = await (await fetch(uri)).blob();
  const url = await new Promise<string>((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result));
    lector.onerror = () => mal(new Error("No pude leer la foto."));
    lector.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

/** Copia las fotos a la carpeta de la app (la caché la puede borrar el teléfono). En la web quedan como están. */
async function guardarFotos(id: string, fotos: Foto[]): Promise<string[]> {
  if (Platform.OS === "web") return fotos.map((f) => f.uri);
  const { Directory, File, Paths } = await import("expo-file-system");
  const carpeta = new Directory(Paths.document, "escan", id);
  if (!carpeta.exists) carpeta.create({ intermediates: true });
  return Promise.all(fotos.map(async (f, i) => {
    const destino = new File(carpeta, `${i + 1}.jpg`);
    if (destino.exists) destino.delete();
    await new File(f.uri).copy(destino);
    return destino.uri;
  }));
}

async function borrarFotos(id: string) {
  if (Platform.OS === "web") return;
  const { Directory, Paths } = await import("expo-file-system");
  const carpeta = new Directory(Paths.document, "escan", id);
  if (carpeta.exists) carpeta.delete();
}

// ---------------------------------------------------------------- documentos
export async function misDocumentos(): Promise<Documento[]> {
  const ids = await leerJson<string[]>(K.indice, []);
  const docs = await Promise.all(ids.map((id) => leerJson<Documento | null>(kDoc(id), null)));
  return docs.filter((d): d is Documento => d !== null);
}

export const unDocumento = (id: string) => leerJson<Documento | null>(kDoc(id), null);
const guardarDocumento = (d: Documento) => guardarJson(kDoc(d.id), d);

type Leido = { plantilla_id: string; plantilla: string; columnas: string[]; filas: Record<string, string>[]; avisos: string[]; modelo: string; costo_usd: number };

/** Manda las fotos a leer y guarda el resultado en el documento. Nunca lanza: deja el documento en «error». */
async function leerEnServidor(d: Documento): Promise<Documento> {
  try {
    const todas = await misPlantillas();
    const plantillas = d.plantilla_pedida ? todas.filter((p) => p.id === d.plantilla_pedida) : todas;
    if (plantillas.length === 0) throw new Error("La plantilla ya no existe. Elige otra y vuelve a leer el documento.");
    const fotos = await Promise.all(d.fotos.map(async (uri) => ({ base64: await base64De(uri), tipo: "image/jpeg" })));
    const r = await llamar<Leido>("/leer", { fotos, plantillas, nota: d.nota }, 180_000);
    const listo: Documento = { ...d, estado: "lista", plantilla: r.plantilla, columnas: r.columnas, filas: r.filas, avisos: r.avisos, modelo: r.modelo, costo_usd: d.costo_usd + (r.costo_usd || 0), error: null };
    await guardarDocumento(listo);
    return listo;
  } catch (e) {
    const fallido: Documento = { ...d, estado: "error", error: e instanceof Error ? e.message : "No se pudo leer." };
    await guardarDocumento(fallido);
    return fallido;
  }
}

/** Guarda el documento (con sus fotos) y lo lee. `plantilla` null = que la IA elija. */
export async function leerDocumento(fotos: Foto[], nota: string, plantilla: string | null, alAvanzar: (t: string) => void): Promise<Documento> {
  const id = randomUUID();
  alAvanzar("Guardando las fotos…");
  const d: Documento = {
    id, estado: "leyendo", plantilla: null, plantilla_pedida: plantilla, columnas: null, filas: [], avisos: [],
    nota: nota.trim().slice(0, 500) || null, error: null, modelo: null, costo_usd: 0, creada_en: new Date().toISOString(),
    fotos: await guardarFotos(id, fotos),
  };
  await guardarDocumento(d);
  await guardarJson(K.indice, [id, ...(await leerJson<string[]>(K.indice, []))]);
  alAvanzar("Leyendo el documento… (puede tardar hasta un minuto)");
  return leerEnServidor(d);
}

export async function leerOtraVez(id: string): Promise<Documento | null> {
  const d = await unDocumento(id);
  if (!d) return null;
  await guardarDocumento({ ...d, estado: "leyendo", error: null });
  return leerEnServidor({ ...d, estado: "leyendo" });
}

/** Corrección a mano de lo leído. */
export async function guardarFilas(id: string, filas: Record<string, string>[]) {
  const d = await unDocumento(id);
  if (d) await guardarDocumento({ ...d, filas: filas.map((f) => Object.fromEntries((d.columnas ?? []).map((c) => [c, (f[c] ?? "").trim()]))) });
}

export async function borrarDocumento(id: string) {
  await guardarJson(K.indice, (await leerJson<string[]>(K.indice, [])).filter((x) => x !== id));
  await AsyncStorage.removeItem(kDoc(id));
  await borrarFotos(id).catch(() => {});
}

// ---------------------------------------------------------------- chat
export const misMensajes = () => leerJson<MensajeChat[]>(K.chat, []);

/** Pregunta a la IA sobre los datos guardados en este teléfono. Lanza un error para mostrar. */
export async function preguntar(pregunta: string): Promise<string> {
  const historia = await misMensajes();
  const documentos = (await misDocumentos()).filter((d) => d.estado === "lista")
    .map(({ id, plantilla, creada_en, nota, columnas, filas }) => ({ id, plantilla, creada_en, nota, columnas, filas }));
  const r = await llamar<{ respuesta: string }>("/preguntar",
    { pregunta, documentos, historia: historia.slice(-20).map(({ rol, texto }) => ({ rol, texto })) }, 120_000);
  const ahora = Date.now();
  await guardarJson(K.chat, [...historia,
    { id: randomUUID(), rol: "usuario", texto: pregunta, creado_en: new Date(ahora).toISOString() },
    { id: randomUUID(), rol: "asistente", texto: r.respuesta, creado_en: new Date(ahora + 1).toISOString() },
  ].slice(-100));
  return r.respuesta;
}

export const borrarConversacion = () => AsyncStorage.removeItem(K.chat);

export const fechaCorta = (iso: string) => new Date(iso).toLocaleString("es-CL", {
  timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});
