// Revisión de lo que manda el teléfono: son datos de la persona, no se confía en ellos.
import type { Foto, Plantilla } from "../../../supabase/functions/_compartido/leer-plantilla.ts";
import type { DocumentoLeido, Mensaje } from "../../../supabase/functions/_compartido/preguntar.ts";

export const TOPE_FOTOS = 10;
const TOPE_FOTO_BASE64 = 2_800_000;  // ≈ 2 MB por foto
const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];

export const texto = (x: unknown, n: number) => String(x ?? "").slice(0, n);

/** Plantillas que manda el teléfono, revisadas (son datos de la persona, no se confía en ellas). */
export function revisarPlantillas(x: unknown): Plantilla[] | null {
  if (!Array.isArray(x) || x.length < 1 || x.length > 30) return null;
  const ps: Plantilla[] = [];
  for (const p of x as Record<string, unknown>[]) {
    if (!p || typeof p !== "object" || !Array.isArray(p.columnas)) return null;
    const columnas = (p.columnas as unknown[]).map((c) => texto(c, 60).trim()).filter(Boolean);
    const nombre = texto(p.nombre, 60).trim();
    if (!nombre || columnas.length < 1 || columnas.length > 40) return null;
    ps.push({ id: texto(p.id, 64), nombre, descripcion: texto(p.descripcion, 300).trim() || null, columnas });
  }
  if (new Set(ps.map((p) => p.nombre)).size !== ps.length) return null;
  return ps;
}

export function revisarFotos(x: unknown): Foto[] | null {
  if (!Array.isArray(x) || x.length < 1 || x.length > TOPE_FOTOS) return null;
  const fotos: Foto[] = [];
  for (const f of x as Record<string, unknown>[]) {
    const base64 = typeof f?.base64 === "string" ? f.base64 : "";
    const tipo = typeof f?.tipo === "string" && TIPOS_FOTO.includes(f.tipo) ? f.tipo : "image/jpeg";
    if (!base64 || base64.length > TOPE_FOTO_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(base64.slice(0, 200))) return null;
    fotos.push({ base64, tipo });
  }
  return fotos;
}

export function revisarDocumentos(x: unknown, tope = 500): DocumentoLeido[] {
  if (!Array.isArray(x)) return [];
  return (x as Record<string, unknown>[]).slice(0, tope).filter((d) => d && typeof d === "object").map((d) => {
    const columnas = Array.isArray(d.columnas) ? (d.columnas as unknown[]).slice(0, 40).map((c) => texto(c, 60)) : [];
    const filas = Array.isArray(d.filas) ? (d.filas as Record<string, unknown>[]).slice(0, 500).filter((f) => f && typeof f === "object")
      .map((f) => Object.fromEntries(columnas.map((c) => [c, texto(f[c], 2000)]))) : [];
    const creada = typeof d.creada_en === "string" && !Number.isNaN(Date.parse(d.creada_en)) ? d.creada_en : new Date().toISOString();
    return { id: texto(d.id, 64), plantilla: texto(d.plantilla, 60) || null, creada_en: creada, nota: texto(d.nota, 500) || null, columnas, filas,
      ...(typeof d.autor === "string" && d.autor ? { autor: texto(d.autor, 40) } : {}) };
  });
}

export function revisarHistoria(x: unknown): Mensaje[] {
  if (!Array.isArray(x)) return [];
  return (x as Record<string, unknown>[]).slice(-20)
    .filter((m) => m && (m.rol === "usuario" || m.rol === "asistente") && typeof m.texto === "string" && m.texto.trim())
    .map((m) => ({ rol: m.rol as Mensaje["rol"], texto: texto(m.texto, 8000) }));
}

