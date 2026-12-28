# Modo lector: leer documentos y crear Excel

Pedido del cliente (28 de diciembre de 2026): «necesito que esta app solo sea lector de documentos y creación de Excel».

Decisiones:
- **Reparto:** se oculta, no se borra. Entregas, rutas, conductores y agentes siguen en el código y en la base, y se vuelven a encender con `MODO=reparto`.
- **Columnas:** las define cada persona con plantillas propias.
- **Dónde se usa:** app (Android y iPhone) y página web.
- **Cuentas:** cada persona tiene la suya y entra con un código al correo.

**Estado:** construido y probado aquí en modo simulado. Para que lea fotos de verdad falta la clave de IA en Supabase (ver «Configurar»).

## Cómo funciona
| Paso | Qué hace la persona |
|---|---|
| Entrar | Escribe su correo, recibe un código de 6 dígitos y completa nombre y teléfono. |
| Plantillas | Cada plantilla es un tipo de documento con las columnas del Excel, una por línea, y una ayuda opcional para la IA (por ejemplo «una fila por producto»). Al entrar por primera vez trae tres de ejemplo: **Factura**, **Guía de despacho** y **Lista de pedidos**. Se pueden cambiar o borrar (hasta 30 por persona y 40 columnas cada una). |
| Leer | Elige la plantilla, o «Que la IA elija» entre las suyas. Saca de 1 a 10 fotos, por ejemplo varias páginas o varias boletas, y toca **Leer documento**. |
| Revisar | Ve lo leído fila por fila y las dudas de la IA en «Revisa esto». En la web puede **corregir celdas, agregar o quitar filas** y guardar. |
| Excel | En la web, **Descargar Excel**. En el celular, **Compartir Excel** (WhatsApp, correo, Drive…). Las columnas son las de la plantilla. |

**Privacidad:** cada persona ve solo sus documentos y sus plantillas.

## Configurar (una vez)
1. **Supabase → Edge Functions → Secrets:** `ANTHROPIC_API_KEY`. Sin ella, la lectura queda en **modo simulado**: llena la plantilla con «Ejemplo 1, Ejemplo 2…» y lo avisa en pantalla.
2. GitHub → Actions → **«Reparto · migraciones (desarrollo)»** → Run workflow. Aplica las tablas nuevas y publica la función.
3. Página web en Cloudflare: no hay que hacer nada, porque el modo lector es el que viene por omisión. Para volver a Reparto completo, agrega en GitHub → Settings → Variables la variable `MODO` con el valor `reparto`.
4. App: el modo lector también viene por omisión. Para compilar Reparto completo, usa `EXPO_PUBLIC_MODO=reparto`.

## Costo
- Claude Sonnet 5.5, unos **USD 0,01 a 0,02 por foto** (≈ $10–20 CLP). Un documento de 3 páginas cuesta unos USD 0,05.
- Con «Que la IA elija» cuesta casi lo mismo: va en la misma llamada.
- **Tope de seguridad:** 300 documentos por persona cada 24 horas (`tope_lecturas_diario`).
- Cada lectura queda registrada con su costo (`acciones_asistente`), lo que sirve para cobrar por uso más adelante.

## Lista de aceptación (tu prueba)
1. [ ] Entra en la web con tu correo: llega el código, completas tus datos y ves «Leer documentos». No aparece nada de entregas ni rutas.
2. [ ] En **Plantillas** están Factura, Guía de despacho y Lista de pedidos. Crea una tuya, por ejemplo «Boleta» con N° boleta, Fecha, Comercio y Total.
3. [ ] Con la clave configurada, lee **una factura real** con la plantilla Factura: una fila por producto, con el número y la fecha repetidos en cada fila.
4. [ ] Lee **una lista escrita a mano** con «Que la IA elija»: elige Lista de pedidos, y lo dudoso sale en «Revisa esto».
5. [ ] Corrige una celda, toca **Guardar cambios**, recarga la página: el cambio sigue ahí. **Descargar Excel** abre en Excel o en Google Sheets.
6. [ ] En el **celular** (Android o iPhone): entra, lee un documento con 2 fotos, toca **Compartir Excel** y mándalo por WhatsApp.
7. [ ] Entra con **otra cuenta**: no ve tus documentos ni tus plantillas.

## Pendiente
- **Nombre de la app:** sigue diciendo «Reparto». Cuando lo tengas, se cambia en `NEXT_PUBLIC_APP_NOMBRE` y en la configuración de la app (ícono, nombre en la tienda).
- **Términos y privacidad:** hoy hablan de reparto. Hay que adaptarlos al lector y agregar que las fotos se envían a un proveedor de IA (Anthropic) para leerlas.
- **Corregir celdas en el celular:** hoy solo en la web. En el celular se ve lo leído y se comparte el Excel.
- **PDF y varias hojas:** hoy solo fotos (JPG, PNG) y un Excel de una hoja. Leer PDF o juntar varios documentos en un solo Excel son cambios medianos.
- **Cobro:** el costo por persona ya queda registrado; falta definir el precio y el medio de pago.

## Detalles técnicos
- **Base de datos:** `supabase/migrations/20261228000000_lector.sql` crea `plantillas`, `mi_espacio()`, `crear_lectura` con plantilla y `guardar_filas_lectura`. Pruebas en `supabase/tests/database/lector.test.sql`.
- **Espacio personal:** cada persona tiene una «empresa» propia marcada `{"personal": true}`. Así se reutilizan las reglas de acceso, las fotos privadas y el tope de gasto.
- **IA:** `supabase/functions/_compartido/leer-plantilla.ts`. Las columnas van en el esquema con claves cortas (c1, c2…) y su nombre real en la descripción, y la salida es JSON con esquema estricto. El texto del documento se trata como dato, nunca como instrucción.
- **Web:** `apps/web/src/app/lector/`. La variable de servidor `MODO` se lee en cada visita, sin volver a compilar.
- **App:** `apps/movil/app/lector/`. El Excel se arma en el teléfono (`write-excel-file`) y se comparte con `expo-sharing`.
- **Pruebas de punta a punta:** el modo lector y Reparto completo se prueban los dos, cada uno en su servidor.
