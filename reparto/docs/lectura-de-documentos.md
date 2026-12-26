# Leer documentos desde una foto y pasarlos a Excel

Pedido del cliente (26 de diciembre de 2026):
- **Documentos:** guía de despacho, lista de pedidos del día, guía firmada al entregar, factura u otro.
- **Para qué:** cargar entregas, y además descargar el Excel.
- **Quién saca la foto:** el administrador en el panel y el conductor en la app.

**Estado:** construido y probado aquí en modo simulado. Para que lea fotos de verdad falta la clave de IA en Supabase (ver «Configurar»).

## Cómo funciona
| Quién | Dónde | Qué pasa |
|---|---|---|
| Administrador | Panel → **Cargar** → «Desde fotos de documentos» | Sube de 1 a 10 fotos (varias guías o varias hojas de una lista) y una nota opcional. En segundos ve las entregas leídas, las dudas de la IA y las fotos |
| Conductor | App → **Fotografiar guías** (en cada empresa) | Toma las fotos, agrega una nota y toca «Enviar al administrador». Ve lo que envió y su estado |
| Administrador | Lo leído | **Descargar Excel**, con las columnas de la plantilla para corregir y volver a subir, o **Ver vista previa**, la misma de siempre, donde confirma y se crean las entregas. Las filas sin fecha toman la fecha que elija |
| Conductor | Al entregar, con la foto de la guía firmada | El Agente de Entregas también lee **el número de guía, los bultos, si está firmada o timbrada y lo escrito a mano**. Si algo no calza con la entrega, la marca «Guía no calza» para revisión |
| Administrador | Panel → **Entregas** → «Excel del día» | Excel con lo planificado, lo que pasó (hora, motivo, mensaje del conductor) y lo que se leyó en cada guía firmada |

**Nada se crea solo:** lo leído siempre pasa por la vista previa y el administrador confirma. La IA puede equivocarse, así que en pantalla se ven las fotos al lado de lo leído.

## Configurar (una vez)
1. **Supabase → Edge Functions → Secrets:** `ANTHROPIC_API_KEY`, la misma del Agente de Entregas (Fase 3). Sin ella, la lectura queda en **modo simulado**: muestra entregas de ejemplo («SIM-1001»…) y lo avisa en pantalla.
2. GitHub → Actions → **«Reparto · migraciones (desarrollo)»** → Run workflow. Aplica las tablas nuevas y publica la función `leer-documento`.
3. Opcional: `MODELO_LECTURAS` en los mismos Secrets para cambiar el modelo. Por defecto es `claude-sonnet-5-5`.

## Costo
- **Lectura de documentos:** Claude Sonnet 5.5, ~USD 0,01 a 0,02 por foto (≈ $10–20 CLP). Una lista de 30 pedidos en 2 fotos cuesta ~USD 0,04.
- **Guía firmada:** la lee el Agente de Entregas, que ya revisaba esa foto (Claude Haiku 5.5). El costo casi no cambia.
- **Tope de seguridad:** 300 documentos por empresa cada 24 horas, para que un error o un botón apretado mil veces no dispare el gasto. Se cambia en la base (`tope_lecturas_diario`).
- Cada lectura queda registrada con su costo en la auditoría de los agentes (`acciones_asistente`).
- Si se ofrece como extra, conviene cobrarlo **por uso**, igual que WhatsApp (`docs/06-precios.md`).

## Lista de aceptación (tu prueba)
1. [ ] Con la clave configurada, en el panel → Cargar → «Desde fotos», sube la foto de **una guía de despacho real**: aparece 1 entrega con el cliente, la dirección, el número de guía y los bultos correctos.
2. [ ] Sube **una lista de pedidos escrita a mano** (2 o 3 líneas): aparece una entrega por línea, y lo que no se lee bien sale en «Revisa esto».
3. [ ] **Descargar Excel:** el archivo abre en Excel o en Google Sheets con las columnas de la plantilla.
4. [ ] **Ver vista previa → Crear:** las entregas aparecen en Entregas.
5. [ ] En la **app** (Android o iPhone): «Fotografiar guías» → dos fotos → Enviar. En el panel → Cargar aparece en «Documentos leídos» con «(app)».
6. [ ] Entrega una guía **con un número de bultos distinto escrito a mano** (por ejemplo «recibe 10 de 12»): en el detalle se lee «En la guía de la foto: … 10 bultos · no calza con la entrega» y en la lista sale «Guía no calza».
7. [ ] Entregas → **Excel del día**: trae la hora de cierre, el mensaje del conductor y lo leído en la guía.

## Pendiente
- **Política de privacidad:** agregar que las fotos de documentos se envían a un proveedor de IA (Anthropic) para leerlas. Ya estaba pendiente por las fotos de entrega; ahora también aplica aquí.
- **Sin señal en la app:** el envío necesita conexión. Si se corta, las fotos quedan en pantalla y «Enviar» reintenta sin duplicar, pero no entran a la cola automática de envíos (la de los eventos de entrega).
- **PDF:** hoy solo fotos (JPG, PNG). Leer PDF es un cambio chico si hace falta.

## Detalles técnicos
- Base de datos: `supabase/migrations/20261226000000_lecturas.sql`, `…010000_lecturas_reemplazar.sql` y `…020000_guia_leida.sql`. Pruebas en `supabase/tests/database/lecturas.test.sql`.
- Función: `supabase/functions/leer-documento` (lógica sin red en `_compartido/leer-documento.ts`). Un reloj (`reparto_lecturas`, cada 3 minutos) lee lo que quedó pendiente.
- Fotos: bucket privado `lecturas`, ruta `{empresa}/{lectura}/{n}.jpg`, de 2000 px como máximo, en JPEG y sin datos de ubicación.
- Excel: se arma en el navegador (`write-excel-file`), así el panel sigue cabiendo en el plan gratis de Cloudflare (~2,8 MB de 3 MB).
