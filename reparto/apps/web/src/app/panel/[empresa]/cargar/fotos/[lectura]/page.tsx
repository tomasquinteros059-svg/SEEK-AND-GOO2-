// Lo que se leyó de las fotos de un documento: revisar, descargar en Excel o pasar a la vista previa.
import { notFound } from "next/navigation";
import { COLUMNAS_LECTURA, ENCABEZADOS_PLANTILLA, TIPOS_DOCUMENTO } from "@reparto/dominio";
import { clienteServidor } from "@/lib/supabase/servidor";
import { hoyEnChile } from "@/lib/fechas";
import { cargaDesdeLectura, descartarLectura, reintentarLectura } from "../../../acciones";
import { DescargarExcel } from "./descargar-excel";
import { Esperar } from "./esperar";

type Props = { params: Promise<{ empresa: string; lectura: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// Columnas que se muestran en pantalla (el Excel lleva todas).
const VISIBLES = ["cliente", "direccion", "comuna", "fecha", "guia", "oc", "bultos", "monto", "notas"] as const;

export default async function LecturaFotos({ params, searchParams }: Props) {
  const { empresa, lectura } = await params;
  const { aviso } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(lectura)) notFound();
  const supabase = await clienteServidor();
  const { data: l } = await supabase.from("lecturas")
    .select("id, origen, estado, fotos, nota, tipo_documento, filas, avisos, error, carga_id, costo_usd, creada_en, usuarios!lecturas_creada_por_fkey(nombre)")
    .eq("id", lectura).eq("empresa_id", empresa).maybeSingle();
  if (!l) notFound();

  const fotos = l.fotos as string[];
  const { data: firmadas } = await supabase.storage.from("lecturas").createSignedUrls(fotos, 600);
  const filas = (l.filas ?? []) as Record<string, string>[];
  const avisos = (l.avisos ?? []) as string[];
  const quien = (l.usuarios as unknown as { nombre: string } | null)?.nombre ?? "—";
  const cuando = new Date(l.creada_en as string).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "medium", timeStyle: "short" });
  const tipo = l.tipo_documento ? TIPOS_DOCUMENTO[l.tipo_documento as string] : null;
  // Sin tildes ni espacios: algunos sistemas los cambian al guardar.
  const nombreExcel = `entregas-${(l.tipo_documento as string | null)?.replaceAll("_", "-") ?? "documento"}-${hoyEnChile()}`;

  return (
    <main className="contenedor ancho">
      <h1>Documento leído desde fotos</h1>
      <p className="apagado">
        {l.origen === "app" ? "Lo fotografió" : "Lo subió"} {quien} · {cuando} · {fotos.length} {fotos.length === 1 ? "foto" : "fotos"}
        {tipo ? ` · ${tipo}` : ""}
      </p>
      {typeof aviso === "string" && <p className="aviso" role="alert">{aviso}</p>}
      {l.nota && <p className="mensaje-conductor">Nota: {l.nota as string}</p>}

      {(l.estado === "pendiente" || l.estado === "leyendo") && <Esperar lectura={lectura} pedir={l.estado === "pendiente"} />}

      {l.estado === "error" && (
        <section className="tarjeta borde-urgente">
          <p className="error" role="alert">No se pudo leer: {(l.error as string) || "error desconocido"}.</p>
          <div className="barra-acciones">
            <form action={reintentarLectura}>
              <input type="hidden" name="empresa" value={empresa} /><input type="hidden" name="lectura" value={lectura} />
              <button className="boton">Intentar de nuevo</button>
            </form>
            <form action={descartarLectura}>
              <input type="hidden" name="empresa" value={empresa} /><input type="hidden" name="lectura" value={lectura} />
              <button className="boton-secundario">Descartar</button>
            </form>
          </div>
        </section>
      )}

      {l.estado === "usada" && l.carga_id && (
        <p className="aviso">Ya se pasó a una vista previa. <a href={`/panel/${empresa}/cargar/${l.carga_id as string}`}>Abrir la vista previa</a></p>
      )}
      {l.estado === "descartada" && <p className="aviso">Esta lectura fue descartada.</p>}

      {(l.estado === "lista" || l.estado === "usada") && (
        <>
          {avisos.length > 0 && (
            <section className="aviso" aria-label="Dudas de la lectura">
              <strong>Revisa esto:</strong>
              <ul className="motivos">{avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            </section>
          )}
          <section className="tarjeta">
            <div className="titulo-con-acciones">
              <h2>{filas.length} {filas.length === 1 ? "entrega leída" : "entregas leídas"}</h2>
              <DescargarExcel filas={filas} nombre={nombreExcel} />
            </div>
            {filas.length > 0 ? (
              <div className="tabla-envoltura">
                <table className="tabla" aria-label="Entregas leídas">
                  <thead><tr>{VISIBLES.map((c) => <th key={c}>{ENCABEZADOS_PLANTILLA[c]}</th>)}</tr></thead>
                  <tbody>
                    {filas.map((f, i) => (
                      <tr key={i}>{VISIBLES.map((c) => <td key={c} className={["guia", "oc", "bultos", "monto", "fecha"].includes(c) ? "cifra" : undefined}>{f[c] || "—"}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="apagado">No se encontraron entregas en el documento.</p>}
            <p className="apagado">La IA puede equivocarse: compara con las fotos. El Excel trae todas las columnas ({COLUMNAS_LECTURA.length}) y se puede corregir y subir en «Cargar desde un archivo».</p>
          </section>

          {l.estado === "lista" && filas.length > 0 && (
            <section className="tarjeta">
              <h2>Crear las entregas</h2>
              <form action={cargaDesdeLectura} className="formulario-linea">
                <input type="hidden" name="empresa" value={empresa} /><input type="hidden" name="lectura" value={lectura} />
                <label className="campo">Fecha de entrega (para las filas que no la traen)
                  <input type="date" name="fecha" defaultValue={hoyEnChile()} required />
                </label>
                <button className="boton">Ver vista previa</button>
              </form>
              <p className="apagado">Igual que con un Excel: verás qué filas están listas, cuáles revisar y cuáles tienen errores antes de crear nada.</p>
              <form action={descartarLectura}>
                <input type="hidden" name="empresa" value={empresa} /><input type="hidden" name="lectura" value={lectura} />
                <button className="enlace">Descartar esta lectura</button>
              </form>
            </section>
          )}
        </>
      )}

      <section className="tarjeta">
        <h2>Fotos</h2>
        <div className="galeria">
          {(firmadas ?? []).map((f, i) => f.signedUrl
            // eslint-disable-next-line @next/next/no-img-element -- enlace firmado que vence en 10 minutos
            ? <a key={i} href={f.signedUrl} target="_blank" rel="noreferrer"><img src={f.signedUrl} alt={`Foto ${i + 1} del documento`} style={{ width: "100%", borderRadius: 8 }} /></a>
            : <p key={i} className="apagado">Foto {i + 1} no disponible</p>)}
        </div>
      </section>
    </main>
  );
}
