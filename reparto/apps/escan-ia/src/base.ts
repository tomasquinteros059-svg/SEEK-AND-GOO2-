// Escan · la base de un equipo: plantillas, documentos y memoria que comparten sus teléfonos.
// Cada equipo vive en su propio Durable Object de Cloudflare (con SQLite, plan gratis), así que un
// equipo nunca ve los datos de otro. Aquí está la lógica, sin nada de Cloudflare, para poder probarla.
//
// Nadie tiene cuenta: al crear el equipo o unirse, el teléfono recibe una llave propia
// («<equipo>.<secreto>») que guarda y manda en cada llamada. El enlace de invitación es otra llave
// («<equipo>.<secreto de invitación>») que solo sirve para unirse.

/** Lo mínimo de `ctx.storage.sql` de Cloudflare que se usa. */
export type Sql = { exec(consulta: string, ...valores: unknown[]): { toArray(): Record<string, unknown>[] } };

export const COLECCIONES = ["plantillas", "documentos", "memoria"] as const;
export type Coleccion = (typeof COLECCIONES)[number];
export type Cambio = { coleccion: Coleccion; id: string; datos: Record<string, unknown> | null };
export type Fila = { coleccion: Coleccion; id: string; datos: Record<string, unknown> | null; actualizado: number; autor: string | null };

export const TOPE_FILA = 200_000;        // letras por documento, plantilla o dato de memoria
export const TOPE_FILAS = 100_000;       // filas por equipo (el espacio gratis alcanza de sobra)
export const TOPE_CAMBIOS = 200;         // cambios por llamada
export const TOPE_MIEMBROS = 50;

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export class ErrorBase extends Error {
  constructor(mensaje: string, readonly estado = 400) { super(mensaje); }
}

async function resumen(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function secreto(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const nombreValido = (x: unknown, n = 40) => String(x ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

export class Base {
  constructor(private sql: Sql, private ahora: () => number = Date.now) {
    sql.exec(`CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS miembros (llave TEXT PRIMARY KEY, nombre TEXT NOT NULL, creado INTEGER NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS filas (coleccion TEXT NOT NULL, id TEXT NOT NULL, datos TEXT, actualizado INTEGER NOT NULL,
      autor TEXT, PRIMARY KEY (coleccion, id))`);
    sql.exec(`CREATE INDEX IF NOT EXISTS filas_por_fecha ON filas (actualizado)`);
  }

  private ajuste(clave: string): string | null {
    return (this.sql.exec(`SELECT valor FROM ajustes WHERE clave = ?`, clave).toArray()[0]?.valor as string | undefined) ?? null;
  }
  private fijar(clave: string, valor: string) {
    this.sql.exec(`INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor`, clave, valor);
  }
  /** Marca de tiempo siempre creciente (dos cambios en el mismo milisegundo no se pisan). */
  private marca(): number {
    const t = Math.max(this.ahora(), Number(this.ajuste("ultima") ?? 0) + 1);
    this.fijar("ultima", String(t));
    return t;
  }
  private async nuevoMiembro(persona: string): Promise<string> {
    const n = Number(this.sql.exec(`SELECT COUNT(*) AS n FROM miembros`).toArray()[0]?.n ?? 0);
    if (n >= TOPE_MIEMBROS) throw new ErrorBase(`El equipo ya tiene ${TOPE_MIEMBROS} personas.`, 409);
    const s = secreto();
    this.sql.exec(`INSERT INTO miembros (llave, nombre, creado) VALUES (?, ?, ?)`, await resumen(s), persona, this.ahora());
    return s;
  }

  /** Crea el equipo (solo si este objeto está vacío). Devuelve el secreto de la persona y el de la invitación. */
  async crear(nombreEquipo: unknown, persona: unknown): Promise<{ llave: string; invitacion: string }> {
    if (this.ajuste("nombre")) throw new ErrorBase("Ese equipo ya existe.", 409);
    const n = nombreValido(nombreEquipo, 60), p = nombreValido(persona);
    if (n.length < 2) throw new ErrorBase("Escribe el nombre del equipo.");
    if (p.length < 2) throw new ErrorBase("Escribe tu nombre.");
    const invitacion = secreto();
    this.fijar("nombre", n);
    this.fijar("invitacion", await resumen(invitacion));
    return { llave: await this.nuevoMiembro(p), invitacion };
  }

  async unirse(invitacion: unknown, persona: unknown): Promise<{ llave: string; nombre: string }> {
    const guardada = this.ajuste("invitacion");
    if (!guardada || typeof invitacion !== "string" || (await resumen(invitacion)) !== guardada) throw new ErrorBase("El enlace de invitación no sirve. Pide uno nuevo.", 403);
    const p = nombreValido(persona);
    if (p.length < 2) throw new ErrorBase("Escribe tu nombre.");
    return { llave: await this.nuevoMiembro(p), nombre: this.ajuste("nombre")! };
  }

  /** Quién es el dueño de la llave, o error 401. */
  async quien(llave: unknown): Promise<string> {
    if (typeof llave !== "string" || !llave) throw new ErrorBase("Falta la llave del equipo.", 401);
    const fila = this.sql.exec(`SELECT nombre FROM miembros WHERE llave = ?`, await resumen(llave)).toArray()[0];
    if (!fila) throw new ErrorBase("Esta llave ya no es del equipo. Vuelve a unirte con un enlace.", 401);
    return String(fila.nombre);
  }

  /** Invitación nueva: el enlace anterior deja de servir. */
  async nuevaInvitacion(): Promise<string> {
    const s = secreto();
    this.fijar("invitacion", await resumen(s));
    return s;
  }

  async salir(llave: string) {
    this.sql.exec(`DELETE FROM miembros WHERE llave = ?`, await resumen(llave));
  }

  info() {
    const miembros = this.sql.exec(`SELECT nombre FROM miembros ORDER BY creado`).toArray().map((m) => String(m.nombre));
    const filas = Number(this.sql.exec(`SELECT COUNT(*) AS n FROM filas WHERE datos IS NOT NULL`).toArray()[0]?.n ?? 0);
    return { nombre: this.ajuste("nombre") ?? "", miembros, filas };
  }

  guardar(cambios: unknown, autor: string): number {
    if (!Array.isArray(cambios) || cambios.length > TOPE_CAMBIOS) throw new ErrorBase(`Manda entre 0 y ${TOPE_CAMBIOS} cambios.`);
    const limpios: { coleccion: Coleccion; id: string; texto: string | null }[] = [];
    for (const c of cambios as Record<string, unknown>[]) {
      if (!c || !COLECCIONES.includes(c.coleccion as Coleccion) || typeof c.id !== "string" || !ID.test(c.id)) throw new ErrorBase("Cambio inválido.");
      if (c.datos !== null && (typeof c.datos !== "object" || Array.isArray(c.datos))) throw new ErrorBase("Cambio inválido.");
      const texto = c.datos === null ? null : JSON.stringify(c.datos);
      if (texto && texto.length > TOPE_FILA) throw new ErrorBase("Un documento es demasiado grande para la base.", 413);
      limpios.push({ coleccion: c.coleccion as Coleccion, id: c.id, texto });
    }
    const total = Number(this.sql.exec(`SELECT COUNT(*) AS n FROM filas`).toArray()[0]?.n ?? 0);
    if (total + limpios.length > TOPE_FILAS) throw new ErrorBase("La base del equipo está llena. Borra documentos viejos.", 507);
    let t = 0;
    for (const c of limpios) {
      t = this.marca();
      // Lo borrado queda marcado (datos NULL) para que los otros teléfonos también lo borren.
      this.sql.exec(`INSERT INTO filas (coleccion, id, datos, actualizado, autor) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (coleccion, id) DO UPDATE SET datos = excluded.datos, actualizado = excluded.actualizado, autor = excluded.autor`,
        c.coleccion, c.id, c.texto, t, autor);
    }
    return t || Number(this.ajuste("ultima") ?? 0);
  }

  /** Lo que cambió después de `desde` (0 = todo). */
  cambios(desde: number, tope = 2000): { filas: Fila[]; hasta: number; quedan: boolean } {
    const rs = this.sql.exec(`SELECT coleccion, id, datos, actualizado, autor FROM filas WHERE actualizado > ? ORDER BY actualizado LIMIT ?`,
      Number.isFinite(desde) ? desde : 0, tope + 1).toArray();
    const filas = rs.slice(0, tope).map((r) => ({
      coleccion: r.coleccion as Coleccion, id: String(r.id), datos: r.datos == null ? null : JSON.parse(String(r.datos)),
      actualizado: Number(r.actualizado), autor: (r.autor as string | null) ?? null,
    }));
    return { filas, hasta: filas.at(-1)?.actualizado ?? Math.max(desde, 0), quedan: rs.length > tope };
  }

  /** Todo lo vigente de una colección (para el chat). */
  todo(coleccion: Coleccion): { id: string; datos: Record<string, unknown>; autor: string | null; actualizado: number }[] {
    return this.sql.exec(`SELECT id, datos, autor, actualizado FROM filas WHERE coleccion = ? AND datos IS NOT NULL`, coleccion).toArray()
      .map((r) => ({ id: String(r.id), datos: JSON.parse(String(r.datos)), autor: (r.autor as string | null) ?? null, actualizado: Number(r.actualizado) }));
  }

  recordar(texto: string, autor: string): string {
    const t = nombreValido(texto, 500);
    if (t.length < 3) throw new ErrorBase("¿Qué debo recordar?");
    const id = secreto().slice(0, 16);
    this.guardar([{ coleccion: "memoria", id, datos: { texto: t, creado: new Date(this.ahora()).toISOString() } }], autor);
    return t;
  }
}
