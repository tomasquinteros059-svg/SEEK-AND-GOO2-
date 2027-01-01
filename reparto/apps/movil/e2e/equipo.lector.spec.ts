// Escan en equipo: dos teléfonos (dos navegadores) comparten plantillas, documentos y la memoria del chat.
// Corre contra el servidor local (`wrangler dev --env prueba`), que guarda la base de cada equipo.
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";

const FOTO = path.join(__dirname, "guia-firmada.jpg");
const boton = (p: Page, n: string) => p.getByRole("button", { name: n, exact: true });
async function telefono(browser: Browser, baseURL: string) {
  const c = await browser.newContext({ baseURL, viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  return c.newPage();
}
async function leer(p: Page, plantilla: string) {
  await boton(p, "Leer un documento").click();
  await p.getByRole("radio", { name: plantilla }).click();
  const [s] = await Promise.all([p.waitForEvent("filechooser"), boton(p, "Tomar foto").click()]);
  await s.setFiles(FOTO);
  await boton(p, "Leer documento").click();
  await expect(p.getByText(/filas leídas/)).toBeVisible({ timeout: 30_000 });
}

test("dos teléfonos en el mismo equipo con un enlace de invitación", async ({ browser, baseURL }) => {
  const ana = await telefono(browser, baseURL!), beto = await telefono(browser, baseURL!);
  await ana.goto("/");
  await expect(ana.getByText("Leer documentos")).toBeVisible({ timeout: 20_000 });
  await leer(ana, "Factura");

  await ana.goto("/lector/equipo");
  await boton(ana, "Crear un equipo").click();
  await ana.getByLabel("Tu nombre").fill("Ana");
  await ana.getByLabel("Nombre del equipo").fill("Ferretería Lo Prado");
  await boton(ana, "Crear el equipo").click();
  await expect(ana.getByText("Equipo creado. Ahora invita a los demás.")).toBeVisible({ timeout: 20_000 });
  const enlace = (await ana.getByText(/\/lector\/equipo\?c=/).textContent())!;
  const c = new URL(enlace).search;

  // Beto toca el enlace: entra directo a unirse.
  await beto.goto(`/lector/equipo${c}`);
  await expect(beto.getByText(/Te invitaron a un equipo/)).toBeVisible({ timeout: 20_000 });
  await beto.getByLabel("Tu nombre").fill("Beto");
  await boton(beto, "Unirme").last().click();
  await expect(beto.getByText("¡Listo! Ya estás en el equipo.")).toBeVisible({ timeout: 20_000 });
  await expect(beto.getByText("• Ana")).toBeVisible();
  await boton(beto, "Volver").click();
  // Lo que Ana leyó antes de crear el equipo ya está en el teléfono de Beto, sin plantillas repetidas.
  await expect(beto.getByText(/Factura · 2 filas/)).toBeVisible({ timeout: 20_000 });
  await expect(beto.getByText(/por Ana/)).toBeVisible();

  await leer(beto, "Guía de despacho");
  await boton(ana, "Volver").click();
  await expect(ana.getByText(/Guía de despacho · \d+ filas/)).toBeVisible({ timeout: 25_000 });
  await expect(ana.getByText(/por Beto/)).toBeVisible();

  // El chat responde con la base del equipo y recuerda para todos.
  await boton(beto, "Volver").click();
  await boton(beto, "Preguntar al chat del equipo").click();
  await beto.getByRole("textbox", { name: "Tu pregunta" }).fill("Recuerda que Lo Prado es nuestro mejor cliente");
  await boton(beto, "Enviar").click();
  await expect(beto.getByText(/lo recordaré para todo el equipo/)).toBeVisible({ timeout: 20_000 });
  await beto.getByRole("textbox", { name: "Tu pregunta" }).fill("Resumen de ventas de los últimos 6 meses");
  await boton(beto, "Enviar").click();
  await expect(beto.getByText(/2 documentos leídos con 4 filas/)).toBeVisible({ timeout: 20_000 });
  await ana.goto("/lector/equipo");
  await expect(ana.getByText("Lo Prado es nuestro mejor cliente")).toBeVisible({ timeout: 20_000 });
  await expect(ana.getByText("Lo pidió Beto")).toBeVisible();

  // Una corrección de Ana llega a Beto; lo que borra Beto desaparece para Ana.
  await boton(ana, "Volver").click();
  await ana.getByText(/Factura · 2 filas/).click();
  await boton(ana, "Corregir datos").click();
  await ana.getByLabel("Proveedor, fila 1").fill("Distribuidora Andes");
  await boton(ana, "Guardar cambios").click();
  await expect(ana.getByText("Cambios guardados.")).toBeVisible();
  await beto.goto("/lector");
  await beto.getByText(/Factura · 2 filas/).click();
  await expect(beto.getByText("Distribuidora Andes")).toBeVisible({ timeout: 20_000 });
  await beto.goto("/lector");
  await beto.getByText(/Guía de despacho · /).click();
  await boton(beto, "Borrar este documento").click();
  await expect(beto.getByText(/Guía de despacho · /).filter({ visible: true })).toHaveCount(0, { timeout: 10_000 });
  await ana.goto("/lector");
  await expect(ana.getByText(/Factura · 2 filas/)).toBeVisible({ timeout: 20_000 });
  await expect(ana.getByText(/Guía de despacho · /).filter({ visible: true })).toHaveCount(0, { timeout: 20_000 });
});
