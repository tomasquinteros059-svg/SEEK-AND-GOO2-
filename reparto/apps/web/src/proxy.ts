// Renueva la sesión en cada visita y protege /panel: sin sesión, se va a /entrar.
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { modoApp, supabaseClave, supabaseConfigurado, supabaseUrl } from "./lib/configuracion";

export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  if (!supabaseConfigurado) return respuesta;

  const supabase = createServerClient(supabaseUrl, supabaseClave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (porGuardar, cabeceras) => {
        for (const { name, value } of porGuardar) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of porGuardar) respuesta.cookies.set(name, value, options);
        for (const [clave, valor] of Object.entries(cabeceras)) respuesta.headers.set(clave, valor);
      },
    },
  });

  const ruta = request.nextUrl.pathname;
  // En modo lector, Reparto queda oculto: solo se usa /panel/empezar para completar los datos.
  const oculta = modoApp() === "lector" ? ruta.startsWith("/panel") && !ruta.startsWith("/panel/empezar")
    : ruta.startsWith("/lector");
  if (oculta) {
    const destino = request.nextUrl.clone();
    destino.pathname = modoApp() === "lector" ? "/lector" : "/panel";
    destino.search = "";
    return NextResponse.redirect(destino);
  }

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && (ruta.startsWith("/panel") || ruta.startsWith("/lector"))) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/entrar";
    destino.search = "";
    return NextResponse.redirect(destino);
  }
  return respuesta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.png|legal).*)"],
};
