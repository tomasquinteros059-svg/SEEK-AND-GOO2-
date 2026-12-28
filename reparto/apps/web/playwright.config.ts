// Prueba de punta a punta de la Fase 1 contra Supabase LOCAL (supabase start).
// Lee la URL y la clave pública de las variables E2E_SUPABASE_URL y E2E_SUPABASE_ANON_KEY
// (en la CI salen de `supabase status -o env`).
import { defineConfig, devices } from "@playwright/test";

const url = process.env.E2E_SUPABASE_URL ?? "http://127.0.0.1:54321";
const clave = process.env.E2E_SUPABASE_ANON_KEY ?? "";
const puerto = 3100;  // Reparto completo (MODO=reparto)
const puertoLector = 3101;  // modo lector (por omisión)
// E2E_SERVIDOR=cloudflare prueba el panel compilado para Cloudflare (workerd), igual que en producción.
// Antes hay que compilarlo con `npm run cf:build`. Sus variables de servidor salen de .dev.vars.
const enCloudflare = process.env.E2E_SERVIDOR === "cloudflare";

const env = { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: clave, NEXT_TELEMETRY_DISABLED: "1", GEOCODER: "simulado" };

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    locale: "es-CL",
    ...devices["Desktop Chrome"],
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {}),
  },
  // Un mismo build, dos servidores: el modo se lee al atender (variable MODO).
  // En Cloudflare hay un solo servidor, con el MODO de .dev.vars: se corre un proyecto a la vez (--project).
  projects: [
    { name: "reparto", testIgnore: /lector\.spec/, use: { baseURL: `http://localhost:${puerto}` } },
    { name: "lector", testMatch: /lector\.spec/, use: { baseURL: `http://localhost:${enCloudflare ? puerto : puertoLector}` } },
  ],
  webServer: enCloudflare
    ? { command: `npx opennextjs-cloudflare preview --port ${puerto}`, port: puerto, reuseExistingServer: false, timeout: 120_000, env }
    : [
      { command: `npx next start -p ${puerto}`, port: puerto, reuseExistingServer: false, timeout: 120_000, env: { ...env, MODO: "reparto" } },
      { command: `npx next start -p ${puertoLector}`, port: puertoLector, reuseExistingServer: false, timeout: 120_000, env: { ...env, MODO: "lector" } },
    ],
});
