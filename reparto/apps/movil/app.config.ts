// Configuración de la app móvil. Por omisión es Escan (lector de documentos, APK de Android);
// con EXPO_PUBLIC_MODO=reparto es la app de Reparto (conductor y receptor).
//
// LA APP AÚN NO TIENE NOMBRE. Por eso el nombre y el identificador vienen de
// variables, con un valor provisorio. Cambiar el NOMBRE visible es gratis;
// cambiar el IDENTIFICADOR (APP_ID) después de publicar en las tiendas no se
// puede: se elige una vez, antes de la primera subida a Google Play / App Store.
import type { ConfigContext, ExpoConfig } from "expo/config";

// Escan (modo lector, por omisión): solo lee documentos y crea Excel. Se publica solo como APK de Android.
const lector = process.env.EXPO_PUBLIC_MODO !== "reparto";
const nombre = process.env.APP_NOMBRE ?? (lector ? "Escan" : "Reparto");
const id = process.env.APP_ID ?? (lector ? "cl.escan.app" : "cl.reparto.app");
const proyectoEas = process.env.EAS_PROJECT_ID;
const dueno = process.env.EXPO_OWNER;
const marca = "#143b5c";

const sentry: [string, Record<string, string>] | string =
  process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
    ? ["@sentry/react-native", { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT }]
    : "@sentry/react-native";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: nombre,
  slug: "reparto",
  ...(dueno ? { owner: dueno } : {}),
  scheme: "reparto",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  // Modo oscuro desde el inicio (SPEC 8).
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: id,
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: id,
    // Escan no usa la ubicación: se bloquea el permiso que trae expo-location (lo usa Reparto).
    ...(lector ? { blockedPermissions: ["android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION", "android.permission.ACCESS_BACKGROUND_LOCATION"] } : {}),
    adaptiveIcon: {
      backgroundColor: marca,
      foregroundImage: "./assets/android-icon-foreground.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
  },
  plugins: [
    "expo-router",
    "expo-font",
    [
      "expo-location",
      {
        // Fase 3: solo mientras se usa la app (para registrar dónde se entregó). El GPS en segundo plano es la Fase 4.
        locationWhenInUsePermission: "Tu ubicación se guarda junto a cada entrega para que la empresa sepa dónde se entregó.",
        isAndroidBackgroundLocationEnabled: false,
        isIosBackgroundLocationEnabled: false,
      },
    ],
    [
      "expo-image-picker",
      {
        cameraPermission: lector ? "La cámara se usa para fotografiar los documentos que quieres pasar a Excel."
          : "La cámara se usa para fotografiar tu licencia y la guía firmada de cada entrega.",
        photosPermission: lector ? "Tus fotos se usan para elegir los documentos que quieres pasar a Excel."
          : "Tus fotos se usan para elegir la imagen de tu licencia o documentos.",
        microphonePermission: false,
      },
    ],
    sentry,
    [
      "expo-splash-screen",
      { image: "./assets/splash-icon.png", imageWidth: 160, backgroundColor: marca },
    ],
  ],
  experiments: { typedRoutes: false },
  runtimeVersion: { policy: "appVersion" },
  ...(proyectoEas
    ? { updates: { url: `https://u.expo.dev/${proyectoEas}` }, extra: { eas: { projectId: proyectoEas } } }
    : {}),
});
