// Modo lector: una persona entra con su correo, arma sus plantillas, lee un documento desde fotos,
// corrige lo leído y descarga el Excel. Sin clave de IA, la función lee en modo simulado.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { entrar } from "./ayudas";

const sello = Date.now().toString(36);
const daniela = `daniela.${sello}@correo.cl`;
const pablo = `pablo.${sello}@correo.cl`;
const sesion = path.join(__dirname, "..", "test-results", `sesion-lector-${sello}.json`);
const foto = path.join(__dirname, "archivos", "guia-firmada.jpg");
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
const hoyChile = hoy.split("-").reverse().join("-");
let documento = "";

test.describe.configure({ mode: "serial" });

test("Daniela entra con su correo, completa sus datos y ve el lector (Reparto queda oculto)", async ({ page }) => {
  await entrar(page, daniela);
  await expect(page.getByText("Para empezar a leer documentos, completa tus datos.")).toBeVisible();
  await expect(page.getByLabel("Nombre de la empresa")).toHaveCount(0);
  await page.getByLabel("Tu nombre y apellido").fill("Daniela Pérez");
  await page.getByLabel("Tu teléfono").fill("9 1234 5678");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Guardar mis datos" }).click();
  await expect(page.getByRole("heading", { name: "Leer documentos" })).toBeVisible();
  await expect(page.getByText("Todavía no has leído documentos.")).toBeVisible();

  await page.goto("/panel");
  await expect(page).toHaveURL(/\/lector$/);
  await page.goto("/panel/00000000-0000-0000-0000-000000000000/entregas");
  await expect(page).toHaveURL(/\/lector$/);
  await page.context().storageState({ path: sesion });
});

test("arma sus plantillas: trae tres de ejemplo, crea una y la corrige", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sesion })).newPage();
  await page.goto("/lector/plantillas");
  const lista = page.getByRole("list", { name: "Mis plantillas" });
  await expect(lista.getByRole("link")).toHaveText(["Factura", "Guía de despacho", "Lista de pedidos"]);

  await page.getByLabel("Nombre del documento").fill("Boleta");
  await page.getByLabel("Columnas del Excel, una por línea").fill("N° boleta\nFecha\nfecha");
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByText("Hay columnas repetidas.")).toBeVisible();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Boleta");
  await page.getByLabel("Columnas del Excel, una por línea").fill("N° boleta\nFecha\nComercio\nTotal");
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByText("Plantilla «Boleta» guardada.")).toBeVisible();
  await expect(lista.getByRole("link")).toHaveCount(4);

  await lista.getByRole("link", { name: "Boleta" }).click();
  await expect(page.getByRole("heading", { name: "Boleta", level: 1 })).toBeVisible();
  await page.getByLabel("Ayuda para la IA (opcional)").fill("Una fila por boleta");
  await page.getByLabel("Columnas del Excel, una por línea").fill("N° boleta\nFecha\nComercio\nMedio de pago\nTotal");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("N° boleta · Fecha · Comercio · Medio de pago · Total")).toBeVisible();

  await lista.getByRole("link", { name: "Lista de pedidos" }).click();
  await expect(page.getByRole("heading", { name: "Lista de pedidos", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Borrar esta plantilla" }).click();
  await expect(page.getByText("Plantilla borrada.")).toBeVisible();
  await expect(lista.getByRole("link")).toHaveText(["Boleta", "Factura", "Guía de despacho"]);
});

test("lee dos fotos con la plantilla Boleta, corrige lo leído y descarga el Excel", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sesion })).newPage();
  await page.goto("/lector");
  await page.getByLabel("Plantilla").selectOption({ label: "Boleta" });
  await page.getByLabel("Fotos del documento").setInputFiles([foto, foto]);
  await page.getByLabel("Nota (opcional)").fill("Boletas de la semana");
  await page.getByRole("button", { name: "Leer documento" }).click();
  await expect(page.getByRole("heading", { name: "4 filas leídas" })).toBeVisible({ timeout: 30_000 });
  documento = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByRole("heading", { name: "Boleta" })).toBeVisible();
  await expect(page.getByText("Nota: Boletas de la semana")).toBeVisible();
  await expect(page.getByLabel("Revisa esto")).toContainText("Modo simulado");
  await expect(page.getByRole("img", { name: "Foto 2 del documento" })).toBeVisible();

  const tabla = page.getByRole("table", { name: "Datos leídos" });
  await expect(tabla.getByRole("columnheader")).toHaveText(["#", "N° boleta", "Fecha", "Comercio", "Medio de pago", "Total", ""]);
  await expect(page.getByLabel("Fecha, fila 1")).toHaveValue(hoyChile);
  await page.getByLabel("Comercio, fila 1").fill("Panadería La Espiga");
  await page.getByLabel("Total, fila 1").fill("4590");
  await page.getByRole("button", { name: "Quitar la fila 4" }).click();
  await page.getByRole("button", { name: "Agregar fila" }).click();
  await page.getByLabel("N° boleta, fila 4").fill("B-77");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Comercio, fila 1")).toHaveValue("Panadería La Espiga");
  await expect(page.getByLabel("N° boleta, fila 4")).toHaveValue("B-77");

  const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar Excel" }).click()]);
  expect(descarga.suggestedFilename()).toBe(`boleta-${hoy}.xlsx`);
  const { readSheet } = await import("read-excel-file/node");
  const hoja = (await readSheet(await readFile(await descarga.path()))).map((f) => f.map((c) => (c === null ? "" : String(c))));
  expect(hoja).toHaveLength(5);
  expect(hoja[0]).toEqual(["N° boleta", "Fecha", "Comercio", "Medio de pago", "Total"]);
  expect(hoja[1]).toEqual(["Ejemplo 1", hoyChile, "Panadería La Espiga", "Ejemplo 1", "4590"]);
  expect(hoja[4]![0]).toBe("B-77");
});

test("si no elige plantilla, la IA elige entre las suyas; y puede borrar un documento", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sesion })).newPage();
  await page.goto("/lector");
  await expect(page.getByLabel("Plantilla")).toHaveValue("auto");
  await page.getByLabel("Fotos del documento").setInputFiles(foto);
  await page.getByRole("button", { name: "Leer documento" }).click();
  await expect(page.getByRole("heading", { name: "2 filas leídas" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Borrar este documento" }).click();
  await expect(page.getByText("Documento borrado.")).toBeVisible();
  const mios = page.getByRole("list", { name: "Mis documentos" });
  await expect(mios.getByRole("listitem")).toHaveCount(1);
  await expect(mios).toContainText("Boleta · 4 filas");
});

test("Pablo, con su propia cuenta, no ve los documentos ni las plantillas de Daniela", async ({ page }) => {
  await entrar(page, pablo);
  await page.getByLabel("Tu nombre y apellido").fill("Pablo Díaz");
  await page.getByLabel("Tu teléfono").fill("9 8765 4321");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Guardar mis datos" }).click();
  await expect(page.getByText("Todavía no has leído documentos.")).toBeVisible();
  const r = await page.goto(`/lector/documentos/${documento}`);
  expect(r?.status()).toBe(404);
  await page.goto("/lector/plantillas");
  await expect(page.getByRole("list", { name: "Mis plantillas" }).getByRole("link")).toHaveText(["Factura", "Guía de despacho", "Lista de pedidos"]);
});
