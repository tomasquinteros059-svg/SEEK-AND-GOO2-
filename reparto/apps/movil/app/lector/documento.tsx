// Modo lector · un documento: lo leído (fila por fila), las dudas de la IA y «Compartir Excel».
// Corregir celdas se hace en la página web (pantalla más grande); aquí se puede volver a leer o borrar.
import { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { nombreArchivo, tablaDePlantilla } from "@reparto/dominio";
import { medidas } from "@reparto/ui-tokens";
import { compartirExcel } from "../../src/excel";
import { borrarDocumento, type Documento, ESTADO_DOCUMENTO, fechaCorta, leerOtraVez, unDocumento } from "../../src/lector";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Cargando, Tarjeta, Texto, Titulo } from "../../src/ui";

const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());

export default function VerDocumento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = usePaleta();
  const [d, setD] = useState<Documento | null | undefined>(undefined);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "ok" | "error" } | null>(null);

  const cargar = useCallback(async () => { if (id) setD(await unDocumento(id)); }, [id]);
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));
  // Mientras se lee, se revisa cada pocos segundos.
  useEffect(() => {
    if (d?.estado !== "pendiente" && d?.estado !== "leyendo") return;
    const reloj = setInterval(() => void cargar(), 4000);
    return () => clearInterval(reloj);
  }, [d?.estado, cargar]);

  if (d === undefined) return <Cargando />;
  if (d === null) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo, padding: medidas.espacio.m, gap: medidas.espacio.m }}>
        <Aviso tipo="error">No encontré ese documento.</Aviso>
        <Boton texto="Volver" onPress={() => router.replace("/lector")} />
      </SafeAreaView>
    );
  }
  const lista = d.estado === "lista" || d.estado === "usada";
  const columnas = d.columnas ?? [];

  async function compartir() {
    setOcupado(true);
    setAviso(null);
    try {
      await compartirExcel(tablaDePlantilla(columnas, d!.filas), `${nombreArchivo(d!.plantilla ?? "documento")}-${hoy()}`);
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "No pude crear el Excel.", tipo: "error" });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }}>
        <Titulo>{d.plantilla ?? "Documento"}</Titulo>
        <Texto apagado>{fechaCorta(d.creada_en)} · {d.fotos.length} {d.fotos.length === 1 ? "foto" : "fotos"} · {ESTADO_DOCUMENTO[d.estado] ?? d.estado}</Texto>
        {d.nota ? <Texto>Nota: {d.nota}</Texto> : null}
        {aviso ? <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso> : null}
        {d.estado === "pendiente" || d.estado === "leyendo" ? <Aviso>Leyendo el documento… se actualiza solo.</Aviso> : null}
        {d.estado === "error" ? (
          <>
            <Aviso tipo="error">No se pudo leer: {d.error ?? "error desconocido"}</Aviso>
            <Boton texto="Intentar de nuevo" onPress={() => void leerOtraVez(d.id).then(cargar)} />
          </>
        ) : null}

        {lista ? (
          <>
            <Texto negrita>{d.filas.length} {d.filas.length === 1 ? "fila leída" : "filas leídas"}</Texto>
            <Boton texto="Compartir Excel" onPress={() => void compartir()} ocupado={ocupado} deshabilitado={d.filas.length === 0} />
            <Boton secundario texto="Preguntar a la IA sobre mis datos" onPress={() => router.push("/lector/chat")} />
            {d.avisos.length > 0 ? (
              <Tarjeta>
                <Texto negrita>Revisa esto</Texto>
                {d.avisos.map((a, i) => <Texto key={i}>• {a}</Texto>)}
              </Tarjeta>
            ) : null}
            {d.filas.map((f, i) => (
              <Tarjeta key={i}>
                <Texto negrita>Fila {i + 1}</Texto>
                {columnas.map((c) => (
                  <View key={c} style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 2 }}><Texto apagado chico>{c}</Texto></View>
                    <View style={{ flex: 3 }}><Texto>{f[c] || "—"}</Texto></View>
                  </View>
                ))}
              </Tarjeta>
            ))}
            <Texto apagado chico>Para corregir celdas, abre este documento en la página web; aquí se comparte tal como está.</Texto>
          </>
        ) : null}

        <Boton secundario texto="Volver" onPress={() => router.replace("/lector")} />
        <Boton secundario texto="Borrar este documento" onPress={() => void borrarDocumento(d.id).then(() => router.replace("/lector"))} />
      </ScrollView>
    </SafeAreaView>
  );
}
