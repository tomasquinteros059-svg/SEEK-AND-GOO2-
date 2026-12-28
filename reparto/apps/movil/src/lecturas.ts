// Fotos de documentos (guías, listas de pedidos) que el conductor manda al administrador.
// Se suben al bucket privado `lecturas`; la IA las lee y el administrador revisa en el panel.
// Nada se crea solo: el administrador decide.
import { nuevoId } from "./cola";
import type { Foto } from "./fotos";
import { supabase } from "./supabase";

export const TOPE_FOTOS = 10;
export const LADO_DOCUMENTO = 2000;

export type LecturaEnviada = { id: string; estado: string; tipo_documento: string | null; filas: unknown[]; creada_en: string };

/**
 * Sube las fotos, registra la lectura y pide leerla. Si se corta a la mitad, se puede reintentar con el mismo
 * id: las fotos ya subidas se reemplazan y el registro no se duplica.
 */
export async function enviarLectura(
  id: string, empresa: string, fotos: Foto[], nota: string, alAvanzar: (texto: string) => void,
  plantilla: { id: string | null; automatico: boolean } = { id: null, automatico: false },
) {
  const rutas: string[] = [];
  for (const [i, foto] of fotos.entries()) {
    alAvanzar(`Subiendo foto ${i + 1} de ${fotos.length}…`);
    const ruta = `${empresa}/${id}/${i + 1}.jpg`;
    const bytes = await (await fetch(foto.uri)).arrayBuffer();
    const { error } = await supabase.storage.from("lecturas").upload(ruta, bytes, { contentType: "image/jpeg", upsert: true });
    if (error) throw new Error("No pude subir la foto. Revisa la señal e inténtalo de nuevo.");
    rutas.push(ruta);
  }
  const { error } = await supabase.rpc("crear_lectura", {
    lectura: id, empresa, origen: "app", fotos: rutas, nota: nota.trim() || null, plantilla: plantilla.id, automatico: plantilla.automatico,
  });
  if (error) throw new Error(error.code === "54000" ? error.message : "No pude enviar el documento. Inténtalo de nuevo.");
  alAvanzar("Leyendo el documento…");
  // Se espera la lectura un rato; si tarda, sigue en el servidor y el administrador la ve igual.
  const lectura = await Promise.race([
    supabase.functions.invoke("leer-documento", { body: { accion: "leer", lectura_id: id } }).then((r) => r.data as { estado?: string; filas?: unknown[] } | null).catch(() => null),
    new Promise<null>((ok) => setTimeout(() => ok(null), 25_000)),
  ]);
  return lectura?.estado === "lista" ? { leidas: lectura.filas?.length ?? 0 } : { leidas: null };
}

export async function misLecturas(empresa: string, usuario: string): Promise<LecturaEnviada[]> {
  const { data } = await supabase.from("lecturas").select("id, estado, tipo_documento, filas, creada_en")
    .eq("empresa_id", empresa).eq("creada_por", usuario).order("creada_en", { ascending: false }).limit(10);
  return (data ?? []) as LecturaEnviada[];
}

export { nuevoId };
