// Modo lector · inicio: leer un documento nuevo y ver los ya leídos.
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import { type Documento, type Equipo, ESTADO_DOCUMENTO, fechaCorta, miEquipo, misDocumentos, SERVIDOR, sincronizar } from "../../src/lector";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Tarjeta, Texto, Titulo } from "../../src/ui";

export default function InicioLector() {
  const p = usePaleta();
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [equipo, setEquipo] = useState<Equipo | null>(null);
  const [enFoco, setEnFoco] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const e = await miEquipo();
      setEquipo(e);
      setDocumentos(await misDocumentos());  // primero lo del teléfono, al tiro
      const errorEquipo = e ? await sincronizar() : null;
      if (e) setDocumentos(await misDocumentos());
      setError(errorEquipo);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pude cargar tus documentos.");
    } finally {
      setCargando(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void cargar(); setEnFoco(true); return () => setEnFoco(false); }, [cargar]));
  // En un equipo, trae lo de los demás cada 15 segundos mientras esta pantalla está abierta.
  useEffect(() => {
    if (!equipo || !enFoco) return;
    const reloj = setInterval(() => {
      void sincronizar().then(async (e) => { setDocumentos(await misDocumentos()); setError(e); });
    }, 15_000);
    return () => clearInterval(reloj);
  }, [equipo, enFoco]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={() => void cargar()} />}>
        <Titulo>Leer documentos</Titulo>
        <Texto apagado>
          {equipo
            ? `Saca fotos de una factura, guía o lista y la IA la pasa a tu Excel. Equipo «${equipo.nombre}»: lo que lee cada uno lo ven todos.`
            : "Saca fotos de una factura, guía o lista y la IA la pasa a tu Excel. Tus documentos se guardan solo en este teléfono."}
        </Texto>
        {!SERVIDOR ? <Aviso tipo="error">Falta configurar el servidor de Escan: la IA no va a responder.</Aviso> : null}
        {error ? <Aviso tipo="error">{error}</Aviso> : null}
        <Boton texto="Leer un documento" onPress={() => router.push("/lector/nuevo")} />
        <Boton texto={equipo ? "Preguntar al chat del equipo" : "Preguntar a la IA"} onPress={() => router.push("/lector/chat")} />
        <Boton secundario texto={equipo ? "Plantillas del equipo" : "Mis plantillas"} onPress={() => router.push("/lector/plantillas")} />
        <Boton secundario texto={equipo ? `Equipo: ${equipo.nombre}` : "Trabajar en equipo"} onPress={() => router.push("/lector/equipo")} />

        <Tarjeta>
          <Texto negrita>{equipo ? "Documentos del equipo" : "Mis documentos"}</Texto>
          {documentos.length === 0 ? <Texto apagado>Todavía no has leído documentos.</Texto> : documentos.map((d) => (
            <Pressable key={d.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/lector/documento", params: { id: d.id } })}
              style={{ paddingVertical: 8, minHeight: medidas.toque, borderBottomWidth: 1, borderBottomColor: p.linea }}>
              <Texto>{fechaCorta(d.creada_en)} · {d.plantilla ?? "Documento"}{d.estado === "lista" ? ` · ${d.filas.length} ${d.filas.length === 1 ? "fila" : "filas"}` : ""}</Texto>
              <Texto apagado chico>{ESTADO_DOCUMENTO[d.estado] ?? d.estado}{d.autor ? ` · por ${d.autor === equipo?.persona ? "ti" : d.autor}` : ""}</Texto>
            </Pressable>
          ))}
        </Tarjeta>
      </ScrollView>
    </SafeAreaView>
  );
}
