// Excel desde el teléfono: se arma en el aparato y se comparte (WhatsApp, correo, Drive…).
// En la versión web se descarga.
import { Platform } from "react-native";

const TIPO = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function armar(tabla: string[][]): Promise<ArrayBuffer> {
  const { default: escribir } = await import("write-excel-file/universal");
  const datos = tabla.map((fila, i) => fila.map((v) => (i === 0 ? { value: v, fontWeight: "bold" as const } : v === "" ? null : { value: v })));
  const anchos = (tabla[0] ?? []).map((_, c) => ({ width: Math.min(50, Math.max(10, ...tabla.map((f) => (f[c] ?? "").length + 2))) }));
  return escribir(datos, { columns: anchos, stickyRowsCount: 1 }).toArrayBuffer();
}

/** `nombre` sin extensión, sin tildes ni espacios. */
export async function compartirExcel(tabla: string[][], nombre: string): Promise<void> {
  const bytes = await armar(tabla);
  if (Platform.OS === "web") {
    const enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(new Blob([bytes], { type: TIPO }));
    enlace.download = `${nombre}.xlsx`;
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    return;
  }
  const [{ File, Paths }, Sharing] = await Promise.all([import("expo-file-system"), import("expo-sharing")]);
  const archivo = new File(Paths.cache, `${nombre}.xlsx`);
  if (archivo.exists) archivo.delete();
  await archivo.write(new Uint8Array(bytes));
  if (!(await Sharing.isAvailableAsync())) throw new Error("Este teléfono no permite compartir archivos.");
  await Sharing.shareAsync(archivo.uri, { mimeType: TIPO, UTI: "org.openxmlformats.spreadsheetml.sheet", dialogTitle: "Compartir Excel" });
}
