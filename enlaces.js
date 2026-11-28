/*
 * Studio Player Netza · enlaces públicos y API.
 * La descarga usa el ZIP incluido en deploy/. appUrl puede quedar pendiente:
 * la app se abre en el mismo sitio. Cambia apiUrl solo si sirves la API aparte.
 */
window.PUBLIC_LINKS = {
  appUrl: 'https://TU-URL.netlify.app/',
  downloadUrl: 'StudioPlayerNetza.zip',
  downloadLabel: 'Descargar app',

  // Servidor de la comunidad. Con la app servida desde el mismo contenedor
  // se usa automáticamente el mismo origen. Para abrirla desde archivo local,
  // dejar http://localhost:8000 con el servidor en marcha.
  apiUrl: 'http://localhost:8000'
};
