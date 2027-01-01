// Escan · chat con la IA sobre los datos de mis documentos leídos.
import { useCallback, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import { borrarConversacion, type Equipo, type MensajeChat, miEquipo, misMensajes, preguntar } from "../../src/lector";
import { fuentes, usePaleta } from "../../src/tema";
import { Aviso, Boton, Texto, Titulo } from "../../src/ui";

const SUGERENCIAS_EQUIPO = [
  "Resumen de ventas de los últimos 6 meses",
  "¿Qué cliente nos compró más este año?",
  "¿Quién del equipo subió más documentos este mes?",
  "Recuerda que la meta de ventas es $5.000.000 al mes",
];
const SUGERENCIAS = [
  "¿Cuánto suman los totales de mis facturas?",
  "¿Qué proveedor aparece más veces?",
  "Resume lo que leí esta semana",
];

export default function Chat() {
  const p = usePaleta();
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lista = useRef<ScrollViewInstance>(null);
  const [equipo, setEquipo] = useState<Equipo | null>(null);

  useFocusEffect(useCallback(() => { void misMensajes().then(setMensajes); void miEquipo().then(setEquipo); }, []));
  const bajar = () => setTimeout(() => lista.current?.scrollToEnd({ animated: true }), 50);

  async function enviar(pregunta: string) {
    const q = pregunta.trim();
    if (!q || pensando) return;
    setError(null);
    setTexto("");
    const ahora = new Date().toISOString();
    setMensajes((m) => [...m, { id: `p-${ahora}`, rol: "usuario", texto: q, creado_en: ahora }]);
    setPensando(true);
    bajar();
    try {
      const r = await preguntar(q);
      setMensajes((m) => [...m, { id: `r-${ahora}`, rol: "asistente", texto: r, creado_en: new Date().toISOString() }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pude preguntar.");
      setTexto(q);  // para reintentar sin escribir de nuevo
      setMensajes((m) => m.filter((x) => x.id !== `p-${ahora}`));
    } finally {
      setPensando(false);
      bajar();
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView ref={lista} contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.s }} onContentSizeChange={bajar}>
          <Titulo>{equipo ? "Chat del equipo" : "Preguntar a la IA"}</Titulo>
          <Texto apagado>
            {equipo
              ? `Pregunta sobre todo lo que leyó el equipo «${equipo.nombre}»: pide informes, resúmenes o totales. Para que recuerde algo, empieza con «Recuerda que…».`
              : "Pregunta lo que quieras sobre los datos de tus documentos leídos. La IA responde solo con tus datos."}
          </Texto>
          {mensajes.length === 0 ? (
            <View style={{ gap: 8 }}>
              <Texto negrita>Por ejemplo:</Texto>
              {(equipo ? SUGERENCIAS_EQUIPO : SUGERENCIAS).map((s) => <Boton key={s} secundario texto={s} onPress={() => void enviar(s)} />)}
            </View>
          ) : null}
          {mensajes.map((m) => (
            <View key={m.id} accessibilityLabel={m.rol === "usuario" ? "Tu pregunta" : "Respuesta de la IA"}
              style={{
                alignSelf: m.rol === "usuario" ? "flex-end" : "flex-start", maxWidth: "88%", padding: 12, borderRadius: 14,
                backgroundColor: m.rol === "usuario" ? p.marca : p.superficie, borderWidth: m.rol === "usuario" ? 0 : 1, borderColor: p.linea,
              }}>
              {m.rol === "usuario"
                ? <Text style={{ color: p.marcaTinta, fontFamily: fuentes.texto, fontSize: medidas.texto.normal }}>{m.texto}</Text>
                : <Texto>{m.texto}</Texto>}
            </View>
          ))}
          {pensando ? <Texto apagado>{equipo ? "La IA está revisando la base del equipo…" : "La IA está revisando tus datos…"}</Texto> : null}
          {error ? <Aviso tipo="error">{error}</Aviso> : null}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 8, padding: medidas.espacio.s, borderTopWidth: 1, borderTopColor: p.linea, backgroundColor: p.fondo }}>
          <TextInput value={texto} onChangeText={setTexto} placeholder="Escribe tu pregunta" placeholderTextColor={p.apagado}
            accessibilityLabel="Tu pregunta" multiline maxLength={2000} onSubmitEditing={() => void enviar(texto)}
            style={{ flex: 1, minHeight: medidas.toque, maxHeight: 120, borderWidth: 1, borderColor: p.linea, borderRadius: 10,
              paddingHorizontal: 12, paddingVertical: 10, color: p.tinta, backgroundColor: p.superficie, fontFamily: fuentes.texto, fontSize: medidas.texto.normal }} />
          <View style={{ width: 110 }}><Boton texto="Enviar" onPress={() => void enviar(texto)} ocupado={pensando} deshabilitado={!texto.trim()} /></View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: medidas.espacio.s, paddingBottom: medidas.espacio.s }}>
          <View style={{ flex: 1 }}><Boton secundario texto="Volver" onPress={() => router.back()} /></View>
          {mensajes.length > 0 ? (
            <View style={{ flex: 1 }}><Boton secundario texto="Borrar conversación" onPress={() => void borrarConversacion().then(() => setMensajes([]))} /></View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
