# Escan · lo que te toca a ti (para armar la APK)

Cuando escribas «me toca a mí», Claude te manda esta lista. Son unos 15 minutos y no necesitas tarjeta.
**Nunca pegues claves ni tokens en el chat**: van solo en GitHub.

## 1. Expo (donde se compila la APK)
1. Entra a https://expo.dev/signup (o https://expo.dev/login si ya tienes cuenta).
2. Arriba a la derecha toca **Create a project**. Nómbralo exactamente `reparto` (la app igual se llama Escan).
3. Al abrir el proyecto, copia el **Project ID** (código largo con guiones) y anota tu **usuario de Expo** (arriba a la izquierda).
4. Entra a https://expo.dev/settings/access-tokens → **Create token** → nombre `github` → cópialo (se ve una sola vez).

## 2. Cloudflare (servidor e IA gratis)
1. Entra a https://dash.cloudflare.com/sign-up (o https://dash.cloudflare.com si ya tienes cuenta).
2. En el menú de la izquierda entra a **Workers & Pages** (o **Compute → Workers**). Si es la primera vez, acepta el subdominio `workers.dev` que te propone.
3. Copia el **Account ID**: aparece a la derecha en esa misma página (o en la dirección del navegador, el código largo después de `dash.cloudflare.com/`).
4. Entra a https://dash.cloudflare.com/profile/api-tokens → **Create Token** → plantilla **«Edit Cloudflare Workers»** → **Use template**.
5. En *Account Resources* elige tu cuenta y en *Zone Resources* deja **All zones** → **Continue to summary** → **Create Token** → cópialo.

## 3. GitHub: secretos
Entra a https://github.com/tomasquinteros059-svg/SEEK-AND-GOO2-/settings/secrets/actions y, para cada uno, toca **New repository secret**, escribe el nombre exacto, pega el valor y toca **Add secret**:

| Name | Valor |
|---|---|
| `EXPO_TOKEN` | el token de Expo (paso 1.4) |
| `CLOUDFLARE_API_TOKEN` | el token de Cloudflare (paso 2.5) |
| `CLOUDFLARE_ACCOUNT_ID` | el Account ID de Cloudflare (paso 2.3) |

## 4. GitHub: variables
Entra a https://github.com/tomasquinteros059-svg/SEEK-AND-GOO2-/settings/variables/actions y, para cada una, toca **New repository variable**:

| Name | Valor |
|---|---|
| `EAS_PROJECT_ID` | el Project ID de Expo (paso 1.3) |
| `EXPO_OWNER` | tu usuario de Expo (paso 1.3) |

Si en esa lista ya existen `APP_NOMBRE` o `APP_ID`, bórralas (son de Reparto).

## 5. La app en la web (sale sola)
Apenas estén los secretos de Cloudflare (paso 3), GitHub publica la versión web de Escan cada vez que cambia la app.
El enlace queda en https://github.com/tomasquinteros059-svg/SEEK-AND-GOO2-/actions/workflows/escan-web.yml →
la ejecución más reciente → **Summary** («Escan en la web»). Tiene la forma `https://escan-ia.TU-SUBDOMINIO.workers.dev`.
Si la lista está vacía, toca **Run workflow** (aparece cuando el cambio llega a la rama principal) o pide a Claude que la lance.

Para trabajar en equipo: en Escan toca **Trabajar en equipo** → **Crear un equipo** → **Invitar**, y manda el enlace por
WhatsApp. Quien lo abre (en el navegador o en la APK, pegándolo en «Unirme») entra a la misma base.

## 6. Avisar
Escribe «listo» en el chat. Claude lanza la APK y revisa que todo salga bien. Unos 20 minutos después aparece en
`https://expo.dev/accounts/TU_USUARIO/projects/reparto/builds` (cambia TU_USUARIO por tu usuario de Expo),
con un enlace y un código QR. Ábrelo en el celular, descarga la APK e instálala (el teléfono pedirá permitir apps de origen desconocido).
