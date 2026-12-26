"use client";

// Mientras la lectura está pendiente: la pide (si nadie la tomó) y recarga la página cada pocos segundos.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { clienteNavegador } from "@/lib/supabase/navegador";

export function Esperar({ lectura, pedir }: { lectura: string; pedir: boolean }) {
  const router = useRouter();
  useEffect(() => {
    let vivo = true;
    if (pedir) {
      void clienteNavegador().functions.invoke("leer-documento", { body: { accion: "leer", lectura_id: lectura } })
        .catch(() => null).finally(() => { if (vivo) router.refresh(); });
    }
    const reloj = setInterval(() => router.refresh(), 4000);
    return () => { vivo = false; clearInterval(reloj); };
  }, [lectura, pedir, router]);
  return <p className="aviso" role="status">Leyendo el documento… Esta página se actualiza sola.</p>;
}
