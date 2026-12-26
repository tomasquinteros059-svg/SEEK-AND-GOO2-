// Leer documentos desde fotos: el conductor fotografía desde la app y la administradora desde el panel.
// Sin clave de IA, la función lee en modo simulado (dos entregas de ejemplo por foto).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { codigoDe, entrar, SUPABASE_CLAVE, SUPABASE_URL } from "./ayudas";

const sello = Date.now().toString(36);
const carolina = `carolina.lec.${sello}@cordillera.cl`;
const matias = `matias.lec.${sello}@correo.cl`;
const sesion = path.join(__dirname, "..", "test-results", `sesion-lec-${sello}.json`);
const foto = path.join(__dirname, "archivos", "guia-firmada.jpg");
let base = "";
let empresa = "";
let app: SupabaseClient;

test.describe.configure({ mode: "serial" });

test("preparar: empresa y Matías como conductor", async ({ page }) => {
  await entrar(page, carolina);
  await page.getByLabel("Tu nombre y apellido").fill("Carolina Fuentes");
  await page.getByLabel("Tu teléfono").fill("9 1111 1111");
  await page.getByLabel("Nombre de la empresa").fill(`Despachos ${sello}`);
  await page.getByLabel("Teléfono de contacto de la empresa").fill("22 222 2222");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Crear la empresa" }).click();
  await page.waitForURL(/\/equipo/);
  base = new URL(page.url()).pathname.replace(/\/equipo$/, "");
  empresa = base.split("/").pop()!;
  await page.getByLabel("Correo").fill(matias);
  await page.getByRole("button", { name: "Invitar", exact: true }).click();
  await expect(page.getByText(`Invitación creada. Avísale a ${matias}`)).toBeVisible();

  app = createClient(SUPABASE_URL, SUPABASE_CLAVE, { auth: { persistSession: false } });
  await app.auth.signInWithOtp({ email: matias });
  const { data } = await app.auth.verifyOtp({ email: matias, token: await codigoDe(matias), type: "email" });
  await app.from("usuarios").insert({ id: data.user!.id, nombre: "Matías Rojas", telefono: "+56966666666", correo: matias });
  const { data: inv } = await app.rpc("mis_invitaciones");
  await app.rpc("aceptar_invitacion", { invitacion: inv![0].id });
  await page.context().storageState({ path: sesion });
});

test("Matías fotografía una guía desde la app y queda leída para la administradora", async () => {
  const id = crypto.randomUUID();
  const ruta = `${empresa}/${id}/1.jpg`;
  const { error: e1 } = await app.storage.from("lecturas").upload(ruta, await readFile(foto), { contentType: "image/jpeg" });
  expect(e1).toBeNull();
  // Una empresa ajena no acepta sus fotos.
  const { error: ajeno } = await app.storage.from("lecturas").upload(`${crypto.randomUUID()}/${id}/1.jpg`, await readFile(foto), { contentType: "image/jpeg" });
  expect(ajeno).not.toBeNull();

  expect((await app.rpc("crear_lectura", { lectura: id, empresa, origen: "app", fotos: [ruta], nota: "Guías del andén 2" })).data).toBe("ok");
  const { data } = await app.functions.invoke("leer-documento", { body: { accion: "leer", lectura_id: id } });
  expect(data).toMatchObject({ estado: "lista", tipo_documento: "guia_despacho" });
  expect(data.filas).toHaveLength(2);
});

test("Carolina sube fotos en el panel, descarga el Excel y crea las entregas", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sesion })).newPage();
  await page.goto(`${base}/cargar`);
  const leidos = page.getByRole("list", { name: "Documentos leídos" });
  await expect(leidos.getByText(/Matías Rojas \(app\)/)).toBeVisible();
  await expect(leidos.getByText("Lista para revisar")).toBeVisible();

  await page.getByLabel("Fotos del documento").setInputFiles([foto, foto]);
  await page.getByLabel("Nota (opcional)").fill("Pedidos de mañana");
  await page.getByRole("button", { name: "Leer documento" }).click();
  await page.waitForURL(/\/cargar\/fotos\//, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "4 entregas leídas" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Modo simulado/)).toBeVisible();
  await expect(page.getByText("Nota: Pedidos de mañana")).toBeVisible();
  await expect(page.getByRole("img", { name: "Foto 2 del documento" })).toBeVisible();
  const tabla = page.getByRole("table", { name: "Entregas leídas" });
  await expect(tabla.getByRole("row")).toHaveCount(5);
  await expect(tabla.getByText("SIM-1001")).toBeVisible();

  // El Excel: un .xlsx de verdad (zip) con el nombre del documento.
  const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar Excel" }).click()]);
  expect(descarga.suggestedFilename()).toMatch(/^entregas-guia-despacho-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const bytes = await readFile(await descarga.path());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  const { readSheet } = await import("read-excel-file/node");
  const hoja = await readSheet(bytes);
  expect(hoja).toHaveLength(5);
  expect(hoja[0]).toContain("N° guía");
  expect(hoja[0]).not.toContain("Conductor");
  expect(hoja.flat()).toContain("SIM-1004");

  await page.getByRole("button", { name: "Ver vista previa" }).click();
  await page.waitForURL(/\/cargar\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("button", { name: "Crear 4 entregas" })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Crear 4 entregas" }).click();
  await expect(page.getByText("Se crearon 4 entregas.")).toBeVisible();
  await expect(page.getByText("SIM-1004")).toBeVisible();

  // La lectura quedó enlazada a su vista previa; la de la app se puede descartar.
  await page.goto(`${base}/cargar`);
  await expect(page.getByRole("list", { name: "Documentos leídos" }).getByText("Pasada a vista previa")).toBeVisible();
  await page.getByRole("list", { name: "Documentos leídos" }).getByRole("link", { name: /\(app\)/ }).click();
  await expect(page.getByText("Nota: Guías del andén 2")).toBeVisible();
  await page.getByRole("button", { name: "Descartar esta lectura" }).click();
  await expect(page.getByText("Lectura descartada.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Documentos leídos" }).getByText(/\(app\)/)).toHaveCount(0);
});
