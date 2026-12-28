import { describe, expect, it } from "vitest";
import { buscarEncabezados, mapearColumnas } from "./planilla";
import { COLUMNAS_LECTURA, fechaChilena, nombreArchivo, tablaDePlantilla, tablaDesdeLectura } from "./lectura";

describe("tabla desde una lectura de fotos", () => {
  const filas = [
    { cliente: "Jumbo La Florida", direccion: "Av. Vicuña Mackenna 7110", fecha: "", guia: "123", bultos: "12" },
    { cliente: "Líder Maipú", direccion: "Av. Pajaritos 2800", fecha: "27-12-2026", guia: "124", bultos: 3, extra: "x" },
  ];

  it("usa los encabezados de la plantilla y se reconoce como una planilla", () => {
    const t = tablaDesdeLectura(filas, "2026-12-26");
    expect(buscarEncabezados(t)).toBe(0);
    const { faltan } = mapearColumnas(t[0]!);
    expect(faltan).toEqual([]);
    expect(t[0]).toHaveLength(COLUMNAS_LECTURA.length);
    expect(t[0]).not.toContain("Conductor");
  });

  it("completa la fecha que falta y respeta la que vino en el documento", () => {
    const t = tablaDesdeLectura(filas, "2026-12-26");
    const col = t[0]!.indexOf("Fecha");
    expect(t[1]![col]).toBe("26-12-2026");
    expect(t[2]![col]).toBe("27-12-2026");
    expect(t[2]![t[0]!.indexOf("Bultos")]).toBe("3");
  });

  it("convierte fechas ISO a la forma chilena", () => {
    expect(fechaChilena("2026-12-26")).toBe("26-12-2026");
    expect(fechaChilena("26-12-2026")).toBe("26-12-2026");
  });
});

describe("modo lector", () => {
  it("arma la tabla del Excel con las columnas de la plantilla, en orden", () => {
    expect(tablaDePlantilla(["N°", "Total"], [{ Total: "990", "N°": "1" }, { "N°": "2" }])).toEqual([["N°", "Total"], ["1", "990"], ["2", ""]]);
  });
  it("nombre de archivo sin tildes ni símbolos", () => {
    expect(nombreArchivo("Guía de despacho N° 12")).toBe("guia-de-despacho-n-12");
    expect(nombreArchivo("¡¡!!")).toBe("documento");
  });
});
