"use client";

// Fotos → lectura con IA. Las fotos se achican aquí (sin datos de ubicación) y suben directo al bucket privado.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { clienteNavegador } from "@/lib/supabase/navegador";
import { achicar, TOPE_FOTOS } from "@/lib/imagenes";

export function Subir({ espacio, plantillas }: { espacio: string; plantillas: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [paso, setPaso] = useState<string | null>(null);

  async function enviar(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setError(null);
    const datos = new FormData(ev.currentTarget);
    const fotos = datos.getAll("fotos").filter((f): f is File => f instanceof File && f.size > 0);
    if (fotos.length === 0) return setError("Elige al menos una foto del documento.");
    if (fotos.length > TOPE_FOTOS) return setError(`Máximo ${TOPE_FOTOS} fotos por documento.`);
    if (fotos.some((f) => !f.type.startsWith("image/"))) return setError("Solo fotos (JPG, PNG o similares).");
    const plantilla = String(datos.get("plantilla") ?? "");

    const supabase = clienteNavegador();
    const id = crypto.randomUUID();
    try {
      const rutas: string[] = [];
      for (const [i, foto] of fotos.entries()) {
        setPaso(`Subiendo foto ${i + 1} de ${fotos.length}…`);
        const ruta = `${espacio}/${id}/${i + 1}.jpg`;
        const { error: e } = await supabase.storage.from("lecturas").upload(ruta, await achicar(foto), { contentType: "image/jpeg", upsert: false });
        if (e) throw new Error("No pude subir la foto. Revisa tu conexión e inténtalo de nuevo.");
        rutas.push(ruta);
      }
      const { error: e } = await supabase.rpc("crear_lectura", {
        lectura: id, empresa: espacio, origen: "panel", fotos: rutas, nota: String(datos.get("nota") ?? "").trim() || null,
        plantilla: plantilla === "auto" ? null : plantilla, automatico: plantilla === "auto",
      });
      if (e) throw new Error(e.code === "54000" ? e.message : "No pude registrar el documento.");
      setPaso("Leyendo el documento… (puede tardar hasta un minuto)");
      // Si tarda o falla aquí, la página del documento la retoma.
      await supabase.functions.invoke("leer-documento", { body: { accion: "leer", lectura_id: id } }).catch(() => null);
      router.push(`/lector/documentos/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo falló. Inténtalo de nuevo.");
      setPaso(null);
    }
  }

  return (
    <form onSubmit={(ev) => void enviar(ev)} className="formulario-grilla">
      <label className="campo">Plantilla
        <select name="plantilla" defaultValue={plantillas.length > 1 ? "auto" : plantillas[0]?.id}>
          {plantillas.length > 1 && <option value="auto">Que la IA elija la plantilla</option>}
          {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </label>
      <label className="campo">Fotos del documento
        <input type="file" name="fotos" accept="image/*" multiple required />
        <span className="apagado">Hasta {TOPE_FOTOS} fotos: varias páginas o varios documentos del mismo tipo.</span>
      </label>
      <label className="campo">Nota (opcional)
        <input type="text" name="nota" maxLength={500} placeholder="Ej.: la segunda hoja está escrita a mano" />
      </label>
      <button className="boton ancho-completo" disabled={paso !== null}>{paso ?? "Leer documento"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
