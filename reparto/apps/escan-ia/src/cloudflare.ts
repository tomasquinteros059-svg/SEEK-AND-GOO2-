// IA gratis de Cloudflare (Workers AI, cupo diario gratis). Traduce el mismo pedido que se arma para
// Claude al formato de Workers AI (estilo OpenAI) y devuelve la respuesta con la forma de Claude, así la
// lógica de lectura y del chat es una sola.
export const MODELO_CLOUDFLARE = "@cf/meta/llama-4-scout-17b-16e-instruct";
// Llama 4 Scout en Cloudflare recibe hasta unos 131 mil tokens: el chat manda menos datos que a Claude.
export const CONTEXTO_CLOUDFLARE = 150_000;  // letras (≈ 50 mil tokens)

export type IA = { run(modelo: string, entrada: Record<string, unknown>): Promise<unknown> };
type Bloque = { type?: unknown; text?: unknown; source?: unknown };
type Peticion = {
  max_tokens?: number;
  system?: string | Bloque[];
  messages: { role: string; content: string | Bloque[] }[];
  output_config?: { effort?: string; format?: { type: string; schema?: unknown } };
};
const foto = (b: Bloque) => (b.source ?? {}) as { media_type?: string; data?: string };
export type RespuestaComoClaude = { model: string; stop_reason: string; content: { type: "text"; text: string }[]; usage: Record<string, number> };

const textoDe = (c: string | Bloque[] | undefined) =>
  typeof c === "string" ? c : (c ?? []).filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join("\n\n");

export function aCloudflare(p: Peticion, tope = 8192): Record<string, unknown> {
  const messages: Record<string, unknown>[] = [];
  const sistema = textoDe(p.system);
  if (sistema) messages.push({ role: "system", content: sistema });
  for (const m of p.messages) {
    if (typeof m.content === "string") {
      messages.push({ role: m.role, content: m.content });
      continue;
    }
    messages.push({
      role: m.role,
      content: m.content.map((b) => b.type === "image"
        ? { type: "image_url", image_url: { url: `data:${foto(b).media_type ?? "image/jpeg"};base64,${foto(b).data ?? ""}` } }
        : { type: "text", text: String(b.text ?? "") }),
    });
  }
  const entrada: Record<string, unknown> = { messages, max_tokens: Math.min(p.max_tokens ?? tope, tope), temperature: 0.1 };
  const formato = p.output_config?.format;
  if (formato?.type === "json_schema") entrada.response_format = { type: "json_schema", json_schema: formato.schema };
  return entrada;
}

/** Quita el ```json … ``` con que a veces envuelve la respuesta. */
function sinCerco(t: string): string {
  const m = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(t);
  return m ? m[1]! : t.trim();
}

export function deCloudflare(r: unknown, modelo: string): RespuestaComoClaude {
  const o = (r && typeof r === "object" ? r : {}) as { response?: unknown; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  const texto = typeof o.response === "string" ? sinCerco(o.response) : o.response != null ? JSON.stringify(o.response) : "";
  return {
    model: modelo,
    stop_reason: texto ? "end_turn" : "error",
    content: texto ? [{ type: "text", text: texto }] : [],
    usage: { input_tokens: o.usage?.prompt_tokens ?? 0, output_tokens: o.usage?.completion_tokens ?? 0 },
  };
}

export async function llamarCloudflare(ia: IA, peticion: Peticion, modelo = MODELO_CLOUDFLARE, tope?: number): Promise<RespuestaComoClaude> {
  return deCloudflare(await ia.run(modelo, aCloudflare(peticion, tope)), modelo);
}
