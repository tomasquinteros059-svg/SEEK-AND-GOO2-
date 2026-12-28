// Modo lector · crear o editar una plantilla (columnas una por línea).
import { useEffect, useState } from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { medidas } from "@reparto/ui-tokens";
import { borrarPlantilla, guardarPlantilla, misPlantillas } from "../../src/lector";
import { usePaleta } from "../../src/tema";
import { Aviso, Boton, Campo, Titulo } from "../../src/ui";

export default function EditarPlantilla() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const p = usePaleta();
  const [nombre, setNombre] = useState("");
  const [columnas, setColumnas] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!id) return;
    void misPlantillas().then((ps) => {
      const x = ps.find((y) => y.id === id);
      if (!x) return;
      setNombre(x.nombre);
      setColumnas(x.columnas.join("\n"));
      setDescripcion(x.descripcion ?? "");
    });
  }, [id]);

  async function guardar() {
    setOcupado(true);
    const e = await guardarPlantilla(id ?? null, nombre, columnas, descripcion);
    setOcupado(false);
    if (e) return setError(e);
    router.back();
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.fondo }}>
      <ScrollView contentContainerStyle={{ padding: medidas.espacio.m, gap: medidas.espacio.m }} keyboardShouldPersistTaps="handled">
        <Titulo>{id ? "Editar plantilla" : "Nueva plantilla"}</Titulo>
        {error ? <Aviso tipo="error">{error}</Aviso> : null}
        <Campo etiqueta="Nombre del documento" value={nombre} onChangeText={setNombre} maxLength={60} placeholder="Ej.: Factura de proveedor" />
        <Campo etiqueta="Columnas del Excel, una por línea" value={columnas} onChangeText={setColumnas} multiline
          placeholder={"N° factura\nFecha\nProveedor\nTotal"} ayuda="En el orden en que las quieres en el Excel. Hasta 40." />
        <Campo etiqueta="Ayuda para la IA (opcional)" value={descripcion} onChangeText={setDescripcion} maxLength={300}
          placeholder="Ej.: una fila por cada producto" />
        <Boton texto={id ? "Guardar cambios" : "Crear plantilla"} onPress={() => void guardar()} ocupado={ocupado} />
        {id ? <Boton secundario texto="Borrar esta plantilla" onPress={() => void borrarPlantilla(id).then(() => router.back())} /> : null}
        <Boton secundario texto="Volver" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
