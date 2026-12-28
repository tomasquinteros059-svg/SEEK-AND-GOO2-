// Modo lector · mis plantillas: cada tipo de documento con las columnas del Excel.
import { useCallback, useState } from "react";
import { Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import { miEspacio, misPlantillas, type Plantilla } from "../../src/lector";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Tarjeta, Texto, Titulo } from "../../src/ui";

export default function Plantillas() {
  const p = usePaleta();
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    void miEspacio().then(misPlantillas).then(setPlantillas).catch((e: Error) => setError(e.message));
  }, []));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }}>
        <Titulo>Mis plantillas</Titulo>
        <Texto apagado>Cada plantilla es un tipo de documento con las columnas que quieres en el Excel.</Texto>
        {error ? <Aviso tipo="error">{error}</Aviso> : null}
        {plantillas.map((x) => (
          <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={x.nombre}
            onPress={() => router.push({ pathname: "/lector/plantilla", params: { id: x.id } })}>
            <Tarjeta>
              <Texto negrita>{x.nombre}</Texto>
              <Texto apagado chico>{x.columnas.join(" · ")}</Texto>
            </Tarjeta>
          </Pressable>
        ))}
        <Boton texto="Nueva plantilla" onPress={() => router.push("/lector/plantilla")} />
        <Boton secundario texto="Volver" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
