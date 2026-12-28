// Reparto · función `leer-documento`
//
//   POST {accion:"leer", lectura_id}   el panel o la app, con la sesión de quien subió (o un administrador):
//                                      lee las fotos en el momento y devuelve lo leído
//   POST {accion:"barrer"}             el reloj de la base, con la clave de servicio: lee lo que quedó pendiente
//
// Baja las fotos del bucket privado `lecturas`, pregunta a la IA (o usa el modo simulado si no hay
// clave) y guarda las filas en la lectura. NUNCA crea entregas: eso pasa por la vista previa del panel.
import { costo, leerRespuesta, leerSimulado, MODELO_POR_OMISION, peticion, type Foto, type Lectura } from "../_compartido/leer-documento.ts";
import { leerRespuestaPlantilla, leerSimuladoPlantilla, peticionPlantilla, type LecturaPlantilla, type Plantilla } from "../_compartido/leer-plantilla.ts";

const URL_BASE = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CLAVE_IA = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const MODELO = Deno.env.get("MODELO_LECTURAS") ?? MODELO_POR_OMISION;

const cabeceras = { apikey: SERVICIO, Authorization: `Bearer ${SERVICIO}`, "Content-Type": "application/json" };
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST",
};
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json" } });

function igualDeLento(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function rest<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, { ...opciones, headers: { ...cabeceras, ...(opciones.headers ?? {}) } });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${ruta}: ${r.status} ${texto}`);
  return (texto ? JSON.parse(texto) : null) as T;
}

type FilaLectura = {
  id: string; empresa_id: string; creada_por: string | null; estado: string; fotos: string[]; nota: string | null;
  intentos: number; tipo_documento: string | null; filas: unknown; avisos: unknown; error: string | null;
  modo: string; plantilla_id: string | null; plantilla: string | null; columnas: string[] | null;
};
const COLUMNAS = "id,empresa_id,creada_por,estado,fotos,nota,intentos,tipo_documento,filas,avisos,error,modo,plantilla_id,plantilla,columnas";

function hoyChile(): string {
  const p = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date());
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${v("day")}-${v("month")}-${v("year")}`;
}

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function bajarFoto(ruta: string): Promise<Foto | null> {
  const r = await fetch(`${URL_BASE}/storage/v1/object/lecturas/${ruta}`, { headers: { apikey: SERVICIO, Authorization: `Bearer ${SERVICIO}` } });
  if (!r.ok) return null;
  const tipo = (r.headers.get("Content-Type") ?? "image/jpeg").split(";")[0]!;
  return { base64: base64(new Uint8Array(await r.arrayBuffer())), tipo: ["image/jpeg", "image/png", "image/webp"].includes(tipo) ? tipo : "image/jpeg" };
}

// deno-lint-ignore no-explicit-any
type Cliente = any;

async function llamar(cuerpo: Record<string, unknown>): Promise<Cliente> {
  const { default: Anthropic } = await import("npm:@anthropic-ai/sdk@1.3.0");
  const cliente: Cliente = new Anthropic({ apiKey: CLAVE_IA, timeout: 300_000, maxRetries: 1 });
  try {
    // Si la IA declina por sus filtros de seguridad, el servidor reintenta con otro modelo.
    return await cliente.beta.messages.create({ ...cuerpo, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  } catch (e) {
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    return await cliente.messages.create(cuerpo);  // por si la cuenta no tiene ese beta
  }
}

/** Modo lector: llena la plantilla elegida, o la que elija la IA entre las de la persona. */
async function leerConPlantilla(l: FilaLectura, fotos: Foto[], hoy: string) {
  const filtro = l.modo === "plantilla" ? `id=eq.${l.plantilla_id}` : `usuario_id=eq.${l.creada_por}`;
  const plantillas = await rest<Plantilla[]>(`plantillas?${filtro}&select=id,nombre,descripcion,columnas&order=nombre&limit=30`);
  if (plantillas.length === 0) throw new Error("La plantilla ya no existe. Elige otra y vuelve a subir el documento.");
  if (!CLAVE_IA) return { lectura: leerSimuladoPlantilla(plantillas, fotos.length, hoy), uso: undefined, modelo: "simulado" };
  const r = await llamar(peticionPlantilla(fotos, plantillas, { hoy, nota: l.nota }, MODELO));
  const lectura: LecturaPlantilla | null = leerRespuestaPlantilla(r, plantillas);
  if (!lectura) throw new Error("No pude leer el documento. Prueba con fotos más nítidas.");
  return { lectura, uso: r.usage as { input_tokens: number; output_tokens: number }, modelo: String(r.model ?? MODELO) };
}

async function preguntarIA(fotos: Foto[], contexto: { empresa: string; hoy: string; nota: string | null }) {
  const r = await llamar(peticion(fotos, contexto, MODELO));
  return { lectura: leerRespuesta(r), uso: r.usage as { input_tokens: number; output_tokens: number }, modelo: String(r.model ?? MODELO) };
}

function auditar(empresa: string, id: string, fotos: number, resultado: unknown, modelo: string, uso?: { input_tokens: number; output_tokens: number }) {
  return rest("acciones_asistente", {
    method: "POST", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      empresa_id: empresa, agente: "lecturas", herramienta: "leer_documento",
      datos: { lectura_id: id, fotos }, resultado,
      modelo, tokens_entrada: uso?.input_tokens ?? null, tokens_salida: uso?.output_tokens ?? null, costo_usd: costo(modelo, uso),
      modo: CLAVE_IA ? "ia" : "simulado",
    }),
  }).catch((e) => console.error("leer-documento: auditoría", e));
}

/** Toma la lectura (solo si está pendiente: nunca dos veces a la vez) y la lee. */
async function leer(id: string): Promise<FilaLectura | null> {
  const [l] = await rest<FilaLectura[]>(`lecturas?id=eq.${id}&estado=eq.pendiente&select=${COLUMNAS}`, {
    method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ estado: "leyendo", actualizada_en: new Date().toISOString() }),
  });
  if (!l) return null;
  // Se cuenta el intento aparte (PostgREST no suma en el PATCH).
  await rest(`lecturas?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ intentos: l.intentos + 1 }) });

  try {
    const [empresa] = await rest<{ nombre: string }[]>(`empresas?id=eq.${l.empresa_id}&select=nombre`);
    const fotos = (await Promise.all(l.fotos.map(bajarFoto))).filter((f): f is Foto => f !== null);
    if (fotos.length === 0) throw new Error("No encontré las fotos. Vuelve a subirlas.");
    const contexto = { empresa: empresa?.nombre ?? "", hoy: hoyChile(), nota: l.nota };

    if (l.modo !== "entregas") {
      const x = await leerConPlantilla(l, fotos, contexto.hoy);
      if (x.lectura.filas.length === 0 && x.lectura.avisos.length === 0) x.lectura.avisos.push("No encontré datos para la plantilla en el documento.");
      const cambios = {
        estado: "lista", plantilla_id: x.lectura.plantilla.id, plantilla: x.lectura.plantilla.nombre, columnas: x.lectura.columnas,
        filas: x.lectura.filas, avisos: x.lectura.avisos, modelo: x.modelo, costo_usd: costo(x.modelo, x.uso), error: null,
        actualizada_en: new Date().toISOString(),
      };
      await rest(`lecturas?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(cambios) });
      await auditar(l.empresa_id, id, fotos.length, { plantilla: x.lectura.plantilla.nombre, filas: x.lectura.filas.length, avisos: x.lectura.avisos }, x.modelo, x.uso);
      return { ...l, ...cambios };
    }

    let lectura: Lectura | null;
    let uso: { input_tokens: number; output_tokens: number } | undefined;
    let modelo = "simulado";
    if (!CLAVE_IA) {
      lectura = leerSimulado(fotos.length, contexto.hoy);
    } else {
      const x = await preguntarIA(fotos, contexto);
      lectura = x.lectura;
      uso = x.uso;
      modelo = x.modelo;
      if (!lectura) throw new Error("No pude leer el documento. Prueba con fotos más nítidas.");
    }
    if (lectura.filas.length === 0 && lectura.avisos.length === 0) lectura.avisos.push("No encontré entregas en el documento.");

    const cambios = {
      estado: "lista", tipo_documento: lectura.tipo_documento, filas: lectura.filas, avisos: lectura.avisos,
      modelo, costo_usd: costo(modelo, uso), error: null, actualizada_en: new Date().toISOString(),
    };
    await rest(`lecturas?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(cambios) });
    await auditar(l.empresa_id, id, fotos.length, { tipo_documento: lectura.tipo_documento, filas: lectura.filas.length, avisos: lectura.avisos }, modelo, uso);
    return { ...l, ...cambios };
  } catch (e) {
    const agotado = l.intentos + 1 >= 3;
    const mensaje = e instanceof Error && !e.message.includes("/rest/v1/") ? e.message : "Falló la lectura.";
    await rest(`lecturas?id=eq.${id}`, {
      method: "PATCH", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ estado: agotado ? "error" : "pendiente", error: mensaje.slice(0, 300), actualizada_en: new Date().toISOString() }),
    }).catch(() => {});
    console.error("leer-documento", id, e);
    return null;
  }
}

const publico = (l: FilaLectura) => ({
  id: l.id, estado: l.estado, tipo_documento: l.tipo_documento, plantilla: l.plantilla, columnas: l.columnas, filas: l.filas, avisos: l.avisos, error: l.error,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido." }, 405);
  const cuerpo = await req.json().catch(() => ({})) as { accion?: string; lectura_id?: string };
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");

  if (cuerpo.accion === "barrer") {
    if (!SERVICIO || !igualDeLento(token, SERVICIO)) return responder({ error: "Esta acción la hace el servidor." }, 403);
    const pendientes = await rest<{ id: string }[]>(
      `lecturas?estado=eq.pendiente&intentos=lt.3&creada_en=lt.${new Date(Date.now() - 60_000).toISOString()}&select=id&order=creada_en&limit=5`);
    let hechas = 0;
    for (const p of pendientes) if (await leer(p.id)) hechas++;  // de a una: no saturar la IA
    return responder({ tomadas: pendientes.length, hechas });
  }

  if (cuerpo.accion === "leer" && cuerpo.lectura_id && /^[0-9a-f-]{36}$/i.test(cuerpo.lectura_id)) {
    // Quien pide debe ver la lectura con SU sesión (la subió, o es administrador de la empresa).
    const visible = await fetch(`${URL_BASE}/rest/v1/lecturas?id=eq.${cuerpo.lectura_id}&select=id`, {
      headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? SERVICIO, Authorization: `Bearer ${token}` },
    });
    if (visible.status === 401) return responder({ error: "Sesión inválida." }, 401);
    const filas = visible.ok ? await visible.json() as unknown[] : [];
    if (filas.length === 0) return responder({ error: "No encontré esa lectura." }, 404);

    const leida = await leer(cuerpo.lectura_id);
    if (leida) return responder(publico(leida));
    // Ya la estaba leyendo otro (el reloj) o falló: se devuelve el estado actual.
    const [actual] = await rest<FilaLectura[]>(`lecturas?id=eq.${cuerpo.lectura_id}&select=${COLUMNAS}`);
    return responder(actual ? publico(actual) : { error: "No encontré esa lectura." }, actual ? 200 : 404);
  }

  return responder({ error: "No conozco esa acción." }, 400);
});
