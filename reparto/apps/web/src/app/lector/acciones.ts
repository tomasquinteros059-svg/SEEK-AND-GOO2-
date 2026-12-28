"use server";

// Acciones del lector. Corren con la sesión de quien está conectado: las reglas de la base (RLS) deciden.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { clienteServidor } from "@/lib/supabase/servidor";

export type EstadoPlantilla = { error?: string; valores?: { nombre: string; descripcion: string; columnas: string } };

const texto = (f: FormData, c: string) => (typeof f.get(c) === "string" ? String(f.get(c)) : "");
const uuid = (t: string) => /^[0-9a-f-]{36}$/i.test(t);

/** Columnas escritas una por línea (o separadas por punto y coma). */
function leerColumnas(t: string): string[] {
  return t.split(/[\n;]/).map((c) => c.trim()).filter(Boolean);
}

export async function guardarPlantilla(_: EstadoPlantilla, f: FormData): Promise<EstadoPlantilla> {
  const supabase = await clienteServidor();
  const id = texto(f, "id");
  const valores = { nombre: texto(f, "nombre"), descripcion: texto(f, "descripcion"), columnas: texto(f, "columnas") };
  const nombre = valores.nombre.trim();
  const columnas = leerColumnas(valores.columnas);
  if (nombre.length < 2 || nombre.length > 60) return { error: "El nombre debe tener entre 2 y 60 letras.", valores };
  if (columnas.length === 0) return { error: "Escribe al menos una columna.", valores };
  if (columnas.length > 40) return { error: "Máximo 40 columnas.", valores };
  if (columnas.some((c) => c.length > 60)) return { error: "Cada columna puede tener hasta 60 letras.", valores };
  if (new Set(columnas.map((c) => c.toLowerCase())).size !== columnas.length) return { error: "Hay columnas repetidas.", valores };
  const fila = { nombre, descripcion: valores.descripcion.trim().slice(0, 300) || null, columnas };
  const { error } = uuid(id)
    ? await supabase.from("plantillas").update(fila).eq("id", id)
    : await supabase.from("plantillas").insert(fila);
  if (error) {
    return {
      error: error.code === "23505" ? "Ya tienes una plantilla con ese nombre."
        : error.code === "54000" ? error.message : "No pude guardar la plantilla. Inténtalo de nuevo.",
      valores,
    };
  }
  revalidatePath("/lector", "layout");
  redirect(`/lector/plantillas?aviso=${encodeURIComponent(`Plantilla «${nombre}» guardada.`)}`);
}

export async function borrarPlantilla(f: FormData) {
  const supabase = await clienteServidor();
  const id = texto(f, "id");
  if (uuid(id)) await supabase.from("plantillas").delete().eq("id", id);
  revalidatePath("/lector", "layout");
  redirect(`/lector/plantillas?aviso=${encodeURIComponent("Plantilla borrada.")}`);
}

export async function borrarDocumento(f: FormData) {
  const supabase = await clienteServidor();
  const id = texto(f, "lectura");
  if (uuid(id)) await supabase.from("lecturas").update({ estado: "descartada", actualizada_en: new Date().toISOString() }).eq("id", id);
  revalidatePath("/lector");
  redirect(`/lector?aviso=${encodeURIComponent("Documento borrado.")}`);
}

export async function leerDeNuevo(f: FormData) {
  const supabase = await clienteServidor();
  const id = texto(f, "lectura");
  if (uuid(id)) await supabase.from("lecturas").update({ estado: "pendiente", actualizada_en: new Date().toISOString() }).eq("id", id).eq("estado", "error");
  redirect(`/lector/documentos/${id}`);
}
