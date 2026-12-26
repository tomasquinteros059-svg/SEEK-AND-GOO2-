import { TIPOS_DOCUMENTO } from "@reparto/dominio";
import { clienteServidor } from "@/lib/supabase/servidor";
import { SubirArchivo } from "./subir";
import { SubirFotos } from "./subir-fotos";

type Props = { params: Promise<{ empresa: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const ESTADO: Record<string, { texto: string; chip: string }> = {
  pendiente: { texto: "Por leer", chip: "pendiente" },
  leyendo: { texto: "Leyendo", chip: "pendiente" },
  lista: { texto: "Lista para revisar", chip: "ok" },
  error: { texto: "No se pudo leer", chip: "atraso" },
  usada: { texto: "Pasada a vista previa", chip: "" },
};

export default async function Cargar({ params, searchParams }: Props) {
  const { empresa } = await params;
  const { aviso } = await searchParams;
  const supabase = await clienteServidor();
  const { data: lecturas } = await supabase.from("lecturas")
    .select("id, origen, estado, tipo_documento, filas, creada_en, usuarios!lecturas_creada_por_fkey(nombre)")
    .eq("empresa_id", empresa).neq("estado", "descartada").order("creada_en", { ascending: false }).limit(15);

  return (
    <main className="contenedor">
      <h1>Cargar entregas</h1>
      {typeof aviso === "string" && <p className="aviso" role="status">{aviso}</p>}
      <section className="tarjeta">
        <h2>Desde un archivo</h2>
        <p>Sube un Excel (.xlsx) o CSV con las entregas. Antes de crear nada verás una <strong>vista previa</strong>: las filas listas, las que hay que revisar y las que tienen errores.</p>
        <p><a className="boton-secundario" href="/plantilla-entregas.xlsx" download>Descargar la plantilla</a></p>
        <p className="apagado">Obligatorio: Cliente (local), Dirección, Fecha, N° guía y Bultos. Si tus columnas se llaman distinto («Local», «Guía de despacho», «Cajas»), igual se reconocen.</p>
        <SubirArchivo empresa={empresa} />
      </section>

      <section className="tarjeta">
        <h2>Desde fotos de documentos</h2>
        <p>Fotografía guías de despacho, una lista de pedidos (impresa o a mano) u otro documento. La IA lo lee y lo pasa a la planilla: puedes <strong>descargarlo en Excel</strong> o ir directo a la vista previa.</p>
        <p className="apagado">Consejo: foto de frente, con buena luz y el documento entero. Los conductores también pueden fotografiar guías desde la app.</p>
        <SubirFotos empresa={empresa} />
      </section>

      {lecturas && lecturas.length > 0 && (
        <section className="tarjeta">
          <h2>Documentos leídos</h2>
          <ul className="lista-simple" aria-label="Documentos leídos">
            {lecturas.map((l) => {
              const e = ESTADO[l.estado as string] ?? { texto: l.estado as string, chip: "" };
              const n = (l.filas as unknown[]).length;
              return (
                <li key={l.id as string} className="fila-lista">
                  <a href={`/panel/${empresa}/cargar/fotos/${l.id as string}`}>
                    {new Date(l.creada_en as string).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" })}
                    {" · "}{l.tipo_documento ? TIPOS_DOCUMENTO[l.tipo_documento as string] : "documento"}
                    {" · "}{(l.usuarios as unknown as { nombre: string } | null)?.nombre ?? "—"}{l.origen === "app" ? " (app)" : ""}
                  </a>
                  <span>{["lista", "usada"].includes(l.estado as string) && <span className="apagado">{n} {n === 1 ? "entrega" : "entregas"} · </span>}<span className={`chip ${e.chip}`}>{e.texto}</span></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
