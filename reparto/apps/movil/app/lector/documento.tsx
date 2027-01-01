// Escan · un documento: lo leído fila por fila (se puede corregir), las dudas de la IA y «Compartir Excel».
import { useCallback, useState } from "react";
import { Image, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { nombreArchivo, tablaDePlantilla } from "@reparto/dominio";
import { medidas } from "@reparto/ui-tokens";
import { compartirExcel } from "../../src/excel";
import { borrarDocumento, type Documento, ESTADO_DOCUMENTO, fechaCorta, guardarFilas, leerOtraVez, unDocumento } from "../../src/lector";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Campo, Cargando, Tarjeta, Texto, Titulo } from "../../src/ui";

const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
type Fila = Record<string, string>;

export default function VerDocumento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = usePaleta();
  const [d, setD] = useState<Documento | null | undefined>(undefined);
  const [editando, setEditando] = useState<Fila[] | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "ok" | "error" } | null>(null);

  const cargar = useCallback(async () => { if (id) setD(await unDocumento(id)); }, [id]);
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  if (d === undefined) return <Cargando />;
  if (d === null) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo, padding: medidas.espacio.m, gap: medidas.espacio.m }}>
        <Aviso tipo="error">No encontré ese documento.</Aviso>
        <Boton texto="Volver" onPress={() => router.replace("/lector")} />
      </SafeAreaView>
    );
  }
  const doc = d;
  const columnas = doc.columnas ?? [];
  const filas = editando ?? doc.filas;

  async function compartir() {
    setOcupado("excel");
    setAviso(null);
    try {
      await compartirExcel(tablaDePlantilla(columnas, doc.filas), `${nombreArchivo(doc.plantilla ?? "documento")}-${hoy()}`);
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "No pude crear el Excel.", tipo: "error" });
    } finally {
      setOcupado(null);
    }
  }

  async function reintentar() {
    setOcupado("leer");
    setAviso(null);
    setD(await leerOtraVez(doc.id));
    setOcupado(null);
  }

  async function guardar() {
    if (!editando) return;
    await guardarFilas(doc.id, editando);
    setEditando(null);
    await cargar();
    setAviso({ texto: "Cambios guardados.", tipo: "ok" });
  }

  const cambiar = (i: number, c: string, v: string) => setEditando((fs) => (fs ?? doc.filas).map((f, j) => (j === i ? { ...f, [c]: v } : f)));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }} keyboardShouldPersistTaps="handled">
        <Titulo>{doc.plantilla ?? "Documento"}</Titulo>
        <Texto apagado>
          {fechaCorta(doc.creada_en)} · {doc.fotos.length === 0 && doc.autor ? "las fotos quedaron en el teléfono de quien lo leyó" : `${doc.fotos.length} ${doc.fotos.length === 1 ? "foto" : "fotos"}`} · {ESTADO_DOCUMENTO[doc.estado] ?? doc.estado}
          {doc.modelo === "simulado" ? " · modo simulado" : ""}
          {doc.autor ? ` · subido por ${doc.autor}` : ""}
        </Texto>
        {doc.nota ? <Texto>Nota: {doc.nota}</Texto> : null}
        {aviso ? <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso> : null}

        {doc.estado !== "lista" ? (
          <>
            {doc.estado === "error" ? <Aviso tipo="error">No se pudo leer: {doc.error ?? "error desconocido"}</Aviso>
              : <Aviso>La lectura no terminó (¿se cerró la app?).</Aviso>}
            <Boton texto={ocupado === "leer" ? "Leyendo…" : "Intentar de nuevo"} onPress={() => void reintentar()} ocupado={ocupado === "leer"} />
          </>
        ) : (
          <>
            <Texto negrita>{filas.length} {filas.length === 1 ? "fila leída" : "filas leídas"}</Texto>
            {editando ? (
              <>
                <Boton texto="Guardar cambios" onPress={() => void guardar()} />
                <Boton secundario texto="Agregar fila" onPress={() => setEditando((fs) => [...(fs ?? doc.filas), Object.fromEntries(columnas.map((c) => [c, ""]))])} />
                <Boton secundario texto="Cancelar" onPress={() => setEditando(null)} />
              </>
            ) : (
              <>
                <Boton texto="Compartir Excel" onPress={() => void compartir()} ocupado={ocupado === "excel"} deshabilitado={doc.filas.length === 0} />
                <Boton secundario texto="Corregir datos" onPress={() => { setAviso(null); setEditando(doc.filas); }} />
                <Boton secundario texto="Preguntar a la IA sobre mis datos" onPress={() => router.push("/lector/chat")} />
              </>
            )}
            {doc.avisos.length > 0 && !editando ? (
              <Tarjeta>
                <Texto negrita>Revisa esto</Texto>
                {doc.avisos.map((a, i) => <Texto key={i}>• {a}</Texto>)}
              </Tarjeta>
            ) : null}
            {filas.map((f, i) => (
              <Tarjeta key={i}>
                <Texto negrita>Fila {i + 1}</Texto>
                {columnas.map((c) => editando ? (
                  <Campo key={c} etiqueta={`${c}, fila ${i + 1}`} value={f[c] ?? ""} onChangeText={(v) => cambiar(i, c, v)} />
                ) : (
                  <View key={c} style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 2 }}><Texto apagado chico>{c}</Texto></View>
                    <View style={{ flex: 3 }}><Texto>{f[c] || "—"}</Texto></View>
                  </View>
                ))}
                {editando ? <Boton secundario texto={`Quitar la fila ${i + 1}`} onPress={() => setEditando((fs) => (fs ?? doc.filas).filter((_, j) => j !== i))} /> : null}
              </Tarjeta>
            ))}
          </>
        )}

        {!editando ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {doc.fotos.map((u, i) => <Image key={u} source={{ uri: u }} style={{ width: 96, height: 128, borderRadius: 8 }} accessibilityLabel={`Foto ${i + 1} del documento`} />)}
            </View>
            <Boton secundario texto="Volver" onPress={() => router.replace("/lector")} />
            <Boton secundario texto="Borrar este documento" onPress={() => void borrarDocumento(doc.id).then(() => router.replace("/lector"))} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
