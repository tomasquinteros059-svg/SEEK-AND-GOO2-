// Un documento leído: lo que leyó la IA (para corregir), las dudas, las fotos y el Excel.
import Link from "next/link";
import { notFound } from "next/navigation";
import { nombreArchivo } from "@reparto/dominio";
import { Esperar } from "@/components/esperar-lectura";
import { clienteServidor } from "@/lib/supabase/servidor";
import { hoyEnChile } from "@/lib/fechas";
import { borrarDocumento, leerDeNuevo } from "../../acciones";
import { TablaEditable } from "./tabla";

type Props = { params: Promise<{ lectura: string }> };
const fecha = (iso: string) => new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

export default async function Documento({ params }: Props) {
  const { lectura: id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await clienteServidor();
  const { data: l } = await supabase.from("lecturas")
    .select("id, estado, modo, plantilla, columnas, filas, avisos, fotos, nota, error, modelo, creada_en, origen")
    .eq("id", id).neq("estado", "descartada").maybeSingle();
  if (!l || l.modo === "entregas") notFound();
  const { data: firmadas } = await supabase.storage.from("lecturas").createSignedUrls(l.fotos as string[], 600);
  const fotos = (firmadas ?? []).map((f) => f.signedUrl).filter((u): u is string => Boolean(u));
  const lista = l.estado === "lista" || l.estado === "usada";
  const avisos = (Array.isArray(l.avisos) ? l.avisos : []) as string[];
  const columnas = (Array.isArray(l.columnas) ? l.columnas : []) as string[];
  const filas = (Array.isArray(l.filas) ? l.filas : []) as Record<string, string>[];

  return (
    <main className="contenedor ancho">
      <p><Link href="/lector">← Mis documentos</Link></p>
      <h1>{l.plantilla ?? "Documento"}</h1>
      <p className="apagado">
        Subido el {fecha(l.creada_en)}{l.origen === "app" ? " desde el celular" : ""} · {(l.fotos as string[]).length} {(l.fotos as string[]).length === 1 ? "foto" : "fotos"}
        {l.modelo === "simulado" ? " · modo simulado" : ""}
      </p>
      {l.nota && <p>Nota: {l.nota}</p>}

      {(l.estado === "pendiente" || l.estado === "leyendo") && <Esperar lectura={l.id} pedir={l.estado === "pendiente"} />}

      {l.estado === "error" && (
        <section className="tarjeta">
          <p className="error" role="alert">No se pudo leer: {l.error ?? "error desconocido"}</p>
          <form action={leerDeNuevo}><input type="hidden" name="lectura" value={l.id} /><button className="boton">Intentar de nuevo</button></form>
        </section>
      )}

      {lista && (
        <>
          {avisos.length > 0 && (
            <section className="tarjeta" aria-label="Revisa esto">
              <h2>Revisa esto</h2>
              <ul>{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </section>
          )}
          <section className="tarjeta">
            <h2>{filas.length} {filas.length === 1 ? "fila leída" : "filas leídas"}</h2>
            <p className="apagado">Corrige lo que haga falta (la IA puede equivocarse) y descarga el Excel.</p>
            <TablaEditable lectura={l.id} columnas={columnas} filas={filas}
              nombreExcel={`${nombreArchivo(l.plantilla ?? "documento")}-${hoyEnChile()}`} />
          </section>
        </>
      )}

      {fotos.length > 0 && (
        <section className="tarjeta">
          <h2>Fotos</h2>
          <div className="galeria">
            {fotos.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado que vence en 10 minutos */}
                <img src={u} alt={`Foto ${i + 1} del documento`} />
              </a>
            ))}
          </div>
        </section>
      )}

      <form action={borrarDocumento}>
        <input type="hidden" name="lectura" value={l.id} />
        <button className="enlace">Borrar este documento</button>
      </form>
    </main>
  );
}
