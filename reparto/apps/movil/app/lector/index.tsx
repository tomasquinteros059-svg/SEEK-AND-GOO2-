// Modo lector · inicio: leer un documento nuevo y ver los ya leídos.
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import { type Documento, ESTADO_DOCUMENTO, fechaCorta, misDocumentos, SERVIDOR } from "../../src/lector";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Tarjeta, Texto, Titulo } from "../../src/ui";

export default function InicioLector() {
  const p = usePaleta();
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setDocumentos(await misDocumentos());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pude cargar tus documentos.");
    } finally {
      setCargando(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={() => void cargar()} />}>
        <Titulo>Leer documentos</Titulo>
        <Texto apagado>Saca fotos de una factura, guía o lista y la IA la pasa a tu Excel. Tus documentos se guardan solo en este teléfono.</Texto>
        {!SERVIDOR ? <Aviso tipo="error">Falta configurar el servidor de Escan: la IA no va a responder.</Aviso> : null}
        {error ? <Aviso tipo="error">{error}</Aviso> : null}
        <Boton texto="Leer un documento" onPress={() => router.push("/lector/nuevo")} />
        <Boton texto="Preguntar a la IA" onPress={() => router.push("/lector/chat")} />
        <Boton secundario texto="Mis plantillas" onPress={() => router.push("/lector/plantillas")} />

        <Tarjeta>
          <Texto negrita>Mis documentos</Texto>
          {documentos.length === 0 ? <Texto apagado>Todavía no has leído documentos.</Texto> : documentos.map((d) => (
            <Pressable key={d.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/lector/documento", params: { id: d.id } })}
              style={{ paddingVertical: 8, minHeight: medidas.toque, borderBottomWidth: 1, borderBottomColor: p.linea }}>
              <Texto>{fechaCorta(d.creada_en)} · {d.plantilla ?? "Documento"}{d.estado === "lista" ? ` · ${d.filas.length} ${d.filas.length === 1 ? "fila" : "filas"}` : ""}</Texto>
              <Texto apagado chico>{ESTADO_DOCUMENTO[d.estado] ?? d.estado}</Texto>
            </Pressable>
          ))}
        </Tarjeta>
      </ScrollView>
    </SafeAreaView>
  );
}
