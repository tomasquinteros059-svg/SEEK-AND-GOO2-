// Qué muestra la app. «lector» (por omisión): solo leer documentos y crear Excel.
// «reparto»: todo lo de Reparto (rutas, entregas). Se fija al compilar con EXPO_PUBLIC_MODO.
export const MODO: "lector" | "reparto" = process.env.EXPO_PUBLIC_MODO === "reparto" ? "reparto" : "lector";
