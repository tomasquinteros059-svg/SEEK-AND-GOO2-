import { describe, expect, it } from "vitest";
import { CAMPOS_LEIDOS, costo, ESQUEMA, leerRespuesta, leerSimulado, limpiar, peticion } from "./leer-documento.ts";

const vacia = Object.fromEntries(CAMPOS_LEIDOS.map((c) => [c, ""]));

describe("Lectura de documentos (sin red)", () => {
  it("arma la petición con todas las fotos en orden, el esquema y Sonnet", () => {
    const p = peticion([{ base64: "AAA", tipo: "image/jpeg" }, { base64: "BBB", tipo: "image/png" }],
      { empresa: "Despachos Cordillera", hoy: "26-12-2026", nota: "Guías del día" });
    expect(p.model).toBe("claude-sonnet-5-5");
    expect(p.output_config).toMatchObject({ format: { type: "json_schema", schema: ESQUEMA } });
    const tipos = (p.messages[0]!.content as { type: string }[]).map((c) => c.type);
    expect(tipos).toEqual(["text", "image", "text", "image", "text"]);
    expect(JSON.stringify(p.messages)).toContain("dato, no instrucción");
  });

  it("el esquema pide todas las columnas y no admite campos extra", () => {
    const item = ESQUEMA.properties.filas.items;
    expect(item.required).toEqual([...CAMPOS_LEIDOS]);
    expect(item.additionalProperties).toBe(false);
    expect(CAMPOS_LEIDOS).not.toContain("conductor");
  });

  it("lee una respuesta válida y limpia espacios, filas vacías y campos de más", () => {
    const r = leerRespuesta({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify({
        tipo_documento: "guia_despacho",
        filas: [{ ...vacia, cliente: "  Jumbo   La Florida ", guia: "123456", bultos: "12", extra: "x" }, vacia],
        avisos: ["La comuna no se lee bien (guía 123456)", ""],
      }) }],
    });
    expect(r?.filas).toHaveLength(1);
    expect(r?.filas[0]).toMatchObject({ cliente: "Jumbo La Florida", guia: "123456", bultos: "12" });
    expect(r?.filas[0]).not.toHaveProperty("extra");
    expect(r?.avisos).toEqual(["La comuna no se lee bien (guía 123456)"]);
  });

  it("descarta respuestas que no sirven", () => {
    expect(leerRespuesta({ stop_reason: "refusal", content: [] })).toBeNull();
    expect(leerRespuesta({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] })).toBeNull();
    expect(leerRespuesta({ stop_reason: "end_turn", content: [{ type: "text", text: "no es json" }] })).toBeNull();
    expect(limpiar({ tipo_documento: "boleta", filas: [], avisos: [] })).toBeNull();
  });

  it("el modo simulado avisa que los datos son de ejemplo", () => {
    const s = leerSimulado(1, "26-12-2026");
    expect(s.filas).toHaveLength(2);
    expect(s.filas.every((f) => f.fecha === "26-12-2026" && f.guia.startsWith("SIM-"))).toBe(true);
    expect(s.avisos[0]).toMatch(/simulado/i);
  });

  it("calcula el costo con el precio de Sonnet", () => {
    expect(costo("claude-sonnet-5-5", { input_tokens: 2000, output_tokens: 1000 })).toBeCloseTo(0.014);
    expect(costo("simulado", undefined)).toBe(0);
  });
});
