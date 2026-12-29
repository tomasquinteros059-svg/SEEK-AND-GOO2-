// Escan · servidor de IA (Cloudflare Workers).
//
//   POST /leer        {fotos:[{base64,tipo}], plantillas:[…], nota}   lee el documento y llena la plantilla
//                     (si llegan varias plantillas, la IA elige la que corresponde)
//   POST /preguntar   {documentos:[…], historia:[…], pregunta}        chat sobre los datos de la persona
//
// No guarda nada: los documentos, las plantillas y el chat viven en el teléfono. Solo guarda la clave
// de la IA (secreto ANTHROPIC_API_KEY). Sin clave responde en modo simulado (para probar sin gastar).
// Solo exporta el manejador (Cloudflare trata cada export como un punto de entrada).
// Cada llamada trae la clave de la app (X-Escan-Clave) y el id del teléfono (X-Escan-Aparato), que se
// usa para frenar el uso descontrolado.
import Anthropic from "@anthropic-ai/sdk";
import { costo } from "../../../supabase/functions/_compartido/leer-documento.ts";
import { leerRespuestaPlantilla, leerSimuladoPlantilla, peticionPlantilla } from "../../../supabase/functions/_compartido/leer-plantilla.ts";
import { contexto, leerRespuestaChat, MAX_PREGUNTA, MODELO_CHAT, peticionChat, respuestaSimulada } from "../../../supabase/functions/_compartido/preguntar.ts";
import { revisarDocumentos, revisarFotos, revisarHistoria, revisarPlantillas, texto, TOPE_FOTOS } from "./revisar";

type Freno = { limit(o: { key: string }): Promise<{ success: boolean }> };
export type Entorno = {
  ANTHROPIC_API_KEY?: string;
  ESCAN_CLAVE_APP?: string;     // si está, cada llamada debe traerla
  MODELO_LECTURAS?: string;
  MODELO_CHAT?: string;
  FRENO_LEER?: Freno;
  FRENO_PREGUNTAR?: Freno;
  FRENO_TOTAL?: Freno;
};

const MODELO_LECTURAS = "claude-sonnet-5-5";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-escan-clave, x-escan-aparato",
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

async function leer(env: Entorno, cuerpo: Record<string, unknown>): Promise<Response> {
  const fotos = revisarFotos(cuerpo.fotos);
  if (!fotos) return falla(`Manda entre 1 y ${TOPE_FOTOS} fotos (JPG o PNG, de hasta 2 MB cada una).`, 400);
  const plantillas = revisarPlantillas(cuerpo.plantillas);
  if (!plantillas) return falla("Plantillas inválidas.", 400);
  const nota = texto(cuerpo.nota, 500).trim() || null;
  const hoy = hoyChile();

  if (!env.ANTHROPIC_API_KEY) {
    const s = leerSimuladoPlantilla(plantillas, fotos.length, hoy);
    return responder({ plantilla_id: s.plantilla.id, plantilla: s.plantilla.nombre, columnas: s.columnas, filas: s.filas, avisos: s.avisos, modelo: "simulado", costo_usd: 0 });
  }
  const modelo = env.MODELO_LECTURAS ?? MODELO_LECTURAS;
  const r = await llamar(env, peticionPlantilla(fotos, plantillas, { hoy, nota }, modelo));
  const l = leerRespuestaPlantilla(r, plantillas);
  if (!l) return falla("No pude leer el documento. Prueba con fotos más nítidas, de frente y con buena luz.", 422);
  if (l.filas.length === 0 && l.avisos.length === 0) l.avisos.push("No encontré datos para la plantilla en el documento.");
  const usado = String(r.model ?? modelo);
  return responder({ plantilla_id: l.plantilla.id, plantilla: l.plantilla.nombre, columnas: l.columnas, filas: l.filas, avisos: l.avisos, modelo: usado, costo_usd: gasto(usado, r.usage) });
}

async function preguntar(env: Entorno, cuerpo: Record<string, unknown>): Promise<Response> {
  const pregunta = texto(cuerpo.pregunta, MAX_PREGUNTA).trim();
  if (!pregunta) return falla("Escribe tu pregunta.", 400);
  const documentos = revisarDocumentos(cuerpo.documentos);
  if (!env.ANTHROPIC_API_KEY) return responder({ respuesta: respuestaSimulada(documentos), modelo: "simulado", costo_usd: 0 });

  const datos = contexto(documentos);
  const modelo = env.MODELO_CHAT ?? MODELO_CHAT;
  const r = await llamar(env, peticionChat(datos.texto, revisarHistoria(cuerpo.historia), pregunta, hoyChile(), modelo));
  const t = leerRespuestaChat(r);
  if (!t) return falla("No pude responder esa pregunta. Prueba de otra forma.", 422);
  const respuesta = datos.incluidos < documentos.length ? `${t}\n\n(Revisé tus ${datos.incluidos} documentos más recientes de ${documentos.length}.)` : t;
  const usado = String(r.model ?? modelo);
  return responder({ respuesta, modelo: usado, costo_usd: gasto(usado, r.usage) });
}

export default {
  async fetch(req: Request, env: Entorno): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const ruta = new URL(req.url).pathname;
    if (req.method === "GET" && ruta === "/") return responder({ servicio: "escan-ia", ia: env.ANTHROPIC_API_KEY ? "lista" : "simulado" });
    if (req.method !== "POST" || (ruta !== "/leer" && ruta !== "/preguntar")) return falla("No encontrado.", 404);

    if (env.ESCAN_CLAVE_APP && !igualDeLento(req.headers.get("X-Escan-Clave") ?? "", env.ESCAN_CLAVE_APP)) return falla("App no autorizada.", 401);
    const aparato = req.headers.get("X-Escan-Aparato") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(aparato)) return falla("Falta el id del teléfono.", 400);
    const freno = ruta === "/leer" ? env.FRENO_LEER : env.FRENO_PREGUNTAR;
    if (freno && !(await freno.limit({ key: aparato })).success) return falla("Vas muy rápido. Espera un minuto e inténtalo de nuevo.", 429);
    if (env.FRENO_TOTAL && !(await env.FRENO_TOTAL.limit({ key: "todos" })).success) return falla("Escan está muy ocupado. Inténtalo en un minuto.", 429);

    const cuerpo = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!cuerpo || typeof cuerpo !== "object") return falla("Cuerpo inválido.", 400);
    try {
      return ruta === "/leer" ? await leer(env, cuerpo) : await preguntar(env, cuerpo);
    } catch (e) {
      console.error("escan-ia", ruta, e);
      return falla("La IA no respondió. Inténtalo de nuevo en un momento.", 502);
    }
  },
};
