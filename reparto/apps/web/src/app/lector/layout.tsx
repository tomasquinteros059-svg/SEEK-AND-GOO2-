// Modo lector: leer documentos desde fotos y crear Excel. Cada persona con su cuenta.
import Link from "next/link";
import { redirect } from "next/navigation";
import { nombreApp } from "@/lib/configuracion";
import { clienteServidor } from "@/lib/supabase/servidor";
import { salir } from "../panel/acciones";

export default async function LayoutLector({ children }: { children: React.ReactNode }) {
  const supabase = await clienteServidor();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/entrar");
  const { data: perfil } = await supabase.from("usuarios").select("id").eq("id", data.user.id).maybeSingle();
  if (!perfil) redirect("/panel/empezar?modo=perfil");

  return (
    <>
      <nav className="barra">
        <Link href="/lector" className="marca-barra">{nombreApp}</Link>
        <Link href="/lector" className="enlace-barra">Documentos</Link>
        <Link href="/lector/plantillas" className="enlace-barra">Plantillas</Link>
        <span className="apagado-claro">{data.user.email}</span>
        <form action={salir}>
          <button className="boton-barra">Salir</button>
        </form>
      </nav>
      {children}
    </>
  );
}
