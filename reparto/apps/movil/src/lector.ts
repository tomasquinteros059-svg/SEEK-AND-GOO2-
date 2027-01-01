// Escan: plantillas, documentos y chat guardados EN EL TELÉFONO (sin cuentas).
// La IA la pone el servidor de Escan en Cloudflare (apps/escan-ia), que guarda la clave.
// Con un equipo, las plantillas, los documentos leídos y la memoria del chat se comparten con la base del
// equipo (en el mismo servidor): el teléfono guarda una copia y la sincroniza. Las fotos y el chat no se suben.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import type { Foto } from "./fotos";

// En la web, si no se fijó al compilar, el servidor es el mismo sitio que sirve la app.
export const SERVIDOR = (process.env.EXPO_PUBLIC_ESCAN_SERVIDOR
  || (Platform.OS === "web" && typeof location !== "undefined" ? location.origin : "")).replace(/\/$/, "");
const CLAVE_APP = process.env.EXPO_PUBLIC_ESCAN_CLAVE ?? "";
export const TOPE_FOTOS = 10;
export const LADO_DOCUMENTO = 2000;

export type Plantilla = { id: string; nombre: string; descripcion: string | null; columnas: string[] };
export type Documento = {
  id: string; estado: "leyendo" | "lista" | "error"; plantilla: string | null; plantilla_pedida: string | null;
  columnas: string[] | null; filas: Record<string, string>[]; avisos: string[]; nota: string | null;
  error: string | null; modelo: string | null; costo_usd: number; creada_en: string; fotos: string[];
  autor?: string | null;  // en un equipo: quién lo subió
};
export type MensajeChat = { id: string; rol: "usuario" | "asistente"; texto: string; creado_en: string };

export const ESTADO_DOCUMENTO: Record<string, string> = { leyendo: "Leyendo…", lista: "Listo", error: "No se pudo leer" };

const K = {
  aparato: "escan.aparato", plantillas: "escan.plantillas", indice: "escan.documentos", chat: "escan.chat",
  equipo: "escan.equipo", pendientes: "escan.pendientes", memoria: "escan.memoria",
};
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
  await alEquipo([{ coleccion: "plantillas", id: nueva.id, datos: nueva }]);
  return null;
}

export async function borrarPlantilla(id: string) {
  await guardarJson(K.plantillas, (await misPlantillas()).filter((p) => p.id !== id));
  await alEquipo([{ coleccion: "plantillas", id, datos: null }]);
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

class ErrorServidor extends Error {
  constructor(mensaje: string, readonly estado: number) { super(mensaje); }
}

async function llamar<T>(ruta: string, cuerpo: unknown, espera: number, llave?: string | null): Promise<T> {
  if (!SERVIDOR) throw new Error("Falta configurar el servidor de Escan (EXPO_PUBLIC_ESCAN_SERVIDOR).");
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), espera);
  try {
    const r = await fetch(`${SERVIDOR}${ruta}`, {
      method: "POST", signal: corte.signal, body: JSON.stringify(cuerpo),
      headers: { "Content-Type": "application/json", "X-Escan-Clave": CLAVE_APP, "X-Escan-Aparato": await aparato(), ...(llave ? { "X-Escan-Equipo": llave } : {}) },
    });
    const datos = await r.json().catch(() => null) as (T & { error?: string }) | null;
    if (!r.ok || !datos) throw new ErrorServidor(datos?.error ?? "El servidor no respondió bien. Inténtalo de nuevo.", r.status);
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
    const equipo = await miEquipo();
    if (equipo) listo.autor = equipo.persona;
    await guardarDocumento(listo);
    await alEquipo([cambioDoc(listo)]);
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
  if (!d) return;
  const nuevo = { ...d, filas: filas.map((f) => Object.fromEntries((d.columnas ?? []).map((c) => [c, (f[c] ?? "").trim()]))) };
  await guardarDocumento(nuevo);
  await alEquipo([cambioDoc(nuevo)]);
}

async function quitarLocal(id: string) {
  await guardarJson(K.indice, (await leerJson<string[]>(K.indice, [])).filter((x) => x !== id));
  await AsyncStorage.removeItem(kDoc(id));
  await borrarFotos(id).catch(() => {});
}

export async function borrarDocumento(id: string) {
  await quitarLocal(id);
  await alEquipo([{ coleccion: "documentos", id, datos: null }]);
}

// ---------------------------------------------------------------- chat
export const misMensajes = () => leerJson<MensajeChat[]>(K.chat, []);

/** Pregunta a la IA sobre los datos guardados en este teléfono (o, en un equipo, los de la base del equipo,
 *  que el servidor lee completa). Lanza un error para mostrar. */
export async function preguntar(pregunta: string): Promise<string> {
  const historia = await misMensajes();
  const equipo = await miEquipo();
  if (equipo) await subir();  // que la base tenga lo último de este teléfono
  const documentos = equipo ? [] : (await misDocumentos()).filter((d) => d.estado === "lista")
    .map(({ id, plantilla, creada_en, nota, columnas, filas }) => ({ id, plantilla, creada_en, nota, columnas, filas }));
  const r = await llamar<{ respuesta: string }>("/preguntar",
    { pregunta, documentos, historia: historia.slice(-20).map(({ rol, texto }) => ({ rol, texto })) }, 120_000, equipo?.llave);
  if (equipo && /^\s*(por favor,?\s*)?recuerda/i.test(pregunta)) void sincronizar();  // trae lo recordado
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

// ---------------------------------------------------------------- equipo
// Cada cambio se guarda primero en el teléfono y queda en una cola; la cola se sube a la base del equipo
// cuando hay señal. Lo de los demás se trae con sincronizar() (cada 15 segundos con la app abierta).
export type Equipo = { llave: string; nombre: string; persona: string; miembros: string[]; hasta: number };
export type Recuerdo = { id: string; texto: string; autor: string | null };
type Coleccion = "plantillas" | "documentos" | "memoria";
type Cambio = { coleccion: Coleccion; id: string; datos: Record<string, unknown> | null };
type FilaEquipo = Cambio & { actualizado: number; autor: string | null };

export const miEquipo = () => leerJson<Equipo | null>(K.equipo, null);
export const miMemoria = () => leerJson<Recuerdo[]>(K.memoria, []);
const mismo = (a: Cambio, b: Cambio) => a.coleccion === b.coleccion && a.id === b.id;
// Hasta qué marca de la base llega lo que este teléfono ya subió, por cambio: una respuesta de la base que
// salió antes (más vieja) no debe deshacerlo.
const subidos = new Map<string, number>();
const claveDe = (c: Cambio) => `${c.coleccion}/${c.id}`;

/** Lo que se comparte de un documento (sin fotos, que quedan en el teléfono). */
function cambioDoc(d: Documento): Cambio {
  if (d.estado !== "lista") return { coleccion: "documentos", id: d.id, datos: null };
  const { id, plantilla, plantilla_pedida, columnas, filas, avisos, nota, modelo, creada_en } = d;
  return { coleccion: "documentos", id, datos: { id, plantilla, plantilla_pedida, columnas, filas, avisos, nota, modelo, creada_en } };
}

async function alEquipo(cambios: Cambio[]) {
  if (!(await miEquipo())) return;
  const cola = await leerJson<Cambio[]>(K.pendientes, []);
  await guardarJson(K.pendientes, [...cola.filter((p) => !cambios.some((c) => mismo(c, p))), ...cambios]);
  void subir();
}

let subiendo: Promise<string | null> | null = null;
/** Sube lo pendiente. Devuelve el error (para mostrar) o null. */
export function subir(): Promise<string | null> {
  subiendo ??= (async () => {
    try {
      const equipo = await miEquipo();
      if (!equipo) return null;
      for (;;) {
        const cola = await leerJson<Cambio[]>(K.pendientes, []);
        if (cola.length === 0) return null;
        const tanda = cola.slice(0, 50);
        const { hasta } = await llamar<{ hasta: number }>("/equipo/guardar", { cambios: tanda }, 60_000, equipo.llave);
        for (const t of tanda) subidos.set(claveDe(t), hasta);
        // Se quita lo subido, salvo que haya cambiado mientras tanto.
        const ahora = await leerJson<Cambio[]>(K.pendientes, []);
        await guardarJson(K.pendientes, ahora.filter((p) => !tanda.some((t) => mismo(t, p) && JSON.stringify(t.datos) === JSON.stringify(p.datos))));
      }
    } catch (e) {
      return e instanceof Error ? e.message : "No pude subir los cambios.";
    } finally {
      subiendo = null;
    }
  })();
  return subiendo;
}

async function aplicar(filas: FilaEquipo[]) {
  const cola = await leerJson<Cambio[]>(K.pendientes, []);
  let plantillas = await leerJson<Plantilla[]>(K.plantillas, []);
  let memoria = await miMemoria();
  let indice = await leerJson<string[]>(K.indice, []);
  for (const f of filas) {
    if (cola.some((c) => mismo(c, f))) continue;  // lo de este teléfono que aún no sube manda
    const propio = subidos.get(claveDe(f));
    if (propio !== undefined) {
      if (f.actualizado < propio) continue;  // respuesta vieja: ya subí algo más nuevo
      subidos.delete(claveDe(f));
    }
    if (f.coleccion === "plantillas") {
      plantillas = plantillas.filter((p) => p.id !== f.id);
      const d = f.datos as Partial<Plantilla> | null;
      if (d && typeof d.nombre === "string" && Array.isArray(d.columnas)) {
        plantillas.push({ id: f.id, nombre: d.nombre, descripcion: typeof d.descripcion === "string" ? d.descripcion : null, columnas: d.columnas.map(String) });
      }
    } else if (f.coleccion === "memoria") {
      memoria = memoria.filter((m) => m.id !== f.id);
      if (f.datos && typeof f.datos.texto === "string") memoria.push({ id: f.id, texto: f.datos.texto, autor: f.autor });
    } else if (!f.datos) {
      indice = indice.filter((x) => x !== f.id);
      await AsyncStorage.removeItem(kDoc(f.id));
      await borrarFotos(f.id).catch(() => {});
    } else {
      const d = f.datos as Partial<Documento>;
      const local = await unDocumento(f.id);
      const doc: Documento = {
        id: f.id, estado: "lista", plantilla: d.plantilla ?? null, plantilla_pedida: d.plantilla_pedida ?? null,
        columnas: Array.isArray(d.columnas) ? d.columnas : [], filas: Array.isArray(d.filas) ? d.filas : [], avisos: Array.isArray(d.avisos) ? d.avisos : [],
        nota: d.nota ?? null, error: null, modelo: d.modelo ?? null, costo_usd: local?.costo_usd ?? 0,
        creada_en: typeof d.creada_en === "string" ? d.creada_en : new Date(f.actualizado).toISOString(),
        fotos: local?.fotos ?? [], autor: f.autor,
      };
      await guardarDocumento(doc);
      if (!indice.includes(f.id)) indice.push(f.id);
    }
  }
  // Del más nuevo al más viejo, como los lee la pantalla.
  const fechas = new Map<string, string>();
  for (const id of indice) fechas.set(id, (await unDocumento(id))?.creada_en ?? "");
  indice.sort((a, b) => (fechas.get(b) ?? "").localeCompare(fechas.get(a) ?? ""));
  await guardarJson(K.indice, indice);
  await guardarJson(K.plantillas, plantillas);
  await guardarJson(K.memoria, memoria);
}

let sincronizando: Promise<string | null> | null = null;
/** Sube lo pendiente y trae lo nuevo del equipo (una vez a la vez). Devuelve el error (para mostrar) o null. */
export function sincronizar(): Promise<string | null> {
  sincronizando ??= traer().finally(() => { sincronizando = null; });
  return sincronizando;
}

async function traer(): Promise<string | null> {
  let equipo = await miEquipo();
  if (!equipo) return null;
  const errorSubir = await subir();
  try {
    for (let vueltas = 0; vueltas < 50; vueltas++) {
      const actual: Equipo = equipo;
      const r: { filas: FilaEquipo[]; hasta: number; quedan: boolean } = await llamar("/equipo/cambios", { desde: actual.hasta }, 60_000, actual.llave);
      if (r.filas.length) await aplicar(r.filas);
      equipo = { ...actual, hasta: r.hasta };
      await guardarJson(K.equipo, equipo);
      if (!r.quedan) break;
    }
    return errorSubir;
  } catch (e) {
    return e instanceof Error ? e.message : "No pude traer lo del equipo.";
  }
}

/** Al crear o unirse: trae todo, y sube lo que ya había en este teléfono (sin repetir plantillas). */
async function entrar(llave: string, nombre: string, persona: string, miembros: string[]) {
  await guardarJson(K.equipo, { llave, nombre, persona, miembros, hasta: 0 } satisfies Equipo);
  await guardarJson(K.pendientes, []);
  await guardarJson(K.memoria, []);
  const locales = await misPlantillas();
  await sincronizar();
  // Lo traído del equipo, sin las de este teléfono; de las de este teléfono se suben las que el equipo no tiene (por nombre).
  const delEquipo = (await leerJson<Plantilla[]>(K.plantillas, [])).filter((p) => !locales.some((l) => l.id === p.id));
  const nombres = new Set(delEquipo.map((p) => p.nombre.toLowerCase()));
  const propias = locales.filter((l) => !nombres.has(l.nombre.toLowerCase()));
  await guardarJson(K.plantillas, [...delEquipo, ...propias]);
  const docs = (await misDocumentos()).filter((d) => d.estado === "lista" && !d.autor);
  for (const d of docs) await guardarDocumento({ ...d, autor: persona });
  await alEquipo([
    ...propias.map((p): Cambio => ({ coleccion: "plantillas", id: p.id, datos: p })),
    ...docs.map((d) => cambioDoc({ ...d, autor: persona })),
  ]);
  const error = await subir();
  if (error) throw new Error(`Entraste al equipo, pero no pude subir tus documentos: ${error} Se subirán solos cuando haya señal.`);
}

type RespEquipo = { llave: string; nombre: string; miembros: string[]; invitacion?: string };

export async function crearEquipo(nombre: string, persona: string): Promise<string> {
  const r = await llamar<RespEquipo>("/equipo/crear", { nombre: nombre.trim(), persona: persona.trim() }, 60_000);
  await entrar(r.llave, r.nombre, persona.trim(), r.miembros);
  return enlaceDe(r.invitacion!);
}

/** Acepta el enlace completo o solo el código. */
export function codigoDe(x: string): string {
  const t = x.trim();
  const m = /[?&#]c=([^&#\s]+)/.exec(t);
  return m ? decodeURIComponent(m[1]!) : t;
}

export async function unirmeAEquipo(enlace: string, persona: string) {
  const r = await llamar<RespEquipo>("/equipo/unirse", { invitacion: codigoDe(enlace), persona: persona.trim() }, 60_000);
  await entrar(r.llave, r.nombre, persona.trim(), r.miembros);
}

export const enlaceDe = (invitacion: string) => `${SERVIDOR}/lector/equipo?c=${encodeURIComponent(invitacion)}`;

/** Enlace nuevo: el anterior deja de servir. */
export async function nuevaInvitacion(): Promise<string> {
  const e = await miEquipo();
  if (!e) throw new Error("No estás en un equipo.");
  return enlaceDe((await llamar<{ invitacion: string }>("/equipo/invitar", {}, 60_000, e.llave)).invitacion);
}

export async function infoEquipo(): Promise<Equipo | null> {
  const e = await miEquipo();
  if (!e) return null;
  try {
    const r = await llamar<{ nombre: string; miembros: string[] }>("/equipo/info", {}, 30_000, e.llave);
    const nuevo = { ...e, nombre: r.nombre, miembros: r.miembros };
    await guardarJson(K.equipo, nuevo);
    return nuevo;
  } catch {
    return e;
  }
}

export async function olvidar(id: string) {
  await guardarJson(K.memoria, (await miMemoria()).filter((m) => m.id !== id));
  await alEquipo([{ coleccion: "memoria", id, datos: null }]);
}

/** Sale del equipo. Lo que ya está en el teléfono se queda aquí. */
export async function salirDelEquipo() {
  const e = await miEquipo();
  if (e) await llamar("/equipo/salir", {}, 30_000, e.llave).catch(() => {});
  await AsyncStorage.multiRemove([K.equipo, K.pendientes, K.memoria]);
}

export const sinPermiso = (e: unknown) => e instanceof ErrorServidor && e.estado === 401;
