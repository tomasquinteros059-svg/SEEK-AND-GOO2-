// Modo lector en la app (versión web de Expo): entrar con el correo, leer un documento con dos fotos,
// ver lo leído, bajar el Excel y crear una plantilla. Sin clave de IA, la función lee en modo simulado.
import path from "node:path";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const MAILPIT = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:54324";
const sello = Date.now().toString(36);
const sofia = `sofia.app.${sello}@correo.cl`;
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());

async function codigoDe(correo: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const r = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${correo}"`)}`)).json()) as { messages: { ID: string }[] };
    if (r.messages.length) {
      const m = (await (await fetch(`${MAILPIT}/api/v1/message/${r.messages[0]!.ID}`)).json()) as { Text: string };
      const c = /\b(\d{6})\b/.exec(m.Text)?.[1];
      if (c) return c;
    }
    await new Promise((x) => setTimeout(x, 500));
  }
  throw new Error(`No llegó el código a ${correo}`);
}

async function foto(page: Page, boton: string) {
  const [selector] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: boton, exact: true }).click()]);
  await selector.setFiles(path.join(__dirname, "guia-firmada.jpg"));
}

test("Sofía entra, lee una factura con dos fotos, baja el Excel y crea una plantilla", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo").fill(sofia);
  await page.getByText("Enviarme el código").click();
  await page.getByLabel("Código").fill(await codigoDe(sofia));
  await page.getByText("Entrar", { exact: true }).click();

  // Sin elegir perfil de conductor: solo sus datos.
  await expect(page.getByText("Tus datos")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("¿Cómo vas a usar la app?")).toHaveCount(0);
  await page.getByLabel("Nombre y apellido").fill("Sofía Muñoz");
  await page.getByLabel("Teléfono").fill("9 7777 7777");
  // Escan: sin Términos ni Privacidad.
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByText(/Términos/)).toHaveCount(0);
  await page.getByText("Crear mi cuenta").click();

  await expect(page.getByText("Leer documentos")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Todavía no has leído documentos.")).toBeVisible();
  await page.getByRole("button", { name: "Leer un documento" }).click();

  await page.getByRole("radio", { name: "Factura" }).click();
  await foto(page, "Tomar foto");
  await foto(page, "Tomar otra foto");
  await expect(page.getByText("2 fotos")).toBeVisible();
  await page.getByLabel("Nota (opcional)").fill("Compra del lunes");
  await page.getByRole("button", { name: "Leer documento" }).click();

  await expect(page.getByText("4 filas leídas")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Nota: Compra del lunes")).toBeVisible();
  await expect(page.getByText(/Modo simulado/)).toBeVisible();
  await expect(page.getByText("Fila 4")).toBeVisible();

  const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Compartir Excel" }).click()]);
  expect(descarga.suggestedFilename()).toBe(`factura-${hoy}.xlsx`);
  const { readSheet } = await import("read-excel-file/node");
  const hoja = await readSheet(await readFile(await descarga.path()));
  expect(hoja).toHaveLength(5);
  expect(hoja[0]).toEqual(["N° factura", "Fecha", "RUT emisor", "Proveedor", "Descripción", "Cantidad", "Precio unitario", "Total línea", "Total factura"]);

  await page.getByRole("button", { name: "Volver" }).click();
  await expect(page.getByText(/Factura · 4 filas/)).toBeVisible();

  await page.getByRole("button", { name: "Mis plantillas" }).click();
  await page.getByRole("button", { name: "Nueva plantilla" }).click();
  await page.getByLabel("Nombre del documento").fill("Boleta");
  await page.getByLabel("Columnas del Excel, una por línea").fill("N° boleta\nTotal\ntotal");
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByText("Hay columnas repetidas.")).toBeVisible();
  await page.getByLabel("Columnas del Excel, una por línea").fill("N° boleta\nComercio\nTotal");
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByText("N° boleta · Comercio · Total")).toBeVisible();

  // Chat con la IA sobre sus datos (modo simulado: cuenta lo leído).
  await page.getByRole("button", { name: "Volver" }).click();
  await page.getByRole("button", { name: "Preguntar a la IA" }).click();
  await expect(page.getByText("Por ejemplo:")).toBeVisible();
  await page.getByLabel("Tu pregunta").fill("¿Cuánto suman mis facturas?");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText(/Modo simulado.*1 documento leído con 4 filas \(Factura\)/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Volver" }).click();
  await page.getByRole("button", { name: "Preguntar a la IA" }).click();
  await expect(page.getByText("¿Cuánto suman mis facturas?")).toBeVisible();  // la conversación queda guardada
  await page.getByRole("button", { name: "Borrar conversación" }).click();
  await expect(page.getByText("Por ejemplo:")).toBeVisible();
});
