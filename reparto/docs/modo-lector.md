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

Cambio del 29 de diciembre (2): la cuenta de Supabase quedó bloqueada por una factura pendiente, así que **Escan no usa Supabase**.
- **Sin cuentas:** la app abre directo. Plantillas, documentos, fotos y chat se guardan **solo en el teléfono**. Si se desinstala la app o se cambia de teléfono, se pierden (por eso conviene compartir el Excel).
- **IA:** un servidor pequeño en **Cloudflare** (plan gratis, `apps/escan-ia`) guarda la clave de la IA, lee las fotos y responde el chat. No guarda ningún dato.
- **Corregir en el celular:** como ya no hay página web, se corrigen las celdas en la app.
- La versión con Supabase (cuentas, web, Reparto) sigue en el código, sin tocar.

Cambio del 1 de enero de 2027: «Hagámoslo con Cloudflare». La IA es la **gratis de Cloudflare** (Workers AI, modelo Llama 4 Scout, que lee imágenes). Si algún día se agrega la clave de Claude, el servidor la usa sola, sin cambiar la APK.

**Estado:** construido y probado aquí en modo simulado. La IA de Cloudflare se probó con respuestas de ejemplo; con fotos reales se prueba en la APK (necesita la cuenta de Cloudflare).

## Cómo funciona
| Paso | Qué hace la persona |
|---|---|
| Abrir | La app abre directo en «Leer documentos», sin cuenta, sin correo y sin Términos. |
| Plantillas | Cada plantilla es un tipo de documento con las columnas del Excel, una por línea, y una ayuda opcional para la IA (por ejemplo «una fila por producto»). Trae tres de ejemplo: **Factura**, **Guía de despacho** y **Lista de pedidos**. Se pueden cambiar o borrar (hasta 30, con 40 columnas cada una). |
| Leer | Elige la plantilla, o «Que la IA elija» entre las suyas. Saca de 1 a 10 fotos y toca **Leer documento**. Si falla (sin señal), el documento queda guardado con sus fotos y se reintenta con **Intentar de nuevo**. |
| Revisar | Ve lo leído fila por fila y las dudas de la IA en «Revisa esto». Con **Corregir datos** cambia celdas, agrega o quita filas y guarda. |
| Excel | **Compartir Excel** (WhatsApp, correo, Drive…). Las columnas son las de la plantilla. |
| Preguntar | **Preguntar a la IA**: un chat sobre los datos de sus documentos («¿cuánto suman mis facturas de diciembre?», «¿qué proveedor se repite más?»). Responde solo con esos datos y, si algo no está, lo dice. La conversación queda en el teléfono y se puede borrar. |

## Armar la APK
Todo se hace con un botón de GitHub, que publica el servidor de IA en Cloudflare, anota su dirección en Expo y encarga la APK. Antes, una sola vez:

1. **Expo** ([expo.dev](https://expo.dev)): crea el proyecto `reparto` y un token en Account settings → Access tokens.
2. **Cloudflare** ([dash.cloudflare.com](https://dash.cloudflare.com), plan gratis): copia el **Account ID** (aparece en Workers & Pages, a la derecha) y crea un token en My Profile → API Tokens → Create Token → plantilla **«Edit Cloudflare Workers»**. Si nunca has usado Workers, entra una vez a Workers & Pages para que te asigne tu subdominio `workers.dev`.
3. **GitHub** → Settings → Secrets and variables → Actions:
   - **Secrets:** `EXPO_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y, opcional, `ESCAN_CLAVE_APP` (cualquier texto largo inventado: solo las APK que la llevan pueden usar el servidor).
   - **Variables:** `EAS_PROJECT_ID` (Project ID de Expo) y `EXPO_OWNER` (tu usuario de Expo).

Después, para cada APK: GitHub → Actions → **«Escan · APK de Android»** → Run workflow (o cambia y sube `apps/movil/armar-apk.txt`). En 15 a 20 minutos aparece en expo.dev → proyecto → Builds, con enlace y código QR. El teléfono pedirá permitir apps de origen desconocido.

Si en GitHub → Variables existen `APP_NOMBRE` o `APP_ID` con valores de Reparto, bórralas.

## Costo
- **Todo gratis** con el plan gratis de Cloudflare: el servidor (100 mil llamadas al día) y la IA (cupo diario de 10 mil «neuronas»). Calculo que alcanza para unas decenas de documentos o preguntas al día; la cifra exacta se ve en dash.cloudflare.com → AI → Workers AI. Cuando se acaba, la app dice «Se acabó el cupo gratis de IA de hoy», y el cupo se renueva a las 21:00 de Chile (00:00 UTC). No hay cobro sorpresa: en el plan gratis, Cloudflare corta en vez de cobrar.
- **Calidad:** Llama 4 Scout lee bien documentos impresos y claros. Con letra a mano, fotos borrosas o facturas largas comete más errores que Claude: revisa «Revisa esto» y corrige antes de compartir el Excel. En el chat, el servidor manda a lo más unos 50 mil tokens de datos (los documentos más recientes).
- **Opcional, Claude (se paga, lee mejor):** agrega el secreto `ANTHROPIC_API_KEY` en GitHub (clave de [platform.claude.com](https://platform.claude.com), con un tope de gasto en Billing → Limits) y vuelve a correr la tarea. Cuesta unos USD 0,01 a 0,02 por foto y menos de USD 0,01 a 0,20 por pregunta.
- **Frenos:** 6 lecturas y 10 preguntas por minuto por teléfono, y 60 por minuto entre todos.
- Los modelos se cambian con las variables del Worker `MODELO_CLOUDFLARE`, `MODELO_LECTURAS` y `MODELO_CHAT`.

## Lista de aceptación (tu prueba)
1. [ ] Instala la APK: se llama Escan, abre directo en «Leer documentos» (sin correo ni Términos) y no pide ubicación. No aparece «Falta configurar el servidor».
2. [ ] En **Mis plantillas** están Factura, Guía de despacho y Lista de pedidos. Crea una tuya, por ejemplo «Boleta» con N° boleta, Fecha, Comercio y Total.
3. [ ] Lee **una factura real** con la plantilla Factura: una fila por producto, con el número y la fecha repetidos en cada fila. No dice «modo simulado».
4. [ ] Lee **una lista escrita a mano** con «Que la IA elija»: elige Lista de pedidos, y lo dudoso sale en «Revisa esto».
5. [ ] **Corregir datos:** cambia una celda, guarda, cierra la app y ábrela: el cambio sigue ahí.
6. [ ] **Compartir Excel** por WhatsApp: abre en Excel o en Google Sheets con las columnas de la plantilla.
7. [ ] En **Preguntar a la IA**, pregunta «¿cuánto suman los totales de mis facturas?»: la suma calza con el Excel. Pregunta algo que no está («¿cuánto gasté en bencina?») y responde que no aparece en tus datos.
8. [ ] Activa el modo avión y lee un documento: dice «Sin conexión». Quita el modo avión y toca **Intentar de nuevo**: lo lee.

## Pendiente
- **Ícono:** la APK usa el ícono de Reparto. Si tienes uno de Escan, se reemplaza en `apps/movil/assets/`.
- **Respaldo:** los datos viven solo en el teléfono. Si se quiere respaldo o usar varios teléfonos, hay que volver a una base de datos (Supabase u otra).
- **Google Play:** si algún día se publica ahí, la tienda exige una política de privacidad (las fotos se envían a Anthropic para leerlas).
- **PDF y varias hojas:** hoy solo fotos y un Excel de una hoja.

## Detalles técnicos
- **Servidor de IA:** `apps/escan-ia` (Cloudflare Workers). `POST /leer` y `POST /preguntar`; no guarda nada. `GET /` dice qué IA usa (`cloudflare`, `claude` o `simulado`). El pedido se arma igual para las dos IA; `src/cloudflare.ts` lo traduce al formato de Workers AI (fotos como `image_url` y respuesta con esquema JSON) y devuelve la respuesta con la forma de Claude. Reutiliza la lógica de `supabase/functions/_compartido/leer-plantilla.ts` y `preguntar.ts`: columnas en el esquema con claves cortas (c1, c2…), salida JSON estricta, y el texto de los documentos se trata como dato, nunca como instrucción. Sin `ANTHROPIC_API_KEY` responde en modo simulado. Revisa todo lo que manda el teléfono (`src/revisar.ts`).
- **App:** `apps/movil/src/lector.ts` guarda todo en AsyncStorage y las fotos en la carpeta de la app; `apps/movil/app/lector/` son las pantallas. El Excel se arma en el teléfono (`write-excel-file`) y se comparte con `expo-sharing`.
- **Versión con Supabase:** tablas y funciones (`20261228000000_lector.sql`, `20261229000000_chat.sql`, `functions/preguntar`) y la web `apps/web/src/app/lector/` siguen en el código y en sus pruebas.
- **Pruebas de punta a punta:** la app se prueba sin cuenta contra el servidor de IA en local (`wrangler dev --env prueba`, sin IA: modo simulado).
