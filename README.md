# Aula al Día

Carpeta escolar digital para organizar trabajos entre «Por hacer» y «Listo para entregar», consultar las fechas de la semana y recibir recordatorios.

## Desarrollo local

Con Node.js 22 o posterior, desde este directorio:

```sh
npm ci
npm start
```

Abrí `http://localhost:3000`. Podés fijar otro puerto con `PORT`.

## Recordatorios

Agregá un trabajo con fecha, hora y recordatorio. Tocá **Activar avisos** y aceptá el permiso. Los avisos usan Web Push y pueden llegar con la pestaña cerrada mientras el servidor esté en marcha. Al pasar un trabajo a «Listo para entregar» se cancela su aviso pendiente. Si el navegador concede el permiso pero falla la suscripción Web Push, la app activa los recordatorios mientras la pestaña esté abierta.

Fuera de localhost, serví la app detrás de HTTPS. En iPhone o iPad, agregala a la pantalla de inicio y activá los avisos desde la app instalada. El servidor necesita salida HTTPS al proveedor de notificaciones del navegador. Para un despliegue, configurá `AULA_PUSH_CONTACT` con una dirección de contacto en formato `mailto:`.

Los trabajos se guardan en el navegador. El servidor conserva los avisos programados y sus claves Web Push en `.aula-data/`. Si desplegás la app, asigná un volumen persistente y privado a ese directorio o configurá `AULA_DATA_DIR` para usar otra ruta. Ejecutá una sola instancia del servidor por volumen. No hay cuentas ni sincronización de trabajos entre dispositivos.

## GitHub Pages

La rama `gh-pages` publica el contenido de `public/` desde su raíz. En **Settings → Pages**, elegí **Deploy from a branch**, la rama `gh-pages` y la carpeta `/ (root)`.

En Pages, los trabajos se guardan en el navegador de ese dispositivo y los avisos funcionan mientras la app está abierta. Los datos cargados en localhost quedan en ese origen. Para recibir avisos con la pestaña cerrada hace falta el servidor Node.
