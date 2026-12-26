// Fotografiar documentos (guías de despacho, lista de pedidos, guía firmada) y mandarlos al administrador.
// La IA los lee y el administrador los revisa en el panel antes de crear entregas.
import { useCallback, useState } from "react";
import { Image, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import { type Foto, tomarFoto } from "../src/fotos";
import { enviarLectura, LADO_DOCUMENTO, type LecturaEnviada, misLecturas, nuevoId, TOPE_FOTOS } from "../src/lecturas";
import { useSesion } from "../src/sesion";
import { usePaleta } from "../src/tema";
import { Aviso, Boton, Campo, Tarjeta, Texto, Titulo } from "../src/ui";

const ESTADO: Record<string, string> = {
  pendiente: "Por leer", leyendo: "Leyendo", lista: "Leído · lo revisa el administrador",
  error: "No se pudo leer · el administrador lo verá", usada: "Revisado por el administrador", descartada: "Descartado",
};
const TIPO: Record<string, string> = {
  guia_despacho: "Guías de despacho", lista_pedidos: "Lista de pedidos", guia_firmada: "Guía firmada",
  factura: "Factura", otro: "Documento", ilegible: "Documento ilegible",
};

export default function Leer() {
  const { empresa, nombre } = useLocalSearchParams<{ empresa: string; nombre?: string }>();
  const { usuario } = useSesion();
  const p = usePaleta();
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [nota, setNota] = useState("");
  const [id, setId] = useState(nuevoId);
  const [paso, setPaso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "ok" | "error" } | null>(null);
  const [enviadas, setEnviadas] = useState<LecturaEnviada[]>([]);
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(async () => {
    if (!empresa || !usuario) return;
    setCargando(true);
    setEnviadas(await misLecturas(empresa, usuario.id));
    setCargando(false);
  }, [empresa, usuario]);
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  async function agregar(desde: "camara" | "galeria") {
    setAviso(null);
    const r = await tomarFoto(desde, LADO_DOCUMENTO);
    if (!r) return;
    if ("error" in r) return setAviso({ texto: r.error, tipo: "error" });
    setFotos((f) => [...f, r].slice(0, TOPE_FOTOS));
  }

  async function enviar() {
    if (!empresa || fotos.length === 0) return;
    setAviso(null);
    try {
      const r = await enviarLectura(id, empresa, fotos, nota, setPaso);
      setAviso({
        tipo: "ok",
        texto: r.leidas === null
          ? "Enviado. El administrador lo verá cuando termine de leerse."
          : `Enviado. Se leyeron ${r.leidas} ${r.leidas === 1 ? "entrega" : "entregas"}; el administrador las revisa.`,
      });
      setFotos([]);
      setNota("");
      setId(nuevoId());  // el próximo documento es otro
      await cargar();
    } catch (e) {
      // Las fotos se quedan: «Enviar» reintenta con el mismo id, sin duplicar.
      setAviso({ texto: e instanceof Error ? e.message : "No se pudo enviar.", tipo: "error" });
    } finally {
      setPaso(null);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={() => void cargar()} />}>
        <Titulo>Fotografiar documentos</Titulo>
        <Texto apagado>{nombre ? `${nombre} · ` : ""}Guías de despacho, la lista de pedidos o una guía firmada. Se leen solas y le llegan al administrador.</Texto>
        {aviso ? <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso> : null}

        <Tarjeta>
          <Texto negrita>{fotos.length === 0 ? "Fotos del documento" : `${fotos.length} ${fotos.length === 1 ? "foto" : "fotos"}`}</Texto>
          <Texto apagado chico>De frente, con buena luz y el documento entero. Varias guías o varias hojas: una foto por cada una (hasta {TOPE_FOTOS}).</Texto>
          {fotos.length > 0 ? (
            <View style={e.miniaturas}>
              {fotos.map((f, i) => (
                <Image key={f.uri} source={{ uri: f.uri }} style={e.miniatura} accessibilityLabel={`Foto ${i + 1} del documento`} />
              ))}
            </View>
          ) : null}
          {fotos.length < TOPE_FOTOS ? (
            <>
              <Boton texto={fotos.length === 0 ? "Tomar foto" : "Tomar otra foto"} onPress={() => void agregar("camara")} deshabilitado={paso !== null} />
              <Boton secundario texto="Elegir de la galería" onPress={() => void agregar("galeria")} deshabilitado={paso !== null} />
            </>
          ) : null}
          {fotos.length > 0 ? (
            <Boton secundario texto="Quitar la última foto" onPress={() => setFotos((f) => f.slice(0, -1))} deshabilitado={paso !== null} />
          ) : null}
        </Tarjeta>

        {fotos.length > 0 ? (
          <Tarjeta>
            <Campo etiqueta="Nota para el administrador (opcional)" value={nota} onChangeText={setNota} maxLength={500}
              placeholder="Ej.: guías que me pasaron en bodega" multiline />
            <Boton texto={paso ?? "Enviar al administrador"} onPress={() => void enviar()} ocupado={paso !== null} />
          </Tarjeta>
        ) : null}

        {enviadas.length > 0 ? (
          <Tarjeta>
            <Texto negrita>Enviados</Texto>
            {enviadas.map((l) => (
              <View key={l.id} style={{ gap: 2 }}>
                <Texto>
                  {new Date(l.creada_en).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  {" · "}{l.tipo_documento ? TIPO[l.tipo_documento] ?? "Documento" : "Documento"}
                  {l.filas.length ? ` · ${l.filas.length} ${l.filas.length === 1 ? "entrega" : "entregas"}` : ""}
                </Texto>
                <Texto apagado chico>{ESTADO[l.estado] ?? l.estado}</Texto>
              </View>
            ))}
          </Tarjeta>
        ) : null}

        <Boton secundario texto="Volver" onPress={() => router.back()} deshabilitado={paso !== null} />
      </ScrollView>
    </SafeAreaView>
  );
}

const e = StyleSheet.create({
  miniaturas: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  miniatura: { width: 96, height: 128, borderRadius: 8 },
});
