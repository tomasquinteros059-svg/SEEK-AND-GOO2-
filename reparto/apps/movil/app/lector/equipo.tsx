// Escan · equipo: crear uno, unirse con un enlace de invitación, invitar a otros y ver lo que el chat recuerda.
// En un equipo, las plantillas, los documentos leídos y la memoria del chat son los mismos en todos los teléfonos.
import { useCallback, useState } from "react";
import { Platform, ScrollView, Share, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import {
  codigoDe, crearEquipo, type Equipo, infoEquipo, miMemoria, nuevaInvitacion, olvidar, type Recuerdo, salirDelEquipo, sincronizar, unirmeAEquipo,
} from "../../src/lector";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Campo, Cargando, Tarjeta, Texto, Titulo } from "../../src/ui";

type Mensaje = { texto: string; tipo: "ok" | "error" | "info" };

async function compartirEnlace(enlace: string, equipo: string): Promise<string> {
  const texto = `Únete al equipo «${equipo}» en Escan: ${enlace}\n\nSi tienes la app en Android, abre Escan → Equipo → «Unirme» y pega este enlace.`;
  try {
    if (Platform.OS !== "web" || typeof navigator !== "undefined" && "share" in navigator) {
      await Share.share({ message: texto });
      return "Listo para compartir.";
    }
  } catch { /* se copia abajo */ }
  try {
    await navigator.clipboard.writeText(texto);
    return "Enlace copiado: pégalo en WhatsApp o en un correo.";
  } catch {
    return "Copia el enlace de arriba y mándalo.";
  }
}

export default function PantallaEquipo() {
  const p = usePaleta();
  const { c } = useLocalSearchParams<{ c?: string }>();
  const [equipo, setEquipo] = useState<Equipo | null | undefined>(undefined);
  const [memoria, setMemoria] = useState<Recuerdo[]>([]);
  const [modo, setModo] = useState<"unirse" | "crear">("unirse");
  const [nombreEquipo, setNombreEquipo] = useState("");
  const [persona, setPersona] = useState("");
  const [enlace, setEnlace] = useState(c ? String(c) : "");
  const [invitacion, setInvitacion] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);

  const cargar = useCallback(async () => {
    const e = await infoEquipo();
    setEquipo(e);
    if (e) {
      await sincronizar();
      setMemoria(await miMemoria());
    }
  }, []);
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  async function hacer(cual: string, f: () => Promise<void>) {
    setOcupado(cual);
    setMensaje(null);
    try {
      await f();
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : "No se pudo.", tipo: "error" });
    } finally {
      setOcupado(null);
    }
  }

  if (equipo === undefined) return <Cargando />;

  if (!equipo) {
    const valido = persona.trim().length >= 2 && (modo === "crear" ? nombreEquipo.trim().length >= 2 : codigoDe(enlace).includes("."));
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
        <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }} keyboardShouldPersistTaps="handled">
          <Titulo>Trabajar en equipo</Titulo>
          <Texto apagado>
            En un equipo, lo que uno lee lo ven todos: las mismas plantillas, los mismos documentos, y el chat responde con la base de todos
            y recuerda lo que le pidan. Las fotos y tu conversación con el chat quedan solo en tu teléfono.
          </Texto>
          {c ? <Aviso>Te invitaron a un equipo. Escribe tu nombre y toca «Unirme».</Aviso> : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Boton secundario={modo !== "unirse"} texto="Unirme" onPress={() => setModo("unirse")} /></View>
            <View style={{ flex: 1 }}><Boton secundario={modo !== "crear"} texto="Crear un equipo" onPress={() => setModo("crear")} /></View>
          </View>
          <Campo etiqueta="Tu nombre" value={persona} onChangeText={setPersona} maxLength={40} placeholder="Como te verá el equipo" />
          {modo === "crear" ? (
            <Campo etiqueta="Nombre del equipo" value={nombreEquipo} onChangeText={setNombreEquipo} maxLength={60} placeholder="Ej.: Ferretería Lo Prado" />
          ) : (
            <Campo etiqueta="Enlace de invitación" value={enlace} onChangeText={setEnlace} autoCapitalize="none" autoCorrect={false}
              placeholder="Pega aquí el enlace que te mandaron" ayuda="Lo crea alguien del equipo en Escan → Equipo → «Invitar»." />
          )}
          {mensaje ? <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso> : null}
          <Texto apagado chico>Los documentos que ya tienes en este teléfono se suben a la base del equipo.</Texto>
          <Boton texto={modo === "crear" ? "Crear el equipo" : "Unirme"} ocupado={ocupado === "entrar"} deshabilitado={!valido}
            onPress={() => void hacer("entrar", async () => {
              try {
                if (modo === "crear") setInvitacion(await crearEquipo(nombreEquipo, persona));
                else await unirmeAEquipo(enlace, persona);
              } finally {
                await cargar();
              }
              setMensaje({ texto: modo === "crear" ? "Equipo creado. Ahora invita a los demás." : "¡Listo! Ya estás en el equipo.", tipo: "ok" });
            })} />
          <Boton secundario texto="Volver" onPress={() => router.replace("/lector")} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }}>
        <Titulo>{equipo.nombre}</Titulo>
        <Texto apagado>Estás como {equipo.persona}. Lo que lee cada uno aparece en los teléfonos de todos en unos segundos.</Texto>
        {mensaje ? <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso> : null}

        <Tarjeta>
          <Texto negrita>Invitar al equipo</Texto>
          <Texto apagado>Manda el enlace por WhatsApp o correo. Se abre en el navegador del celular o en la app de Android.</Texto>
          {invitacion ? (
            <>
              <Texto chico>{invitacion}</Texto>
              <Boton texto="Compartir el enlace" onPress={() => void compartirEnlace(invitacion, equipo.nombre).then((t) => setMensaje({ texto: t, tipo: "ok" }))} />
            </>
          ) : (
            <Boton texto="Invitar" ocupado={ocupado === "invitar"} onPress={() => void hacer("invitar", async () => {
              const e = await nuevaInvitacion();
              setInvitacion(e);
              setMensaje({ texto: await compartirEnlace(e, equipo.nombre), tipo: "ok" });
            })} />
          )}
          <Texto apagado chico>Cada vez que tocas «Invitar» se crea un enlace nuevo y el anterior deja de servir.</Texto>
        </Tarjeta>

        <Tarjeta>
          <Texto negrita>{equipo.miembros.length} {equipo.miembros.length === 1 ? "persona" : "personas"}</Texto>
          {equipo.miembros.map((m, i) => <Texto key={`${m}-${i}`}>• {m}{m === equipo.persona ? " (tú)" : ""}</Texto>)}
        </Tarjeta>

        <Tarjeta>
          <Texto negrita>Lo que el chat recuerda</Texto>
          {memoria.length === 0
            ? <Texto apagado>Nada todavía. En el chat escribe, por ejemplo: «Recuerda que la meta de ventas es $5.000.000 al mes».</Texto>
            : memoria.map((m) => (
              <View key={m.id} style={{ gap: 4, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: p.linea }}>
                <Texto>{m.texto}</Texto>
                <Texto apagado chico>{m.autor ? `Lo pidió ${m.autor}` : ""}</Texto>
                <Boton secundario texto="Olvidar" onPress={() => void olvidar(m.id).then(async () => setMemoria(await miMemoria()))} />
              </View>
            ))}
        </Tarjeta>

        <Boton texto="Preguntar al chat del equipo" onPress={() => router.push("/lector/chat")} />
        <Boton secundario texto="Actualizar" ocupado={ocupado === "sync"} onPress={() => void hacer("sync", async () => {
          const error = await sincronizar();
          await cargar();
          setMensaje(error ? { texto: error, tipo: "error" } : { texto: "Al día.", tipo: "ok" });
        })} />
        <Boton secundario texto="Volver" onPress={() => router.replace("/lector")} />
        <Boton secundario texto="Salir del equipo" ocupado={ocupado === "salir"} onPress={() => void hacer("salir", async () => {
          await salirDelEquipo();
          setInvitacion(null);
          await cargar();
          setMensaje({ texto: "Saliste del equipo. Lo que ya estaba en este teléfono se queda aquí.", tipo: "info" });
        })} />
      </ScrollView>
    </SafeAreaView>
  );
}
