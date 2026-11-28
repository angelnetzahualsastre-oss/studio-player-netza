# Cómo compartir Studio Player Netza

La forma recomendada es publicar `StudioPlayerNetza-deploy.zip` en Render. La app, la API y el ZIP de descarga quedan en el **mismo dominio**, así que no necesitas OneDrive ni Netlify.

## 1. Preparar el repositorio

1. Descomprime `StudioPlayerNetza-deploy.zip` en una carpeta vacía.
2. Crea un repositorio nuevo en GitHub.
3. Sube todo el contenido a la raíz del repositorio.

`render.yaml`, `Dockerfile` y `StudioPlayerNetza.zip` deben quedar en la raíz.

## 2. Publicar en Render

1. Entra a `https://render.com` e inicia sesión.
2. Pulsa **New → Blueprint**.
3. Conecta GitHub y selecciona el repositorio.
4. Pulsa **Create Resources**. Usa el plan `starter`: el plan gratuito no admite el disco persistente.
5. Espera a que el health check `/api/health` aparezca en verde.

Atajo: cuando ya tengas el repo, abre:

```txt
https://render.com/deploy?repo=https://github.com/angelnetzahualsastre-oss/studio-player-netza
```

Render te dará una URL como:

```txt
https://studio-player-netza.onrender.com
```

## 3. Enlaces para compartir

- Reproductor: `https://studio-player-netza.onrender.com/`
- Página pública: `https://studio-player-netza.onrender.com/descargar.html`
- Descarga directa del ZIP: `https://studio-player-netza.onrender.com/StudioPlayerNetza.zip`

En `descargar.html`, **Abrir reproductor online** abre `index.html` en ese mismo sitio y **Descargar app** baja el ZIP incluido.

## Invitados e idiomas

En el reproductor, quien no quiera registrarse puede pulsar **Continuar como invitado** para usar el reproductor, ver el feed y dar Me gusta. Publicar videos sigue requiriendo cuenta. El contador de likes aparece en cada video y en un recuadro bajo el reproductor.

Ambas páginas incluyen un selector 🌐 con español, inglés, portugués, francés, alemán e italiano. El idioma elegido se guarda en cada navegador.

## Android

Comparte la URL pública del reproductor. En Android, abre esa URL con **Chrome**, pulsa **Menú ⋮ → Instalar app** y confirma. La app aparecerá con el icono de Studio Player Netza y se abrirá a pantalla completa.

La instalación requiere `https://`; en `localhost` solo se puede probar desde el propio equipo. Los videos locales y la interfaz funcionan sin conexión; el feed y los likes necesitan conexión con el servidor.

Si después publicas en Play Store, el archivo `.well-known/assetlinks.json` ya está incluido. Solo debes reemplazar la huella de ejemplo con la SHA-256 que muestra Play Console usando `set-assetlinks.ps1`.
