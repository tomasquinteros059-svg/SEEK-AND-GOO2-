"use client";

// Lo que leyó la IA, para corregir a mano antes de descargar el Excel.
import { useState } from "react";
import { tablaDePlantilla } from "@reparto/dominio";
import { DescargarExcel } from "@/components/descargar-excel";
import { clienteNavegador } from "@/lib/supabase/navegador";

type Fila = Record<string, string>;

export function TablaEditable({ lectura, columnas, filas: iniciales, nombreExcel }: { lectura: string; columnas: string[]; filas: Fila[]; nombreExcel: string }) {
  const [filas, setFilas] = useState<Fila[]>(iniciales);
  const [cambios, setCambios] = useState(false);
  const [estado, setEstado] = useState<{ texto: string; error?: boolean } | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cambiar = (i: number, c: string, v: string) => {
    setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, [c]: v } : f)));
    setCambios(true);
    setEstado(null);
  };
  const quitar = (i: number) => { setFilas((fs) => fs.filter((_, j) => j !== i)); setCambios(true); setEstado(null); };
  const agregar = () => { setFilas((fs) => [...fs, Object.fromEntries(columnas.map((c) => [c, ""]))]); setCambios(true); setEstado(null); };

  async function guardar() {
    setGuardando(true);
    const limpias = filas.map((f) => Object.fromEntries(columnas.map((c) => [c, (f[c] ?? "").trim()])));
    const { error } = await clienteNavegador().rpc("guardar_filas_lectura", { lectura, filas: limpias });
    setGuardando(false);
    if (error) return setEstado({ texto: "No pude guardar los cambios. Inténtalo de nuevo.", error: true });
    setCambios(false);
    setEstado({ texto: "Cambios guardados." });
  }

  return (
    <>
      <div className="acciones">
        <DescargarExcel tabla={tablaDePlantilla(columnas, filas)} nombre={nombreExcel} />
        <button type="button" className="boton" onClick={() => void guardar()} disabled={!cambios || guardando}>
          {guardando ? "Guardando…" : "Guardar cambios"}
        </button>
        <button type="button" className="boton-secundario" onClick={agregar}>Agregar fila</button>
      </div>
      {estado && <p className={estado.error ? "error" : "aviso"} role="status">{estado.texto}</p>}
      <div className="tabla-envoltura">
        <table className="tabla tabla-editable" aria-label="Datos leídos">
          <thead><tr><th>#</th>{columnas.map((c) => <th key={c}>{c}</th>)}<th /></tr></thead>
          <tbody>
            {filas.map((f, i) => (
              <tr key={i}>
                <td className="cifra">{i + 1}</td>
                {columnas.map((c) => (
                  <td key={c}>
                    <input value={f[c] ?? ""} onChange={(e) => cambiar(i, c, e.target.value)} aria-label={`${c}, fila ${i + 1}`} />
                  </td>
                ))}
                <td><button type="button" className="enlace" onClick={() => quitar(i)} aria-label={`Quitar la fila ${i + 1}`}>Quitar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
