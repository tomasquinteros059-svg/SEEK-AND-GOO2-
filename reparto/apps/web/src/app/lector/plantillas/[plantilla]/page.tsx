// Editar o borrar una plantilla. Los documentos ya leídos conservan sus columnas.
import Link from "next/link";
import { notFound } from "next/navigation";
import { clienteServidor } from "@/lib/supabase/servidor";
import { borrarPlantilla } from "../../acciones";
import { FormularioPlantilla } from "../formulario";

type Props = { params: Promise<{ plantilla: string }> };

export default async function EditarPlantilla({ params }: Props) {
  const { plantilla: id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await clienteServidor();
  const { data: p } = await supabase.from("plantillas").select("id, nombre, descripcion, columnas").eq("id", id).maybeSingle();
  if (!p) notFound();
  return (
    <main className="contenedor">
      <p><Link href="/lector/plantillas">← Plantillas</Link></p>
      <h1>{p.nombre}</h1>
      <section className="tarjeta">
        <FormularioPlantilla texto="Guardar cambios"
          inicial={{ id: p.id, nombre: p.nombre, descripcion: p.descripcion ?? "", columnas: (p.columnas as string[]).join("\n") }} />
      </section>
      <form action={borrarPlantilla}>
        <input type="hidden" name="id" value={p.id} />
        <button className="enlace">Borrar esta plantilla</button>
      </form>
    </main>
  );
}
