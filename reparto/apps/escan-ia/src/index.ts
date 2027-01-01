// Escan · servidor de IA (Cloudflare Workers).
//
//   POST /leer        {fotos:[{base64,tipo}], plantillas:[…], nota}   lee el documento y llena la plantilla
//                     (si llegan varias plantillas, la IA elige la que corresponde)
//   POST /preguntar   {documentos:[…], historia:[…], pregunta}        chat sobre los datos de la persona
//                     (con X-Escan-Equipo: responde con la base del equipo y su memoria; «recuerda que…» la guarda)
//   POST /equipo/<acción>                                             base compartida de un equipo (ver equipo.ts):
//        crear {nombre, persona} · unirse {invitacion, persona} · cambios {desde} · guardar {cambios}
//        invitar · info · salir      (todas menos crear y unirse llevan la llave en X-Escan-Equipo)
//   Lo demás (GET): la app web de Escan (la misma de la APK), servida desde ASSETS.
//
// Sin equipo no guarda nada: los documentos, las plantillas y el chat viven en el teléfono.
// Con equipo, las plantillas, los documentos leídos y la memoria quedan en la base del equipo (un
// Durable Object por equipo); las fotos y el chat siguen solo en cada teléfono.
// Qué IA usa: Claude si está el secreto ANTHROPIC_API_KEY (lee mejor, se paga); si no, la IA gratis de
// Cloudflare (Workers AI, cupo diario gratis); y sin ninguna de las dos, modo simulado (para probar).
// Exporta el manejador y la clase del Durable Object de los equipos (Cloudflare trata cada export como un punto de entrada).
// Cada llamada trae la clave de la app (X-Escan-Clave) y el id del teléfono (X-Escan-Aparato), que se
// usa para frenar el uso descontrolado.
import Anthropic from "@anthropic-ai/sdk";
import { costo } from "../../../supabase/functions/_compartido/leer-documento.ts";
import { leerRespuestaPlantilla, leerSimuladoPlantilla, peticionPlantilla } from "../../../supabase/functions/_compartido/leer-plantilla.ts";
import { contexto, leerRespuestaChat, MAX_PREGUNTA, MODELO_CHAT, peticionChat, respuestaSimulada } from "../../../supabase/functions/_compartido/preguntar.ts";
import { CONTEXTO_CLOUDFLARE, type IA, llamarCloudflare, MODELO_CLOUDFLARE } from "./cloudflare";
import { ACCIONES, type Accion, EquipoEscan, nuevoEquipo, partes } from "./equipo";
import { revisarDocumentos, revisarFotos, revisarHistoria, revisarPlantillas, texto, TOPE_FOTOS } from "./revisar";

export { EquipoEscan };

type Freno = { limit(o: { key: string }): Promise<{ success: boolean }> };
type Equipos = { idFromName(nombre: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } };
export type Entorno = {
  ANTHROPIC_API_KEY?: string;
  AI?: IA;                      // IA gratis de Cloudflare
  MODELO_CLOUDFLARE?: string;
  ESCAN_CLAVE_APP?: string;     // si está, cada llamada debe traerla
  MODELO_LECTURAS?: string;
  MODELO_CHAT?: string;
  FRENO_LEER?: Freno;
  FRENO_PREGUNTAR?: Freno;
  FRENO_TOTAL?: Freno;
  FRENO_EQUIPO?: Freno;
  EQUIPOS?: Equipos;            // bases de los equipos (Durable Objects)
  ASSETS?: { fetch(req: Request): Promise<Response> };  // la app web
};

const MODELO_LECTURAS = "claude-sonnet-5-5";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-escan-clave, x-escan-aparato, x-escan-equipo",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
const falla = (error: string, estado: number) => responder({ error }, estado);

function igualDeLento(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function hoyChile(): string {
  return new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
}

// deno-lint-ignore no-explicit-any
type Respuesta = any;

async function llamar(env: Entorno, cuerpo: Record<string, unknown>): Promise<Respuesta> {
  const cliente = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 120_000, maxRetries: 1 });
  try {
    // Si la IA declina por sus filtros de seguridad, el servidor reintenta con otro modelo.
    // deno-lint-ignore no-explicit-any
    return await (cliente.beta.messages.create as any)({ ...cuerpo, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  } catch (e) {
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    // deno-lint-ignore no-explicit-any
    return await (cliente.messages.create as any)(cuerpo);  // por si la cuenta no tiene ese beta
  }
}

function gasto(modelo: string, u: Record<string, number> | undefined): number {
  if (!u) return 0;
  // Lo leído de la caché cuesta 10 %, lo que se guarda en ella 125 %.
  return costo(modelo, {
    input_tokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1,
    output_tokens: u.output_tokens ?? 0,
  });
}

type Motor = "claude" | "cloudflare" | "simulado";
const motor = (env: Entorno): Motor => env.ANTHROPIC_API_KEY ? "claude" : env.AI ? "cloudflare" : "simulado";

async function leer(env: Entorno, cuerpo: Record<string, unknown>): Promise<Response> {
  const fotos = revisarFotos(cuerpo.fotos);
  if (!fotos) return falla(`Manda entre 1 y ${TOPE_FOTOS} fotos (JPG o PNG, de hasta 2 MB cada una).`, 400);
  const plantillas = revisarPlantillas(cuerpo.plantillas);
  if (!plantillas) return falla("Plantillas inválidas.", 400);
  const nota = texto(cuerpo.nota, 500).trim() || null;
  const hoy = hoyChile();

  const m = motor(env);
  if (m === "simulado") {
    const s = leerSimuladoPlantilla(plantillas, fotos.length, hoy);
    return responder({ plantilla_id: s.plantilla.id, plantilla: s.plantilla.nombre, columnas: s.columnas, filas: s.filas, avisos: s.avisos, modelo: "simulado", costo_usd: 0 });
  }
  const modelo = m === "claude" ? env.MODELO_LECTURAS ?? MODELO_LECTURAS : env.MODELO_CLOUDFLARE ?? MODELO_CLOUDFLARE;
  const peticion = peticionPlantilla(fotos, plantillas, { hoy, nota }, modelo);
  const r = m === "claude" ? await llamar(env, peticion) : await llamarCloudflare(env.AI!, peticion, modelo);
  const l = leerRespuestaPlantilla(r, plantillas);
  if (!l) return falla("No pude leer el documento. Prueba con fotos más nítidas, de frente y con buena luz.", 422);
  if (l.filas.length === 0 && l.avisos.length === 0) l.avisos.push("No encontré datos para la plantilla en el documento.");
  const usado = String(r.model ?? modelo);
  return responder({ plantilla_id: l.plantilla.id, plantilla: l.plantilla.nombre, columnas: l.columnas, filas: l.filas, avisos: l.avisos, modelo: usado, costo_usd: m === "claude" ? gasto(usado, r.usage) : 0 });
}

/** Llama a la base de un equipo. Devuelve la respuesta tal cual (con su estado). */
async function alEquipo(env: Entorno, accion: Accion, llave: string | null, cuerpo: Record<string, unknown>): Promise<Response> {
  if (!env.EQUIPOS) return falla("Este servidor no tiene bases de equipo.", 501);
  let equipo: string, secreto = "";
  if (accion === "crear") equipo = nuevoEquipo();
  else {
    const p = partes(accion === "unirse" ? cuerpo.invitacion : llave);
    if (!p) return falla(accion === "unirse" ? "El enlace de invitación no sirve. Pide uno nuevo." : "Falta la llave del equipo.", accion === "unirse" ? 400 : 401);
    equipo = p.equipo;
    if (accion === "unirse") cuerpo = { ...cuerpo, invitacion: p.secreto };
    else secreto = p.secreto;
  }
  const stub = env.EQUIPOS.get(env.EQUIPOS.idFromName(equipo));
  return stub.fetch(new Request("https://equipo/", { method: "POST", body: JSON.stringify({ accion, equipo, secreto, cuerpo }) }));
}

const RECORDAR = /^\s*(?:por favor,?\s*)?recuerda(?:\s+que)?[\s:,]+(.{3,})$/is;

async function preguntar(env: Entorno, cuerpo: Record<string, unknown>, llave: string | null): Promise<Response> {
  const pregunta = texto(cuerpo.pregunta, MAX_PREGUNTA).trim();
  if (!pregunta) return falla("Escribe tu pregunta.", 400);
  let documentos = revisarDocumentos(cuerpo.documentos);
  let memoria: string[] = [];
  if (llave) {
    // «Recuerda que …»: se guarda en la memoria del equipo, sin gastar IA.
    const recordar = RECORDAR.exec(pregunta);
    if (recordar) {
      const r = await alEquipo(env, "recordar", llave, { texto: recordar[1] });
      const d = await r.json() as { texto?: string; error?: string };
      return r.ok ? responder({ respuesta: `Listo, lo recordaré para todo el equipo: «${d.texto}».`, modelo: "memoria", costo_usd: 0 }) : falla(d.error ?? "No pude guardarlo.", r.status);
    }
    const r = await alEquipo(env, "contexto", llave, {});
    const d = await r.json() as { documentos?: { datos: Record<string, unknown>; autor: string | null }[]; memoria?: { datos: { texto?: string }; autor: string | null }[]; error?: string };
    if (!r.ok) return falla(d.error ?? "No pude leer la base del equipo.", r.status);
    documentos = revisarDocumentos((d.documentos ?? []).map((x) => ({ ...x.datos, autor: x.autor })), 100_000)
      .sort((a, b) => b.creada_en.localeCompare(a.creada_en));
    memoria = (d.memoria ?? []).map((x) => `- ${texto(x.datos.texto, 500).replace(/\s+/g, " ")}${x.autor ? ` (lo pidió ${texto(x.autor, 40)})` : ""}`);
  }
  const m = motor(env);
  if (m === "simulado") return responder({ respuesta: respuestaSimulada(documentos), modelo: "simulado", costo_usd: 0 });

  const tabla = m === "claude" ? contexto(documentos) : contexto(documentos, CONTEXTO_CLOUDFLARE);
  const datos = { ...tabla, texto: (memoria.length ? `<memoria>\n${memoria.join("\n").slice(0, 20_000)}\n</memoria>\n\n` : "") + tabla.texto };
  const modelo = m === "claude" ? env.MODELO_CHAT ?? MODELO_CHAT : env.MODELO_CLOUDFLARE ?? MODELO_CLOUDFLARE;
  const peticion = peticionChat(datos.texto, revisarHistoria(cuerpo.historia), pregunta, hoyChile(), modelo);
  const r = m === "claude" ? await llamar(env, peticion) : await llamarCloudflare(env.AI!, peticion, modelo, 2048);
  const t = leerRespuestaChat(r);
  if (!t) return falla("No pude responder esa pregunta. Prueba de otra forma.", 422);
  const respuesta = datos.incluidos < documentos.length ? `${t}\n\n(Revisé los ${datos.incluidos} documentos más recientes de ${documentos.length}.)` : t;
  const usado = String(r.model ?? modelo);
  return responder({ respuesta, modelo: usado, costo_usd: m === "claude" ? gasto(usado, r.usage) : 0 });
}

export default {
  async fetch(req: Request, env: Entorno): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const ruta = new URL(req.url).pathname;
    if (req.method === "GET" && (ruta === "/salud" || (ruta === "/" && !env.ASSETS))) return responder({ servicio: "escan-ia", ia: motor(env), equipos: !!env.EQUIPOS });
    const accion = ruta.startsWith("/equipo/") ? ruta.slice(8) as Accion : null;
    const api = ruta === "/leer" || ruta === "/preguntar" || accion !== null;
    if (!api && (req.method === "GET" || req.method === "HEAD") && env.ASSETS) return env.ASSETS.fetch(req);
    if (req.method !== "POST" || !api || (accion !== null && !ACCIONES.includes(accion)) || accion === "contexto" || accion === "recordar") return falla("No encontrado.", 404);

    if (env.ESCAN_CLAVE_APP && !igualDeLento(req.headers.get("X-Escan-Clave") ?? "", env.ESCAN_CLAVE_APP)) return falla("App no autorizada.", 401);
    const aparato = req.headers.get("X-Escan-Aparato") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(aparato)) return falla("Falta el id del teléfono.", 400);
    const freno = accion ? env.FRENO_EQUIPO : ruta === "/leer" ? env.FRENO_LEER : env.FRENO_PREGUNTAR;
    if (freno && !(await freno.limit({ key: aparato })).success) return falla("Vas muy rápido. Espera un minuto e inténtalo de nuevo.", 429);
    // El freno total cuida el cupo de IA; la base del equipo no gasta IA.
    if (!accion && env.FRENO_TOTAL && !(await env.FRENO_TOTAL.limit({ key: "todos" })).success) return falla("Escan está muy ocupado. Inténtalo en un minuto.", 429);

    const cuerpo = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return falla("Cuerpo inválido.", 400);
    const llave = req.headers.get("X-Escan-Equipo") || null;
    try {
      if (accion) {
        const r = await alEquipo(env, accion, llave, cuerpo);
        return new Response(r.body, { status: r.status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
      }
      return ruta === "/leer" ? await leer(env, cuerpo) : await preguntar(env, cuerpo, llave);
    } catch (e) {
      console.error("escan-ia", ruta, e);
      // Se acabó el cupo gratis del día de Cloudflare (se renueva a las 00:00 UTC, 21:00 en Chile).
      if (motor(env) === "cloudflare" && /neuron|quota|limit|3036|4006/i.test(String(e))) {
        return falla("Se acabó el cupo gratis de IA de hoy. Vuelve a intentarlo mañana.", 429);
      }
      return falla("La IA no respondió. Inténtalo de nuevo en un momento.", 502);
    }
  },
};
