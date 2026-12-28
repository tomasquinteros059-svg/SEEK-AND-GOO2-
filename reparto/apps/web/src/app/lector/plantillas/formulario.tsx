"use client";

import { useActionState } from "react";
import { guardarPlantilla, type EstadoPlantilla } from "../acciones";

type Valores = { id?: string; nombre: string; descripcion: string; columnas: string };

export function FormularioPlantilla({ inicial, texto }: { inicial: Valores; texto: string }) {
  const [estado, accion, enviando] = useActionState<EstadoPlantilla, FormData>(guardarPlantilla, {});
  const v = estado.valores ?? inicial;
  return (
    <form action={accion} className="formulario-grilla">
      {inicial.id && <input type="hidden" name="id" value={inicial.id} />}
      <label className="campo">Nombre del documento
        <input name="nombre" defaultValue={v.nombre} maxLength={60} placeholder="Ej.: Factura de proveedor" required />
      </label>
      <label className="campo">Columnas del Excel, una por línea
        <textarea name="columnas" className="lector-columnas" defaultValue={v.columnas} placeholder={"N° factura\nFecha\nProveedor\nTotal"} required />
        <span className="apagado">En el orden en que las quieres en el Excel. Hasta 40.</span>
      </label>
      <label className="campo">Ayuda para la IA (opcional)
        <input name="descripcion" defaultValue={v.descripcion} maxLength={300} placeholder="Ej.: una fila por cada producto; el total va sin IVA" />
      </label>
      {estado.error && <p className="error" role="alert">{estado.error}</p>}
      <button className="boton ancho-completo" disabled={enviando}>{enviando ? "Guardando…" : texto}</button>
    </form>
  );
}
