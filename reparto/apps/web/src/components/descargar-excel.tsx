"use client";

// Botón «Descargar Excel»: arma el .xlsx en el navegador (el servidor del panel no lo toca).
// La primera fila son los encabezados, en negrita y fija al bajar.
import { useState } from "react";

export function DescargarExcel({ tabla, nombre, texto = "Descargar Excel" }: { tabla: (string | number)[][]; nombre: string; texto?: string }) {
  const [ocupado, setOcupado] = useState(false);
  async function descargar() {
    setOcupado(true);
    try {
      const { default: escribir } = await import("write-excel-file/browser");
      const datos = tabla.map((fila, i) => fila.map((v) => (i === 0 ? { value: String(v), fontWeight: "bold" as const } : v === "" ? null : { value: v })));
      const anchos = (tabla[0] ?? []).map((_, c) => ({ width: Math.min(50, Math.max(10, ...tabla.map((f) => String(f[c] ?? "").length + 2))) }));
      const blob = await escribir(datos, { columns: anchos, stickyRowsCount: 1 }).toBlob();
      const enlace = document.createElement("a");
      enlace.href = URL.createObjectURL(blob);
      enlace.download = `${nombre}.xlsx`;  // sin tildes ni espacios: algunos sistemas los cambian al guardar
      document.body.append(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <button type="button" className="boton-secundario" onClick={() => void descargar()} disabled={ocupado || tabla.length < 2}>
      {ocupado ? "Preparando…" : texto}
    </button>
  );
}
