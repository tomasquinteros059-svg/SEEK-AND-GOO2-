// Modo lector: plantillas y documentos de la persona conectada (las reglas de la base deciden qué ve).
import { supabase } from "./supabase";

export type Plantilla = { id: string; nombre: string; descripcion: string | null; columnas: string[] };
export type Documento = {
  id: string; estado: string; plantilla: string | null; columnas: string[] | null; filas: Record<string, string>[];
  avisos: string[]; nota: string | null; error: string | null; modelo: string | null; creada_en: string; fotos: string[];
};

export const ESTADO_DOCUMENTO: Record<string, string> = {
  pendiente: "Por leer", leyendo: "Leyendo…", lista: "Listo", usada: "Listo", error: "No se pudo leer",
};

/** Espacio personal (se crea la primera vez, con plantillas de ejemplo). */
export async function miEspacio(): Promise<string> {
  const { data, error } = await supabase.rpc("mi_espacio");
  if (error || !data) throw new Error("No pude abrir tu espacio. Revisa la señal.");
  return data as string;
}

export async function misPlantillas(): Promise<Plantilla[]> {
  const { data } = await supabase.from("plantillas").select("id, nombre, descripcion, columnas").order("nombre");
  return (data ?? []) as Plantilla[];
}

const CAMPOS = "id, estado, plantilla, columnas, filas, avisos, nota, error, modelo, creada_en, fotos";

export async function misDocumentos(espacio: string): Promise<Documento[]> {
  const { data } = await supabase.from("lecturas").select(CAMPOS).eq("empresa_id", espacio).neq("modo", "entregas")
    .neq("estado", "descartada").order("creada_en", { ascending: false }).limit(50);
  return (data ?? []) as Documento[];
}

export async function unDocumento(id: string): Promise<Documento | null> {
  const { data } = await supabase.from("lecturas").select(CAMPOS).eq("id", id).neq("estado", "descartada").maybeSingle();
  return (data as Documento | null) ?? null;
}

export async function leerOtraVez(id: string) {
  await supabase.from("lecturas").update({ estado: "pendiente", actualizada_en: new Date().toISOString() }).eq("id", id).eq("estado", "error");
  await supabase.functions.invoke("leer-documento", { body: { accion: "leer", lectura_id: id } }).catch(() => null);
}

export async function borrarDocumento(id: string) {
  await supabase.from("lecturas").update({ estado: "descartada", actualizada_en: new Date().toISOString() }).eq("id", id);
}

/** Columnas escritas una por línea. Devuelve el error para mostrar, o null. */
export async function guardarPlantilla(id: string | null, nombre: string, columnasTexto: string, descripcion: string): Promise<string | null> {
  const columnas = columnasTexto.split(/[\n;]/).map((c) => c.trim()).filter(Boolean);
  if (nombre.trim().length < 2 || nombre.trim().length > 60) return "El nombre debe tener entre 2 y 60 letras.";
  if (columnas.length === 0) return "Escribe al menos una columna.";
  if (columnas.length > 40) return "Máximo 40 columnas.";
  if (columnas.some((c) => c.length > 60)) return "Cada columna puede tener hasta 60 letras.";
  if (new Set(columnas.map((c) => c.toLowerCase())).size !== columnas.length) return "Hay columnas repetidas.";
  const fila = { nombre: nombre.trim(), descripcion: descripcion.trim().slice(0, 300) || null, columnas };
  const { error } = id ? await supabase.from("plantillas").update(fila).eq("id", id) : await supabase.from("plantillas").insert(fila);
  if (!error) return null;
  if (error.code === "23505") return "Ya tienes una plantilla con ese nombre.";
  if (error.code === "54000") return error.message;
  return "No pude guardar la plantilla. Revisa la señal.";
}

export async function borrarPlantilla(id: string) {
  await supabase.from("plantillas").delete().eq("id", id);
}

export const fechaCorta = (iso: string) => new Date(iso).toLocaleString("es-CL", {
  timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

export type MensajeChat = { id: string; rol: "usuario" | "asistente"; texto: string; creado_en: string };

export async function misMensajes(): Promise<MensajeChat[]> {
  const { data } = await supabase.from("mensajes_chat").select("id, rol, texto, creado_en").order("creado_en", { ascending: false }).limit(60);
  return ((data ?? []) as MensajeChat[]).reverse();
}

/** Pregunta a la IA sobre mis datos. Devuelve la respuesta o lanza un error para mostrar. */
export async function preguntar(pregunta: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("preguntar", { body: { pregunta } });
  if (error) {
    const cuerpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error((cuerpo as { error?: string } | null)?.error ?? "No pude preguntar. Revisa la señal.");
  }
  return (data as { respuesta: string }).respuesta;
}

export async function borrarConversacion() {
  const { data } = await supabase.auth.getUser();
  if (data.user) await supabase.from("mensajes_chat").delete().eq("usuario_id", data.user.id);
}
