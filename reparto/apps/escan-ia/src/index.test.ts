import { describe, expect, it } from "vitest";
import servidor, { type Entorno } from "./index";
import { revisarFotos, revisarPlantillas } from "./revisar";

const aparato = "8d2c1f40-6a51-4c1e-9d3e-1b2a3c4d5e6f";
const factura = { id: "f", nombre: "Factura", descripcion: "", columnas: ["N° factura", "Fecha", "Total"] };
const foto = { base64: "/9j/4AAQSkZJRgABAQ", tipo: "image/jpeg" };

function pedir(ruta: string, cuerpo: unknown, env: Entorno = {}, cabeceras: Record<string, string> = { "X-Escan-Aparato": aparato }) {
  return servidor.fetch(new Request(`https://escan.test${ruta}`, { method: "POST", body: JSON.stringify(cuerpo), headers: { "Content-Type": "application/json", ...cabeceras } }), env);
}

describe("servidor de IA de Escan", () => {
  it("sin clave de IA lee en modo simulado con las columnas de la plantilla", async () => {
    const r = await pedir("/leer", { fotos: [foto, foto], plantillas: [factura], nota: "x" });
    expect(r.status).toBe(200);
    const d = await r.json() as { plantilla: string; columnas: string[]; filas: Record<string, string>[]; modelo: string };
    expect(d).toMatchObject({ plantilla: "Factura", columnas: ["N° factura", "Fecha", "Total"], modelo: "simulado" });
    expect(d.filas).toHaveLength(4);
  });

  it("el chat en modo simulado cuenta los documentos que manda el teléfono", async () => {
    const r = await pedir("/preguntar", { pregunta: "¿Cuánto suman?", documentos: [{ id: "1", plantilla: "Factura", creada_en: "2026-12-28T12:00:00Z", columnas: ["Total"], filas: [{ Total: "1" }, { Total: "2" }] }] });
    expect(((await r.json()) as { respuesta: string }).respuesta).toMatch(/1 documento leído con 2 filas \(Factura\)/);
  });

  it("pide la clave de la app si está configurada, y el id del teléfono", async () => {
    expect((await pedir("/leer", {}, { ESCAN_CLAVE_APP: "abc" })).status).toBe(401);
    expect((await pedir("/leer", { fotos: [foto], plantillas: [factura] }, { ESCAN_CLAVE_APP: "abc" }, { "X-Escan-Aparato": aparato, "X-Escan-Clave": "abc" })).status).toBe(200);
    expect((await pedir("/leer", {}, {}, {})).status).toBe(400);
  });

  it("frena al teléfono que se pasa del límite", async () => {
    const env: Entorno = { FRENO_PREGUNTAR: { limit: async () => ({ success: false }) } };
    expect((await pedir("/preguntar", { pregunta: "hola" }, env)).status).toBe(429);
  });

  it("rechaza fotos y plantillas inválidas", () => {
    expect(revisarFotos([])).toBeNull();
    expect(revisarFotos(Array(11).fill(foto))).toBeNull();
    expect(revisarFotos([{ base64: "no es base64 ¿?" }])).toBeNull();
    expect(revisarPlantillas([{ nombre: "A", columnas: [] }])).toBeNull();
    expect(revisarPlantillas([factura, factura])).toBeNull();
    expect(revisarPlantillas([factura])).toHaveLength(1);
  });

  it("responde 404 a lo que no conoce y dice si la IA está lista", async () => {
    expect((await pedir("/otra", {})).status).toBe(404);
    const r = await servidor.fetch(new Request("https://escan.test/"), { ANTHROPIC_API_KEY: "x" });
    expect(await r.json()).toEqual({ servicio: "escan-ia", ia: "claude", equipos: false });
  });

  it("sin clave de Claude usa la IA gratis de Cloudflare: manda las fotos y lee la plantilla", async () => {
    const pedidos: { modelo: string; entrada: Record<string, any> }[] = [];
    const AI = { run: async (modelo: string, entrada: Record<string, unknown>) => {
      pedidos.push({ modelo, entrada });
      return { response: '```json\n{"plantilla":"Factura","filas":[{"c1":"123","c2":"28-12-2026","c3":"$10.000"}],"avisos":[]}\n```' };
    } };
    const r = await pedir("/leer", { fotos: [foto], plantillas: [factura] }, { AI });
    expect(r.status).toBe(200);
    const d = await r.json() as { filas: Record<string, string>[]; modelo: string; costo_usd: number };
    expect(d.modelo).toBe("@cf/meta/llama-4-scout-17b-16e-instruct");
    expect(d.costo_usd).toBe(0);
    expect(d.filas).toEqual([{ "N° factura": "123", Fecha: "28-12-2026", Total: "$10.000" }]);
    const mensajes = pedidos[0]!.entrada.messages;
    expect(mensajes[0].role).toBe("system");
    expect(mensajes[1].content.some((b: any) => b.image_url?.url === `data:image/jpeg;base64,${foto.base64}`)).toBe(true);
    expect(pedidos[0]!.entrada.response_format.type).toBe("json_schema");
  });

  it("el chat usa Cloudflare y avisa cuando se acaba el cupo gratis", async () => {
    const bien = { run: async () => ({ response: "Suman $3." }) };
    const r = await pedir("/preguntar", { pregunta: "¿Cuánto suman?", documentos: [] }, { AI: bien });
    expect(await r.json()).toMatchObject({ respuesta: "Suman $3.", costo_usd: 0 });
    const sinCupo = { run: async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); } };
    const r2 = await pedir("/preguntar", { pregunta: "hola" }, { AI: sinCupo });
    expect(r2.status).toBe(429);
    expect(((await r2.json()) as { error: string }).error).toMatch(/cupo gratis/);
  });
});
