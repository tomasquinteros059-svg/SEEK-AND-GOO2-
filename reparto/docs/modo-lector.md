# Escan: leer documentos y crear Excel

Pedido del cliente (28 de diciembre de 2026): «necesito que esta app solo sea lector de documentos y creación de Excel».

Decisiones:
- **Reparto:** se oculta, no se borra. Entregas, rutas, conductores y agentes siguen en el código y en la base, y se vuelven a encender con `MODO=reparto`.
- **Columnas:** las define cada persona con plantillas propias.
- **Dónde se usa:** app (Android y iPhone) y página web.
- **Cuentas:** cada persona tiene la suya y entra con un código al correo.

Cambio del 29 de diciembre: «Escan, sin términos y privacidad, solo haremos una APK».
- **Nombre:** la app se llama **Escan** (paquete de Android `cl.escan.app`).
- **Sin Términos ni Privacidad:** la app no los pide al crear la cuenta.
- **Solo APK de Android:** la página web y el iPhone quedan en el código, pero no se publican.
- **Permisos:** Escan solo pide la cámara y las fotos. El de ubicación queda bloqueado.

**Estado:** construido y probado aquí en modo simulado. Para que lea fotos de verdad falta la clave de IA en Supabase (ver «Configurar»).

## Cómo funciona
| Paso | Qué hace la persona |
|---|---|
| Entrar | Escribe su correo, recibe un código de 6 dígitos y completa nombre y teléfono (sin Términos ni Privacidad). |
| Plantillas | Cada plantilla es un tipo de documento con las columnas del Excel, una por línea, y una ayuda opcional para la IA (por ejemplo «una fila por producto»). Al entrar por primera vez trae tres de ejemplo: **Factura**, **Guía de despacho** y **Lista de pedidos**. Se pueden cambiar o borrar (hasta 30 por persona y 40 columnas cada una). |
| Leer | Elige la plantilla, o «Que la IA elija» entre las suyas. Saca de 1 a 10 fotos, por ejemplo varias páginas o varias boletas, y toca **Leer documento**. |
| Revisar | Ve lo leído fila por fila y las dudas de la IA en «Revisa esto». En la web puede **corregir celdas, agregar o quitar filas** y guardar. |
| Excel | En la web, **Descargar Excel**. En el celular, **Compartir Excel** (WhatsApp, correo, Drive…). Las columnas son las de la plantilla. |
| Preguntar | En la app, **Preguntar a la IA**: un chat para preguntar sobre los datos de sus documentos leídos («¿cuánto suman mis facturas de diciembre?», «¿qué proveedor se repite más?»). La IA responde solo con esos datos y, si algo no está, lo dice. La conversación queda guardada y se puede borrar. |

**Privacidad:** cada persona ve solo sus documentos y sus plantillas.

## Armar la APK
1. En expo.dev → proyecto → **Environment variables**, ambiente `preview`: `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` (Supabase → Project Settings → API). Si ya estaban por la Fase 1, no hay que hacer nada.
2. GitHub → Actions → **«Escan · APK de Android»** → Run workflow, con los valores por omisión: android y preview.
3. En unos 15 a 20 minutos, la APK aparece en expo.dev → Builds. Desde ahí se descarga o se instala con el código QR. El celular pedirá permitir instalar apps de origen desconocido.

Si en GitHub → Settings → Variables ya existen `APP_NOMBRE` o `APP_ID` con los valores de Reparto, bórralas o cámbialas a `Escan` y `cl.escan.app`.

## Configurar (una vez)
1. **Supabase → Edge Functions → Secrets:** `ANTHROPIC_API_KEY`. Sin ella, la lectura queda en **modo simulado**: llena la plantilla con «Ejemplo 1, Ejemplo 2…» y lo avisa en pantalla.
2. GitHub → Actions → **«Reparto · migraciones (desarrollo)»** → Run workflow. Aplica las tablas nuevas y publica la función.
3. Página web en Cloudflare: no hay que hacer nada, porque el modo lector es el que viene por omisión. Para volver a Reparto completo, agrega en GitHub → Settings → Variables la variable `MODO` con el valor `reparto`.
4. App: el modo lector también viene por omisión. Para compilar Reparto completo, usa `EXPO_PUBLIC_MODO=reparto`.

## Costo
- **Chat:** Claude Sonnet 5.5 (se cambia con `MODELO_CHAT` en los Secrets de Supabase). Cada pregunta lleva los datos de sus documentos, hasta unos 100 mil tokens (los más recientes). Con pocos documentos cuesta menos de USD 0,01 por pregunta; con muchos, hasta unos USD 0,20. Las preguntas seguidas usan la caché y cuestan cerca de 10 veces menos en esa parte. El tope es de 150 preguntas por persona al día.
- Claude Sonnet 5.5, unos **USD 0,01 a 0,02 por foto** (≈ $10–20 CLP). Un documento de 3 páginas cuesta unos USD 0,05.
- Con «Que la IA elija» cuesta casi lo mismo: va en la misma llamada.
- **Tope de seguridad:** 300 documentos por persona cada 24 horas (`tope_lecturas_diario`).
- Cada lectura queda registrada con su costo (`acciones_asistente`), lo que sirve para cobrar por uso más adelante.

## Lista de aceptación (tu prueba)
1. [ ] Instala la APK y entra con tu correo: llega el código, completas nombre y teléfono **sin casilla de Términos**, y ves «Leer documentos». La app se llama Escan y no pide ubicación.
2. [ ] En **Plantillas** están Factura, Guía de despacho y Lista de pedidos. Crea una tuya, por ejemplo «Boleta» con N° boleta, Fecha, Comercio y Total.
3. [ ] Con la clave configurada, lee **una factura real** con la plantilla Factura: una fila por producto, con el número y la fecha repetidos en cada fila.
4. [ ] Lee **una lista escrita a mano** con «Que la IA elija»: elige Lista de pedidos, y lo dudoso sale en «Revisa esto».
5. [ ] Corrige una celda, toca **Guardar cambios**, recarga la página: el cambio sigue ahí. **Descargar Excel** abre en Excel o en Google Sheets.
6. [ ] En el **celular** (Android o iPhone): entra, lee un documento con 2 fotos, toca **Compartir Excel** y mándalo por WhatsApp.
7. [ ] Entra con **otra cuenta**: no ve tus documentos ni tus plantillas.
8. [ ] Con la clave configurada, en **Preguntar a la IA** pregunta «¿cuánto suman los totales de mis facturas?»: la suma calza con el Excel y dice de qué documentos salió. Pregunta algo que no está (por ejemplo «¿cuánto gasté en bencina?») y responde que no aparece en tus datos.

## Pendiente
- **Ícono:** la APK usa el ícono de Reparto. Si tienes uno de Escan, se reemplaza en `apps/movil/assets/`.
- **Términos y privacidad:** quitados por decisión del cliente. Si algún día se publica en Google Play, la tienda exige una política de privacidad, y además las fotos se envían a un proveedor de IA (Anthropic) para leerlas.
- **Corregir celdas en el celular:** hoy solo en la web. En el celular se ve lo leído y se comparte el Excel.
- **PDF y varias hojas:** hoy solo fotos (JPG, PNG) y un Excel de una hoja. Leer PDF o juntar varios documentos en un solo Excel son cambios medianos.
- **Cobro:** el costo por persona ya queda registrado; falta definir el precio y el medio de pago.

## Detalles técnicos
- **Base de datos:** `supabase/migrations/20261228000000_lector.sql` crea `plantillas`, `mi_espacio()`, `crear_lectura` con plantilla y `guardar_filas_lectura`. Pruebas en `supabase/tests/database/lector.test.sql`.
- **Espacio personal:** cada persona tiene una «empresa» propia marcada `{"personal": true}`. Así se reutilizan las reglas de acceso, las fotos privadas y el tope de gasto.
- **IA:** `supabase/functions/_compartido/leer-plantilla.ts`. Las columnas van en el esquema con claves cortas (c1, c2…) y su nombre real en la descripción, y la salida es JSON con esquema estricto. El texto del documento se trata como dato, nunca como instrucción.
- **Web:** `apps/web/src/app/lector/`. La variable de servidor `MODO` se lee en cada visita, sin volver a compilar.
- **Chat:** función `supabase/functions/preguntar` (lógica en `_compartido/preguntar.ts`) y tabla `mensajes_chat` (`20261229000000_chat.sql`). Los datos van en el mensaje de sistema, con caché, y se tratan como datos, nunca como instrucciones.
- **App:** `apps/movil/app/lector/`. El Excel se arma en el teléfono (`write-excel-file`) y se comparte con `expo-sharing`.
- **Pruebas de punta a punta:** el modo lector y Reparto completo se prueban los dos, cada uno en su servidor.
