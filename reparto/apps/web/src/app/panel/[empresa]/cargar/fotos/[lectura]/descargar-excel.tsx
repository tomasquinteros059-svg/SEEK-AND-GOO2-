"use client";

// El Excel se arma en el navegador con las mismas columnas de la plantilla:
// se puede corregir y volver a subir en «Cargar desde un archivo».
import { useState } from "react";
import { tablaDesdeLectura } from "@reparto/dominio";

export function DescargarExcel({ filas, nombre }: { filas: Record<string, string>[]; nombre: string }) {
  const [ocupado, setOcupado] = useState(false);
  async function descargar() {
    setOcupado(true);
    try {
      const { default: escribir } = await import("write-excel-file/browser");
      const tabla = tablaDesdeLectura(filas);
      const datos = tabla.map((fila, i) => fila.map((v) => (i === 0 ? { value: v, fontWeight: "bold" as const } : v === "" ? null : { value: v })));
      const blob = await escribir(datos, { columns: tabla[0]!.map((t) => ({ width: Math.max(12, t.length + 4) })), stickyRowsCount: 1 }).toBlob();
      const enlace = document.createElement("a");
      enlace.href = URL.createObjectURL(blob);
      enlace.download = `${nombre}.xlsx`;
      document.body.append(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <button type="button" className="boton-secundario" onClick={() => void descargar()} disabled={ocupado || filas.length === 0}>
      {ocupado ? "Preparando…" : "Descargar Excel"}
    </button>
  );
}
