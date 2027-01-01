// Escan · equipos: cada equipo es un Durable Object de Cloudflare con su base SQLite (plan gratis).
// El Worker le pasa la acción; aquí se atiende con la lógica de base.ts.
import { Base, ErrorBase, secreto, type Sql } from "./base";

export type Accion = "crear" | "unirse" | "cambios" | "guardar" | "invitar" | "info" | "salir" | "contexto" | "recordar";
export const ACCIONES: Accion[] = ["crear", "unirse", "cambios", "guardar", "invitar", "info", "salir", "contexto", "recordar"];
const SIN_LLAVE: Accion[] = ["crear", "unirse"];

/** La llave y la invitación tienen la forma «<equipo>.<secreto>». */
export function partes(x: unknown): { equipo: string; secreto: string } | null {
  const m = typeof x === "string" ? /^([A-Za-z0-9_-]{16,40})\.([A-Za-z0-9_-]{20,64})$/.exec(x.trim()) : null;
  return m ? { equipo: m[1]!, secreto: m[2]! } : null;
}
export const nuevoEquipo = () => secreto().slice(0, 20);

/** Atiende una acción sobre la base de un equipo. `secretoPersona` es la parte secreta de su llave. */
export async function atender(base: Base, accion: Accion, equipo: string, secretoPersona: string, cuerpo: Record<string, unknown>): Promise<unknown> {
  if (accion === "crear") {
    const r = await base.crear(cuerpo.nombre, cuerpo.persona);
    return { llave: `${equipo}.${r.llave}`, invitacion: `${equipo}.${r.invitacion}`, ...base.info() };
  }
  if (accion === "unirse") {
    const r = await base.unirse(cuerpo.invitacion, cuerpo.persona);
    return { llave: `${equipo}.${r.llave}`, ...base.info() };
  }
  const persona = await base.quien(secretoPersona);
  switch (accion) {
    case "info": return { ...base.info(), persona };
    case "cambios": return base.cambios(Number(cuerpo.desde ?? 0));
    case "guardar": return { hasta: base.guardar(cuerpo.cambios, persona) };
    case "invitar": return { invitacion: `${equipo}.${await base.nuevaInvitacion()}` };
    case "salir": await base.salir(secretoPersona); return { ok: true };
    case "recordar": return { texto: base.recordar(String(cuerpo.texto ?? ""), persona) };
    case "contexto": return { documentos: base.todo("documentos"), memoria: base.todo("memoria"), persona };
  }
  throw new ErrorBase("Acción desconocida.", 404);
}

type Estado = { storage: { sql: Sql } };

/** El Durable Object (uno por equipo). Sin `extends DurableObject` para poder probarlo fuera de Cloudflare. */
export class EquipoEscan {
  private base: Base;
  constructor(estado: Estado) {
    this.base = new Base(estado.storage.sql);
  }
  async fetch(req: Request): Promise<Response> {
    const { accion, equipo, secreto: s, cuerpo } = await req.json() as { accion: Accion; equipo: string; secreto: string; cuerpo: Record<string, unknown> };
    try {
      if (!ACCIONES.includes(accion) || (!SIN_LLAVE.includes(accion) && !s)) throw new ErrorBase("Falta la llave del equipo.", 401);
      return Response.json(await atender(this.base, accion, equipo, s, cuerpo ?? {}));
    } catch (e) {
      if (e instanceof ErrorBase) return Response.json({ error: e.message }, { status: e.estado });
      console.error("equipo", accion, e);
      return Response.json({ error: "La base del equipo no respondió. Inténtalo de nuevo." }, { status: 500 });
    }
  }
}
