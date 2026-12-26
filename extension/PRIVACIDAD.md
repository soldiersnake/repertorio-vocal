# Política de privacidad — Repertorio Vocal: Estudio

Última actualización: 20 de diciembre de 2026

Repertorio Vocal: Estudio es una extensión para Chrome y Brave que ayuda a ensayar canto con karaokes de YouTube. Su autor es Mariano Macías Gandulfo (soldiersnake@users.noreply.github.com).

## Qué datos usa

- **Audio del micrófono.** La extensión abre la entrada de audio que eliges para mostrarte su nivel en un vúmetro, grabar una prueba de 5 segundos y grabar tus tomas.
- **Audio de la pestaña de YouTube (el karaoke).** Solo mientras el panel «Estudio» está abierto y solo en la pestaña donde pulsaste el icono de la extensión (o su atajo). Se usa para reproducir el karaoke por la salida de audio que elijas y para grabarlo junto a tu voz, en una pista aparte. No se captura la imagen ni el contenido de la página.
- **Lista de dispositivos de audio.** Nombre e identificador de tus micrófonos, auriculares, altavoces e interfaces, para que puedas elegir entrada y salida.
- **Preferencias.** La entrada y la salida de audio elegidas (se guardan en tu navegador) y la confirmación de que usas auriculares (se borra al cerrar el navegador).
- **Dirección de la página de YouTube.** Solo para saber si estás en la página de un video y mostrar el botón «Estudio».

## Qué no hace

- **Tus tomas se guardan en tu navegador** (voz y karaoke por separado, con su nombre, fecha y duración), dentro del almacenamiento de la extensión en tu disco. Se borran solas a los 30 días salvo las que marques con ★, cuando las borras tú y al desinstalar la extensión.
- **El audio nunca sale de tu ordenador.** Ni tu voz ni el karaoke se envían a ningún servidor, del autor o de terceros. Solo salen del Estudio los archivos que tú descargas, que se guardan en tu carpeta de descargas. La prueba de micrófono vive en memoria y se descarta al cerrar el panel.
- No recoge datos personales, historial de navegación, cookies ni datos de tu cuenta de YouTube o de Google.
- No usa analítica, publicidad ni rastreadores.
- No vende ni comparte datos con nadie.

## Dónde se guardan

Las preferencias se guardan con el almacenamiento local del propio navegador (`chrome.storage`). Puedes borrarlas desinstalando la extensión.

## Permisos

| Permiso | Para qué |
|---|---|
| `offscreen` | Abrir el micrófono en un documento interno de la extensión, fuera de la página de YouTube. |
| `storage` | Recordar la entrada y la salida de audio elegidas y la confirmación de auriculares. |
| `unlimitedStorage` | Que Chrome no borre tus tomas guardadas si el disco se llena. No da acceso a nada más. |
| `tabCapture` | Capturar el audio de la pestaña de YouTube donde el usuario abrió el Estudio, para reproducir el karaoke por la salida elegida y grabarlo en una pista aparte. Chrome solo lo permite tras pulsar el icono de la extensión o su atajo. |
| Acceso a `www.youtube.com` | Mostrar el botón y el panel «Estudio» en las páginas de video. |
| Micrófono (lo pide el navegador la primera vez) | Medir y grabar tu voz en tu ordenador. |

## Cambios

Si esta política cambia (por ejemplo, cuando la extensión permita iniciar sesión en Repertorio Vocal), se actualizará este documento y su fecha.

## Contacto

Dudas o solicitudes: abre un issue en https://github.com/soldiersnake/repertorio-vocal/issues
