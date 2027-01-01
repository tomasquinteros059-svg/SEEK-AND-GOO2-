// Prueba de la app (versión web de Expo) contra Supabase LOCAL.
// Antes: `npm run exportar:web` con las variables EXPO_PUBLIC_SUPABASE_* apuntando a Supabase local.
import { defineConfig, devices } from "@playwright/test";

const puerto = 3200;  // Reparto completo (exportado con EXPO_PUBLIC_MODO=reparto)
const puertoLector = 3201;  // modo lector (por omisión)

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    ...devices["Pixel 7"],
    // La app guarda dónde se entregó (permiso «mientras se usa»).
    permissions: ["geolocation"],
    geolocation: { latitude: -33.5206, longitude: -70.5986 },
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {}),
  },
  projects: [
    { name: "reparto", testIgnore: /lector\.spec/, use: { baseURL: `http://localhost:${puerto}` } },
    { name: "lector", testMatch: /lector\.spec/, use: { baseURL: `http://localhost:${puertoLector}` } },
  ],
  webServer: [
    { command: `node e2e/servir.cjs dist-web-reparto ${puerto}`, port: puerto, reuseExistingServer: false },
    { command: `node e2e/servir.cjs dist-web ${puertoLector}`, port: puertoLector, reuseExistingServer: false },
    // Servidor de IA de Escan en local (sin clave de IA: modo simulado). La app se exporta apuntando aquí.
    { command: "npx wrangler dev --env prueba --port 8788 --ip 127.0.0.1", cwd: "../escan-ia", port: 8788, reuseExistingServer: false, timeout: 120_000 },
  ],
});
