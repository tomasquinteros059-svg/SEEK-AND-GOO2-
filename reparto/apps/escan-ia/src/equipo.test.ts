// Pruebas de la base de un equipo, con SQLite de Node en lugar del de Cloudflare.
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Sql } from "./base";
import { EquipoEscan } from "./equipo";
import servidor, { type Entorno } from "./index";

const sqlite = (): Sql => {
  const db = new DatabaseSync(":memory:");
  return { exec: (q, ...v) => { const r = db.prepare(q).all(...(v as never[])); return { toArray: () => r as Record<string, unknown>[] }; } };
};
function entorno(): Entorno {
  const objetos = new Map<string, EquipoEscan>();
  return {
    EQUIPOS: {
      idFromName: (n) => n,
      get: (id) => {
        const k = String(id);
        if (!objetos.has(k)) objetos.set(k, new EquipoEscan({ storage: { sql: sqlite() } }));
        return objetos.get(k)!;
      },
    },
  };
}
const aparato = "8d2c1f40-6a51-4c1e-9d3e-1b2a3c4d5e6f";
async function pedir(env: Entorno, ruta: string, cuerpo: unknown, llave?: string) {
  const r = await servidor.fetch(new Request(`https://escan.test${ruta}`, {
    method: "POST", body: JSON.stringify(cuerpo),
    headers: { "Content-Type": "application/json", "X-Escan-Aparato": aparato, ...(llave ? { "X-Escan-Equipo": llave } : {}) },
  }), env);
  return { estado: r.status, datos: await r.json() as Record<string, any> };
}
const doc = (id: string, total: string, creada = "2026-11-10T12:00:00Z") =>
  ({ coleccion: "documentos", id, datos: { id, plantilla: "Ventas", creada_en: creada, nota: null, columnas: ["Cliente", "Total"], filas: [{ Cliente: "Lo Prado", Total: total }] } });

describe("base de un equipo", () => {
  it("crea el equipo, invita, y los dos teléfonos ven lo mismo", async () => {
    const env = entorno();
    const ana = await pedir(env, "/equipo/crear", { nombre: "Ferretería", persona: "Ana" });
    expect(ana.estado).toBe(200);
    expect(ana.datos).toMatchObject({ nombre: "Ferretería", miembros: ["Ana"] });
    expect(ana.datos.llave).not.toBe(ana.datos.invitacion);

    const beto = await pedir(env, "/equipo/unirse", { invitacion: ana.datos.invitacion, persona: "Beto" });
    expect(beto.datos).toMatchObject({ nombre: "Ferretería", miembros: ["Ana", "Beto"] });
    // La invitación no sirve como llave, ni una llave inventada.
    expect((await pedir(env, "/equipo/cambios", { desde: 0 }, ana.datos.invitacion)).estado).toBe(401);
    expect((await pedir(env, "/equipo/cambios", { desde: 0 }, `${ana.datos.llave.split(".")[0]}.${"x".repeat(32)}`)).estado).toBe(401);

    const g = await pedir(env, "/equipo/guardar", { cambios: [doc("d1", "$1.000")] }, beto.datos.llave);
    expect(g.estado).toBe(200);
    const c = await pedir(env, "/equipo/cambios", { desde: 0 }, ana.datos.llave);
    expect(c.datos.filas).toHaveLength(1);
    expect(c.datos.filas[0]).toMatchObject({ coleccion: "documentos", id: "d1", autor: "Beto" });

    // Solo lo nuevo, y lo borrado llega como null.
    await pedir(env, "/equipo/guardar", { cambios: [{ coleccion: "documentos", id: "d1", datos: null }] }, ana.datos.llave);
    const c2 = await pedir(env, "/equipo/cambios", { desde: c.datos.hasta }, beto.datos.llave);
    expect(c2.datos.filas).toEqual([expect.objectContaining({ id: "d1", datos: null, autor: "Ana" })]);

    // Invitación nueva: la anterior deja de servir.
    const inv = await pedir(env, "/equipo/invitar", {}, ana.datos.llave);
    expect((await pedir(env, "/equipo/unirse", { invitacion: ana.datos.invitacion, persona: "Caro" })).estado).toBe(403);
    expect((await pedir(env, "/equipo/unirse", { invitacion: inv.datos.invitacion, persona: "Caro" })).estado).toBe(200);
    // Otro equipo no ve nada de este.
    const otro = await pedir(env, "/equipo/crear", { nombre: "Otro", persona: "Dani" });
    expect((await pedir(env, "/equipo/cambios", { desde: 0 }, otro.datos.llave)).datos.filas).toHaveLength(0);
  });

  it("rechaza cambios inválidos y rutas internas", async () => {
    const env = entorno();
    const ana = await pedir(env, "/equipo/crear", { nombre: "Equipo", persona: "Ana" });
    expect((await pedir(env, "/equipo/guardar", { cambios: [{ coleccion: "otra", id: "a", datos: {} }] }, ana.datos.llave)).estado).toBe(400);
    expect((await pedir(env, "/equipo/guardar", { cambios: [{ coleccion: "documentos", id: "../a", datos: {} }] }, ana.datos.llave)).estado).toBe(400);
    expect((await pedir(env, "/equipo/contexto", {}, ana.datos.llave)).estado).toBe(404);
    expect((await pedir(env, "/equipo/crear", { nombre: "x", persona: "Ana" })).estado).toBe(400);
  });

  it("el chat del equipo usa la base del equipo y su memoria", async () => {
    const env = entorno();
    const ana = await pedir(env, "/equipo/crear", { nombre: "Equipo", persona: "Ana" });
    await pedir(env, "/equipo/guardar", { cambios: [doc("d1", "$1.000"), doc("d2", "$2.000")] }, ana.datos.llave);
    // Modo simulado: cuenta lo que hay en la base (el teléfono no manda documentos).
    const r = await pedir(env, "/preguntar", { pregunta: "¿Cuánto vendimos?", documentos: [] }, ana.datos.llave);
    expect(r.datos.respuesta).toMatch(/2 documentos leídos con 2 filas/);
    const m = await pedir(env, "/preguntar", { pregunta: "Recuerda que Lo Prado es nuestro mejor cliente" }, ana.datos.llave);
    expect(m.datos.respuesta).toMatch(/lo recordaré para todo el equipo: «Lo Prado es nuestro mejor cliente»/);
    const c = await pedir(env, "/equipo/cambios", { desde: 0 }, ana.datos.llave);
    expect(c.datos.filas.find((f: { coleccion: string }) => f.coleccion === "memoria")).toMatchObject({ autor: "Ana", datos: { texto: "Lo Prado es nuestro mejor cliente" } });
  });

  it("con IA, la memoria y quién subió cada documento van en los datos", async () => {
    const env = entorno();
    let enviado = "";
    env.AI = { run: async (_m: string, p: { messages: { content: string }[] }) => { enviado = p.messages.map((x) => x.content).join("\n"); return { response: "ok" }; } } as never;
    const ana = await pedir(env, "/equipo/crear", { nombre: "Equipo", persona: "Ana" });
    await pedir(env, "/equipo/guardar", { cambios: [doc("d1", "$1.000")] }, ana.datos.llave);
    await pedir(env, "/preguntar", { pregunta: "recuerda: la meta es $5.000" }, ana.datos.llave);
    const r = await pedir(env, "/preguntar", { pregunta: "resumen de ventas de los últimos 6 meses" }, ana.datos.llave);
    expect(r.estado).toBe(200);
    expect(enviado).toContain("<memoria>\n- la meta es $5.000 (lo pidió Ana)");
    expect(enviado).toContain('por="Ana"');
  });
});
