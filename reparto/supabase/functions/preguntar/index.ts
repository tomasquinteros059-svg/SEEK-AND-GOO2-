// Escan · función `preguntar`: chat con la IA sobre los datos de los documentos leídos.
//
//   POST {pregunta}   con la sesión de la persona. Responde solo con SUS datos (sus documentos leídos)
//                     y guarda la pregunta y la respuesta en mensajes_chat.
//
// Sin ANTHROPIC_API_KEY responde en modo simulado (cuenta documentos y filas).
import { costo } from "../_compartido/leer-documento.ts";
import {
  contexto, leerRespuestaChat, MAX_HISTORIA, MAX_PREGUNTA, MODELO_CHAT, peticionChat, respuestaSimulada,
  type DocumentoLeido, type Mensaje,
} from "../_compartido/preguntar.ts";

const URL_BASE = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLICA = Deno.env.get("SUPABASE_ANON_KEY") ?? SERVICIO;
const CLAVE_IA = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const MODELO = Deno.env.get("MODELO_CHAT") ?? MODELO_CHAT;
const TOPE_DIARIO = 150;

const cabeceras = { apikey: SERVICIO, Authorization: `Bearer ${SERVICIO}`, "Content-Type": "application/json" };
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST",
};
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json" } });

async function rest<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, { ...opciones, headers: { ...cabeceras, ...(opciones.headers ?? {}) } });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${ruta}: ${r.status} ${texto}`);
  return (texto ? JSON.parse(texto) : null) as T;
}

function hoyChile(): string {
  return new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
}

// deno-lint-ignore no-explicit-any
type Cliente = any;

async function preguntarIA(cuerpo: Record<string, unknown>): Promise<Cliente> {
  const { default: Anthropic } = await import("npm:@anthropic-ai/sdk@1.3.0");
  const cliente: Cliente = new Anthropic({ apiKey: CLAVE_IA, timeout: 120_000, maxRetries: 1 });
  try {
    // Si la IA declina por sus filtros de seguridad, el servidor reintenta con otro modelo.
    return await cliente.beta.messages.create({ ...cuerpo, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  } catch (e) {
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    return await cliente.messages.create(cuerpo);  // por si la cuenta no tiene ese beta
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido." }, 405);

  // Quién pregunta: con SU sesión.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const yo = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { apikey: PUBLICA, Authorization: `Bearer ${token}` } });
  if (!yo.ok) return responder({ error: "Necesitas iniciar sesión." }, 401);
  const usuario = (await yo.json() as { id?: string }).id;
  if (!usuario || !/^[0-9a-f-]{36}$/i.test(usuario)) return responder({ error: "Necesitas iniciar sesión." }, 401);

  const { pregunta: bruta } = await req.json().catch(() => ({})) as { pregunta?: unknown };
  const pregunta = String(bruta ?? "").trim().slice(0, MAX_PREGUNTA);
  if (!pregunta) return responder({ error: "Escribe tu pregunta." }, 400);

  try {
    const desde = new Date(Date.now() - 86_400_000).toISOString();
    const hechas = await rest<unknown[]>(`mensajes_chat?usuario_id=eq.${usuario}&rol=eq.usuario&creado_en=gte.${desde}&select=id&limit=${TOPE_DIARIO}`);
    if (hechas.length >= TOPE_DIARIO) return responder({ error: `Llegaste al tope de ${TOPE_DIARIO} preguntas en 24 horas.` }, 429);

    const [espacio] = await rest<{ id: string }[]>(
      `empresas?creada_por=eq.${usuario}&configuracion=cs.${encodeURIComponent('{"personal":true}')}&select=id&order=creada_en&limit=1`);
    const documentos = espacio
      ? await rest<DocumentoLeido[]>(`lecturas?empresa_id=eq.${espacio.id}&modo=neq.entregas&estado=in.(lista,usada)` +
        `&select=id,plantilla,creada_en,nota,columnas,filas&order=creada_en.desc&limit=300`)
      : [];
    const historia = (await rest<Mensaje[]>(`mensajes_chat?usuario_id=eq.${usuario}&select=rol,texto&order=creado_en.desc&limit=${MAX_HISTORIA}`)).reverse();

    let respuesta: string;
    let modelo = "simulado";
    let gasto = 0;
    if (!CLAVE_IA) {
      respuesta = respuestaSimulada(documentos);
    } else {
      const datos = contexto(documentos);
      const r = await preguntarIA(peticionChat(datos.texto, historia, pregunta, hoyChile(), MODELO));
      const texto = leerRespuestaChat(r);
      if (!texto) return responder({ error: "No pude responder esa pregunta. Prueba de otra forma." }, 502);
      respuesta = datos.incluidos < documentos.length
        ? `${texto}\n\n(Revisé tus ${datos.incluidos} documentos más recientes de ${documentos.length}.)`
        : texto;
      modelo = String(r.model ?? MODELO);
      const u = r.usage ?? {};
      // Lo leído de la caché cuesta 10 %, lo que se guarda en ella 125 %.
      gasto = costo(modelo, {
        input_tokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1,
        output_tokens: u.output_tokens ?? 0,
      });
    }

    const ahora = Date.now();
    await rest("mensajes_chat", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify([
        { usuario_id: usuario, rol: "usuario", texto: pregunta, modelo: null, costo_usd: 0, creado_en: new Date(ahora).toISOString() },
        { usuario_id: usuario, rol: "asistente", texto: respuesta, modelo, costo_usd: gasto, creado_en: new Date(ahora + 1).toISOString() },
      ]),
    });
    if (espacio) {
      await rest("acciones_asistente", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          empresa_id: espacio.id, agente: "chat", herramienta: "preguntar", datos: { documentos: documentos.length },
          resultado: { largo: respuesta.length }, modelo, costo_usd: gasto, modo: CLAVE_IA ? "ia" : "simulado",
        }),
      }).catch((e) => console.error("preguntar: auditoría", e));
    }
    return responder({ respuesta, modelo });
  } catch (e) {
    console.error("preguntar", e);
    return responder({ error: "Algo falló. Inténtalo de nuevo." }, 500);
  }
});
