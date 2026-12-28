// Mis plantillas: qué documento es y qué columnas debe tener el Excel.
import Link from "next/link";
import { clienteServidor } from "@/lib/supabase/servidor";
import { FormularioPlantilla } from "./formulario";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Plantillas({ searchParams }: Props) {
  const { aviso } = await searchParams;
  const supabase = await clienteServidor();
  await supabase.rpc("mi_espacio");  // la primera vez crea las plantillas de ejemplo
  const { data: plantillas } = await supabase.from("plantillas").select("id, nombre, descripcion, columnas").order("nombre");

  return (
    <main className="contenedor">
      <h1>Plantillas</h1>
      {typeof aviso === "string" && <p className="aviso" role="status">{aviso}</p>}
      <p className="apagado">Cada plantilla es un tipo de documento con las columnas que quieres en el Excel. La IA llena esas columnas con lo que lee.</p>

      <section className="tarjeta">
        <h2>Mis plantillas</h2>
        {(plantillas ?? []).length === 0 ? <p className="apagado">No tienes plantillas.</p> : (
          <ul className="lista" aria-label="Mis plantillas">
            {(plantillas ?? []).map((p) => (
              <li key={p.id}>
                <Link href={`/lector/plantillas/${p.id}`}><strong>{p.nombre}</strong></Link>
                <br /><small className="apagado">{(p.columnas as string[]).join(" · ")}</small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="tarjeta">
        <h2>Nueva plantilla</h2>
        <FormularioPlantilla inicial={{ nombre: "", descripcion: "", columnas: "" }} texto="Crear plantilla" />
      </section>
    </main>
  );
}
