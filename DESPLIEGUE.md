# Despliegue de Studio Player Netza Community

La app y la API se sirven desde el **mismo contenedor**. No hay que editar `enlaces.js` después de desplegar: cuando la página se abre por HTTP/HTTPS, la app usa automáticamente el mismo origen. `descargar.html` abre `index.html` en ese mismo dominio, así que **Abrir reproductor online** funciona aunque `appUrl` siga siendo un marcador. El ZIP de la app también viaja en el contenedor, así que **Descargar app** baja `StudioPlayerNetza.zip` desde el mismo servidor, sin OneDrive.

## Qué incluye

- Reproductor con lista local, URLs y videos de la comunidad.
- Recuadro de **Me gusta** con contador para el video en reproducción y botones de like en el feed.
- Descarga del ZIP (`/StudioPlayerNetza.zip`) servida desde el mismo dominio.
- Cuentas: registro e inicio de sesión. **El primer usuario registrado es administrador**.
- Subida de videos cortos: máximo **30 segundos** y **20 MB**.
- Feed público: cualquiera puede ver los videos, pero solo los usuarios pueden publicar.
- Acceso sin cuenta: el botón **Continuar como invitado** abre el reproductor, el feed y permite dar Me gusta; la subida sigue pidiendo cuenta.
- El autor y los administradores pueden eliminar videos.
- Contraseñas guardadas con PBKDF2 + sal; sesiones con token Bearer.
- Límite de 10 subidas y 10 intentos fallidos de acceso por IP.
- Interfaz en seis idiomas; el visitante puede cambiarla con el selector 🌐 y su elección se guarda en su navegador.
- PWA instalable en Android desde Chrome, con iconos y pantalla completa.
- Caché sin conexión de la interfaz; la API se consulta siempre en red.
- `.well-known/assetlinks.json` preparado para Play Store; solo falta poner la huella SHA-256 real.

## Probar en esta PC

1. Ejecuta `ServidorStudioPlayer.exe`.
2. Abre `http://localhost:8000`.
3. Crea tu cuenta en **Comunidad mundial → Crear cuenta**.
4. Elige un video de menos de 30 s y publícalo.

Para escuchar en todas las tarjetas de red de Windows:

```cmd
ServidorStudioPlayer.exe --public --port=8000
```

Si Windows bloquea el prefijo, abre CMD como administrador:

```cmd
netsh http add urlacl url=http://+:8000/ user=%USERDOMAIN%\%USERNAME%
```

## Desplegar en Render

La carpeta `deploy/` contiene `Dockerfile` y `render.yaml`.

1. Crea un repositorio en GitHub. Si usas `StudioPlayerNetza-deploy.zip`, descomprímelo y sube **su contenido** a la raíz del repositorio; si usas la carpeta, sube el contenido de `deploy/`. `render.yaml` debe quedar en la raíz.
2. En Render: **New → Blueprint** y selecciona ese repositorio.
3. Render detectará `render.yaml` y creará:
   - Servicio Docker en el puerto 8080.
   - Volumen persistente montado en `/storage`.
   - Health check en `/api/health`.
4. Pulsa **Create Resources**.
5. Abre la URL que te da Render, por ejemplo `https://studio-player-netza.onrender.com`.

> El plan gratuito de Render no incluye discos persistentes. Para conservar cuentas y videos, configura **Cloudflare R2** (ver abajo). Sin R2, los datos se pierden al reiniciar.

## Almacenamiento de videos en Cloudflare R2

Render free no tiene disco persistente. El servidor puede guardar los videos y los JSON de datos en **Cloudflare R2**, que tiene 10 GB gratis y no cobra egreso.

1. Entra en [Cloudflare R2](https://dash.cloudflare.com/) y crea un bucket, por ejemplo `studio-player-netza`.
2. Crea un **API token** de R2 con permiso **Object Read & Write** para ese bucket.
3. Anota el **Account ID**, el **Access Key ID**, el **Secret Access Key** y el **nombre del bucket**.
4. En Render, entra en **Environment → Add Environment Variable** y añade:
   - `R2_ACCOUNT_ID`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET`
   - Opcional: `R2_PREFIX` (por defecto `studioplayer`).
   - Opcional: `R2_REGION` (por defecto `auto`; no lo cambies para R2).
   - Opcional: `R2_ENDPOINT` (por defecto `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`).
5. Guarda y redespliega. En los logs debe aparecer `Almacenamiento de videos: Cloudflare R2 (...)`.
6. Comprueba que `https://TU-SERVICIO.onrender.com/api/health` devuelve `"storage":"r2"`.

Con R2 activo, el servidor guarda:

- Videos: `<R2_PREFIX>/videos/<id>.<ext>`.
- Cuentas: `<R2_PREFIX>/data/users.json`.
- Metadatos de videos: `<R2_PREFIX>/data/videos.json`.
- Sesiones: `<R2_PREFIX>/data/sessions.json`.

Si no configuras R2, el servidor sigue usando el disco local (`STUDIOPLAYER_UPLOADS_DIR` y `STUDIOPLAYER_DATA_DIR`). En Render free ese disco es temporal.

### Play Store

Cuando Play Console te dé la huella SHA-256 del certificado de firma, ejecuta en la raíz:

```powershell
powershell -ExecutionPolicy Bypass -File .\set-assetlinks.ps1 "AA:BB:CC:..."
```

Vuelve a desplegar y comprueba que `https://TU-SERVICIO.onrender.com/.well-known/assetlinks.json` devuelve el JSON con la huella real. El nombre de paquete por defecto es `com.gmail.angelnetzahualsastre.studioplayer`.

## Desplegar en Railway

1. Crea un proyecto nuevo desde el repositorio que contiene `deploy/` en la raíz.
2. Railway detectará el `Dockerfile`. Si no, configura **Build → Dockerfile**.
3. En **Settings → Volumes**, añade un volumen montado en `/storage`.
4. Railway asigna automáticamente la variable `PORT`; el servidor la respeta.
5. Abre el dominio que te asigne Railway.

## Si separas la app y la API

Si publicas `index.html` en Netlify y el servidor en otro sitio, edita `enlaces.js`:

```js
apiUrl: 'https://tu-api.onrender.com'
```

Con el contenedor completo no hace falta: `apiUrl` se ignora en páginas HTTP(S) y se usa el mismo origen.

## Cambiar los límites

Edita las constantes al inicio de `server/StudioPlayerServer.cs`:

```csharp
private const int MaxBytes = 20 * 1024 * 1024;
private const int MaxSeconds = 30;
```

Luego recompila:

```cmd
csc /target:exe /out:ServidorStudioPlayer.exe /r:System.dll /r:System.Core.dll /r:System.Web.Extensions.dll server\StudioPlayerServer.cs
```

Y vuelve a copiar el EXE en `deploy/` antes de desplegar.

## Datos persistentes

Con **Cloudflare R2** configurado, los datos viven en el bucket:

- `<R2_PREFIX>/data/users.json`: cuentas.
- `<R2_PREFIX>/data/videos.json`: metadatos de videos.
- `<R2_PREFIX>/data/sessions.json`: sesiones activas.
- `<R2_PREFIX>/videos/`: archivos de video.

Sin R2, se guardan en el disco local:

- `/storage/data/users.json`: cuentas.
- `/storage/data/videos.json`: metadatos de videos.
- `/storage/data/sessions.json`: sesiones activas.
- `/storage/uploads/`: archivos de video.

Haz copias de seguridad del bucket o de `/storage`.

## Seguridad y responsabilidad

- La plataforma proporciona HTTPS. No expongas el servidor directamente sin TLS.
- No hay verificación de correo ni recuperación de contraseña; guarda bien tus credenciales.
- El feed es público. Añade moderación manual eliminando videos desde la propia app si es administrador.
