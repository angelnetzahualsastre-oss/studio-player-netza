# Studio Player Netza

Reproductor de video web con comunidad de videos cortos, cuentas de usuario, acceso como invitado y una página pública para descargar o usar la app online.

## Archivos

| Archivo | Función |
| --- | --- |
| `index.html` | Reproductor principal. |
| `styles.css` | Diseño visual. |
| `app.js` | Lógica del reproductor, lista, atajos y comunidad. |
| `i18n.js` | Idiomas, selector y textos traducidos. |
| `enlaces.js` | URL pública de la app y URL de descarga del ZIP. |
| `descargar.html` | Página pública con botones **Abrir** y **Descargar**. |
| `manifest.webmanifest` | Manifiesto PWA para instalar la app en Android. |
| `sw.js`, `pwa.js` | Service worker y registro para uso instalable y sin conexión. |
| `icons/` | Iconos PNG de 192 y 512 px para Android. |
| `.well-known/assetlinks.json` | Verificación de Android App Links para Play Store. |
| `set-assetlinks.ps1` | Actualiza el JSON con la huella SHA-256 real. |
| `ServidorStudioPlayer.exe` | Servidor Windows con API, cuentas y almacenamiento de videos. |
| `server/StudioPlayerServer.cs` | Código fuente del servidor. |
| `deploy/` | Contenedor Docker y configuración para Render/Railway. |
| `DESPLIEGUE.md` | Guía para publicar la app y la API en internet. |
| `COMO_COMPARTIR.md` | Pasos para obtener los enlaces desde OneDrive y Netlify. |

## Uso local

Abre `index.html` en el navegador o ejecuta:

```bash
python -m http.server 8000
```

Luego visita `http://localhost:8000`.

Para usar también la comunidad (registro, subidas y feed), ejecuta `ServidorStudioPlayer.exe` y abre `http://localhost:8000`. El primer usuario que se registre será administrador.

## Aplicación de Windows

Ejecuta `StudioPlayer.exe` (o el acceso directo `Studio Player Netza.lnk`). La app se abre en una ventana propia con Microsoft Edge en modo aplicación, sin barra de navegador.

Requisito: Microsoft Edge instalado. Si no está, el launcher abre el navegador predeterminado.

Código fuente del launcher: `windows/StudioPlayerLauncher.cs`.

## Aplicación para Android (PWA)

La web es una **PWA instalable**: abre la URL pública en Chrome en Android y usa **Menú ⋮ → Instalar app** (o **Añadir a pantalla de inicio**). Se abre a pantalla completa con su propio icono.

- Necesita `https://` (o `localhost` mientras pruebas). El archivo `file://` no permite instalar PWA.
- Los archivos de la interfaz se guardan en caché, así que el reproductor y los videos locales funcionan sin conexión.
- El feed y los likes siguen necesitando el servidor; las peticiones a `/api/` nunca se cachean.

### Para Play Store

El archivo `.well-known/assetlinks.json` ya está preparado con el nombre de paquete `com.gmail.angelnetzahualsastre.studioplayer`, pero la huella SHA-256 es un marcador de posición.

1. En Google Play Console, entra en **Configuración → Integridad de la app → Firma de la app** y copia la huella **SHA-256 del certificado de firma de la app**.
2. Ejecuta:

```powershell
powershell -ExecutionPolicy Bypass -File .\set-assetlinks.ps1 "AA:BB:CC:..."
```

3. Vuelve a desplegar. La URL final debe responder con el JSON real:

```txt
https://TU-SERVICIO.onrender.com/.well-known/assetlinks.json
```

Si cambias el nombre de paquete en PWABuilder/Play Console, pásalo también con `-PackageName`.

## Funciones

- Lista de reproducción con ejemplos remotos.
- Videos locales por botón, clic o arrastrar y soltar.
- Videos por URL HTTP(S).
- Comunidad mundial: registro, inicio de sesión, subida de videos cortos (30 s / 20 MB) y feed público.
- Acceso sin cuenta: **Continuar como invitado** permite usar el reproductor, ver el feed y dar Me gusta; publicar sigue requiriendo cuenta.
- Me gusta: botón con contador en cada video del feed y un recuadro bajo el reproductor para el video en reproducción. Se puede dar y quitar el like.
- Reordenar y eliminar videos.
- Controles: reproducir/pausar, ±10 s, progreso con vista previa, volumen, velocidad, repetición, pantalla completa e imagen en imagen.
- Atajos de teclado y preferencias guardadas en `localStorage`.
- Interfaz en **español, inglés, portugués, francés, alemán e italiano**. El idioma se detecta automáticamente, se puede cambiar con el selector 🌐 y se recuerda para la próxima visita.

### Atajos

| Tecla | Acción |
| --- | --- |
| `Espacio` / `K` | Reproducir o pausar |
| `←` / `J` | Retroceder 10 s |
| `→` / `L` | Avanzar 10 s |
| `↑` / `↓` | Volumen |
| `M` | Silenciar |
| `F` | Pantalla completa |
| `0`–`9` | Saltar al 0 %–90 % |

## Enlace público

`enlaces.js` usa rutas del mismo sitio:

```js
window.PUBLIC_LINKS = {
  appUrl: 'https://TU-URL.netlify.app/',
  downloadUrl: 'StudioPlayerNetza.zip',
  downloadLabel: 'Descargar app',
  apiUrl: 'http://localhost:8000'
};
```

- **Abrir reproductor online** abre `index.html` en el mismo dominio, aunque `appUrl` siga pendiente.
- **Descargar app** baja `StudioPlayerNetza.zip` desde el mismo servidor. No hace falta OneDrive.
- `apiUrl` solo se usa si sirves la API en otro dominio; con el contenedor de Render/Railway se ignora.

Para publicar:

1. Sube el contenido de `StudioPlayerNetza-deploy.zip` a la raíz de un repo de GitHub.
2. Crea el Blueprint en Render desde `render.yaml`.
3. Comparte `https://TU-SERVICIO.onrender.com/descargar.html`.

## Comunidad y servidor

El reproductor y el feed se pueden usar sin cuenta pulsando **Continuar como invitado**; para publicar hace falta cuenta. Los likes se cuentan por usuario o, en modo invitado, por navegador. El servidor guarda usuarios, sesiones, videos y likes en `data/` y `uploads/` o, si configuras **Cloudflare R2**, en el bucket remoto.

Para hacerlo visible en todo el mundo, despliega la carpeta `deploy/` en Render o Railway. En Render free no hay disco persistente: configura **Cloudflare R2** (10 GB gratis) para conservar cuentas y videos. La app y la API quedan en el mismo dominio, así que no hay que cambiar `apiUrl`. Los pasos están en `DESPLIEGUE.md`.

Instrucciones completas en `DESPLIEGUE.md`.

## Nota

Los videos de ejemplo requieren internet. Los videos locales funcionan sin conexión. La comunidad necesita el servidor en marcha, local o desplegado.
