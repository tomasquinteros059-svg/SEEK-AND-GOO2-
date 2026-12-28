// Documentos: subir fotos y ver lo leído.
import Link from "next/link";
import { clienteServidor } from "@/lib/supabase/servidor";
import { Subir } from "./subir";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const ESTADO_DOCUMENTO: Record<string, [string, string]> = {
  pendiente: ["Por leer", "pendiente"], leyendo: ["Leyendo", "pendiente"], lista: ["Listo", "ok"],
  usada: ["Listo", "ok"], error: ["No se pudo leer", "atraso"],
};
const fecha = (iso: string) => new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

export default async function Documentos({ searchParams }: Props) {
  const { aviso } = await searchParams;
  const supabase = await clienteServidor();
  const { data: espacio, error } = await supabase.rpc("mi_espacio");
  const [{ data: plantillas }, { data: lecturas }] = await Promise.all([
    supabase.from("plantillas").select("id, nombre").order("nombre"),
    supabase.from("lecturas").select("id, estado, plantilla, filas, creada_en, origen").eq("empresa_id", espacio as string)
      .neq("estado", "descartada").order("creada_en", { ascending: false }).limit(50),
  ]);

  return (
    <main className="contenedor">
      <h1>Leer documentos</h1>
      {typeof aviso === "string" && <p className="aviso" role="status">{aviso}</p>}
      {error && <p className="error" role="alert">No pude abrir tu espacio. Recarga la página.</p>}

      <section className="tarjeta">
        <h2>Nuevo documento</h2>
        <p className="apagado">Saca fotos de una factura, guía, lista u otro documento. La IA lo pasa a tu plantilla y lo descargas en Excel.</p>
        {(plantillas ?? []).length === 0 ? (
          <p>Primero <Link href="/lector/plantillas">crea una plantilla</Link> con las columnas que quieres en el Excel.</p>
        ) : (
          <Subir espacio={espacio as string} plantillas={plantillas ?? []} />
        )}
      </section>

      <section className="tarjeta">
        <h2>Mis documentos</h2>
        {(lecturas ?? []).length === 0 ? <p className="apagado">Todavía no has leído documentos.</p> : (
          <ul className="lista" aria-label="Mis documentos">
            {(lecturas ?? []).map((l) => {
              const [texto, clase] = ESTADO_DOCUMENTO[l.estado] ?? [l.estado, "pendiente"];
              const n = Array.isArray(l.filas) ? l.filas.length : 0;
              return (
                <li key={l.id}>
                  <Link href={`/lector/documentos/${l.id}`}>
                    <span className="cifra">{fecha(l.creada_en)}</span> · {l.plantilla ?? "Documento"}
                    {l.estado === "lista" || l.estado === "usada" ? ` · ${n} ${n === 1 ? "fila" : "filas"}` : ""}
                  </Link>{" "}
                  <span className={`chip ${clase}`}>{texto}</span>
                  {l.origen === "app" && <small className="apagado"> (desde el celular)</small>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
