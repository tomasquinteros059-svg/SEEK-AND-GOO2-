// Escan en la app (versión web de Expo), sin cuentas: los datos quedan en el teléfono y la IA la pone
// el servidor de Escan (apps/escan-ia, en local con `wrangler dev`). Sin clave de IA lee en modo simulado.
import path from "node:path";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());

async function foto(page: Page, boton: string) {
  const [selector] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: boton, exact: true }).click()]);
  await selector.setFiles(path.join(__dirname, "guia-firmada.jpg"));
}

test("abre directo, lee una factura, la corrige, baja el Excel, pregunta a la IA y crea una plantilla", async ({ page }) => {
  await page.goto("/");
  // Sin correo, sin cuenta y sin Términos: directo al lector.
  await expect(page.getByText("Leer documentos")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Tus documentos se guardan solo en este teléfono.", { exact: false })).toBeVisible();
  await expect(page.getByText("Todavía no has leído documentos.")).toBeVisible();
  await expect(page.getByText(/Falta configurar el servidor/)).toHaveCount(0);

  await page.getByRole("button", { name: "Leer un documento" }).click();
  await page.getByRole("radio", { name: "Factura" }).click();
  await foto(page, "Tomar foto");
  await foto(page, "Tomar otra foto");
  await expect(page.getByText("2 fotos")).toBeVisible();
  await page.getByLabel("Nota (opcional)").fill("Compra del lunes");
  await page.getByRole("button", { name: "Leer documento" }).click();

  await expect(page.getByText("4 filas leídas")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Nota: Compra del lunes")).toBeVisible();
  await expect(page.getByText(/Modo simulado: no hay clave/)).toBeVisible();

  // Corregir en el teléfono.
  await page.getByRole("button", { name: "Corregir datos" }).click();
  await page.getByLabel("Proveedor, fila 1").fill("Distribuidora Andes");
  await page.getByRole("button", { name: "Quitar la fila 4" }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(page.getByText("3 filas leídas")).toBeVisible();

  const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Compartir Excel" }).click()]);
  expect(descarga.suggestedFilename()).toBe(`factura-${hoy}.xlsx`);
  const { readSheet } = await import("read-excel-file/node");
  const hoja = await readSheet(await readFile(await descarga.path()));
  expect(hoja).toHaveLength(4);
  expect(hoja[0]).toEqual(["N° factura", "Fecha", "RUT emisor", "Proveedor", "Descripción", "Cantidad", "Precio unitario", "Total línea", "Total factura"]);
  expect(hoja[1]![3]).toBe("Distribuidora Andes");

  // Lo guardado sigue ahí al volver a abrir la app.
  await page.goto("/");
  await expect(page.getByText(/Factura · 3 filas/)).toBeVisible({ timeout: 20_000 });

  // Chat con la IA sobre los datos (modo simulado: cuenta lo guardado en el teléfono).
  await page.getByRole("button", { name: "Preguntar a la IA" }).click();
  await expect(page.getByText("Por ejemplo:")).toBeVisible();
  await page.getByLabel("Tu pregunta").fill("¿Cuánto suman mis facturas?");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText(/Modo simulado.*1 documento leído con 3 filas \(Factura\)/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Volver" }).click();
  await page.getByRole("button", { name: "Preguntar a la IA" }).click();
  await expect(page.getByText("¿Cuánto suman mis facturas?")).toBeVisible();
  await page.getByRole("button", { name: "Borrar conversación" }).click();
  await expect(page.getByText("Por ejemplo:")).toBeVisible();
  await page.getByRole("button", { name: "Volver" }).click();

  await page.getByRole("button", { name: "Mis plantillas" }).click();
  await page.getByRole("button", { name: "Nueva plantilla" }).click();
  await page.getByLabel("Nombre del documento").fill("Boleta");
  await page.getByLabel("Columnas del Excel, una por línea").fill("N° boleta\nTotal\ntotal");
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByText("Hay columnas repetidas.")).toBeVisible();
  await page.getByLabel("Columnas del Excel, una por línea").fill("N° boleta\nComercio\nTotal");
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByText("N° boleta · Comercio · Total")).toBeVisible();
});
