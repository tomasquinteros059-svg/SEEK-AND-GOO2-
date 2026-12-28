// Modo lector · leer un documento: elegir plantilla, sacar las fotos y enviar.
import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import { type Foto, tomarFoto } from "../../src/fotos";
import { miEspacio, misPlantillas, type Plantilla } from "../../src/lector";
import { enviarLectura, LADO_DOCUMENTO, nuevoId, TOPE_FOTOS } from "../../src/lecturas";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Campo, Tarjeta, Texto, Titulo } from "../../src/ui";

const AUTOMATICO = "auto";

export default function NuevoDocumento() {
  const p = usePaleta();
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [elegida, setElegida] = useState<string>(AUTOMATICO);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [nota, setNota] = useState("");
  const [id, setId] = useState(nuevoId);
  const [paso, setPaso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    void miEspacio().then(misPlantillas).then((ps) => {
      setPlantillas(ps);
      setElegida((e) => (e !== AUTOMATICO && ps.some((x) => x.id === e) ? e : ps.length === 1 ? ps[0]!.id : AUTOMATICO));
    }).catch((e: Error) => setError(e.message));
  }, []));

  async function agregar(desde: "camara" | "galeria") {
    setError(null);
    const r = await tomarFoto(desde, LADO_DOCUMENTO);
    if (!r) return;
    if ("error" in r) return setError(r.error);
    setFotos((f) => [...f, r].slice(0, TOPE_FOTOS));
  }

  async function enviar() {
    if (fotos.length === 0) return;
    setError(null);
    try {
      const espacio = await miEspacio();
      await enviarLectura(id, espacio, fotos, nota, setPaso,
        { id: elegida === AUTOMATICO ? null : elegida, automatico: elegida === AUTOMATICO });
      const listo = id;
      setFotos([]);
      setNota("");
      setId(nuevoId());  // el próximo documento es otro
      router.replace({ pathname: "/lector/documento", params: { id: listo } });
    } catch (e) {
      // Las fotos se quedan: «Leer» reintenta con el mismo id, sin duplicar.
      setError(e instanceof Error ? e.message : "No se pudo enviar.");
    } finally {
      setPaso(null);
    }
  }

  const opciones = [...(plantillas.length > 1 ? [{ id: AUTOMATICO, nombre: "Que la IA elija" }] : []), ...plantillas];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }}>
        <Titulo>Leer un documento</Titulo>
        {error ? <Aviso tipo="error">{error}</Aviso> : null}

        <Tarjeta>
          <Texto negrita>Plantilla</Texto>
          {plantillas.length === 0 ? (
            <>
              <Texto apagado>Primero crea una plantilla con las columnas que quieres en el Excel.</Texto>
              <Boton texto="Crear plantilla" onPress={() => router.push("/lector/plantilla")} />
            </>
          ) : (
            <View style={e.opciones} accessibilityRole="radiogroup" accessibilityLabel="Plantilla">
              {opciones.map((o) => (
                <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: elegida === o.id }} accessibilityLabel={o.nombre}
                  onPress={() => setElegida(o.id)}
                  style={[e.opcion, { borderColor: elegida === o.id ? p.marca : p.linea, backgroundColor: elegida === o.id ? p.marca : "transparent" }]}>
                  <Texto>{elegida === o.id ? "● " : "○ "}{o.nombre}</Texto>
                </Pressable>
              ))}
            </View>
          )}
        </Tarjeta>

        <Tarjeta>
          <Texto negrita>{fotos.length === 0 ? "Fotos del documento" : `${fotos.length} ${fotos.length === 1 ? "foto" : "fotos"}`}</Texto>
          <Texto apagado chico>De frente, con buena luz y el documento entero. Varias páginas: una foto por cada una (hasta {TOPE_FOTOS}).</Texto>
          {fotos.length > 0 ? (
            <View style={e.miniaturas}>
              {fotos.map((f, i) => <Image key={f.uri} source={{ uri: f.uri }} style={e.miniatura} accessibilityLabel={`Foto ${i + 1} del documento`} />)}
            </View>
          ) : null}
          {fotos.length < TOPE_FOTOS ? (
            <>
              <Boton texto={fotos.length === 0 ? "Tomar foto" : "Tomar otra foto"} onPress={() => void agregar("camara")} deshabilitado={paso !== null} />
              <Boton secundario texto="Elegir de la galería" onPress={() => void agregar("galeria")} deshabilitado={paso !== null} />
            </>
          ) : null}
          {fotos.length > 0 ? <Boton secundario texto="Quitar la última foto" onPress={() => setFotos((f) => f.slice(0, -1))} deshabilitado={paso !== null} /> : null}
        </Tarjeta>

        {fotos.length > 0 && plantillas.length > 0 ? (
          <Tarjeta>
            <Campo etiqueta="Nota (opcional)" value={nota} onChangeText={setNota} maxLength={500} placeholder="Ej.: la segunda hoja está escrita a mano" />
            <Boton texto={paso ?? "Leer documento"} onPress={() => void enviar()} ocupado={paso !== null} />
          </Tarjeta>
        ) : null}
        <Boton secundario texto="Volver" onPress={() => router.back()} deshabilitado={paso !== null} />
      </ScrollView>
    </SafeAreaView>
  );
}

const e = StyleSheet.create({
  opciones: { gap: 8 },
  opcion: { borderWidth: 2, borderRadius: 10, padding: 12, minHeight: medidas.toque, justifyContent: "center" },
  miniaturas: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  miniatura: { width: 96, height: 128, borderRadius: 8 },
});
