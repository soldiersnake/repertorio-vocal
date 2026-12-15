# Política de privacidad — Repertorio Vocal: Estudio

Última actualización: 15 de diciembre de 2026

Repertorio Vocal: Estudio es una extensión para Chrome y Brave que ayuda a ensayar canto con karaokes de YouTube. Su autor es Mariano Macías Gandulfo (soldiersnake@users.noreply.github.com).

## Qué datos usa

- **Audio del micrófono.** La extensión abre la entrada de audio que eliges para mostrarte su nivel en un vúmetro y, cuando lo pides, grabar una prueba de 5 segundos que puedes escuchar.
- **Lista de entradas de audio.** Nombre e identificador de tus micrófonos e interfaces, para que puedas elegir uno.
- **Preferencias.** La entrada de audio elegida (se guarda en tu navegador) y la confirmación de que usas auriculares (se borra al cerrar el navegador).
- **Dirección de la página de YouTube.** Solo para saber si estás en la página de un video y mostrar el botón «Estudio».

## Qué no hace

- **El audio nunca sale de tu ordenador.** No se envía a ningún servidor, ni del autor ni de terceros. La prueba de micrófono vive en memoria y se descarta al cerrar el panel.
- No recoge datos personales, historial de navegación, cookies ni datos de tu cuenta de YouTube o de Google.
- No usa analítica, publicidad ni rastreadores.
- No vende ni comparte datos con nadie.

## Dónde se guardan

Las preferencias se guardan con el almacenamiento local del propio navegador (`chrome.storage`). Puedes borrarlas desinstalando la extensión.

## Permisos

| Permiso | Para qué |
|---|---|
| `offscreen` | Abrir el micrófono en un documento interno de la extensión, fuera de la página de YouTube. |
| `storage` | Recordar la entrada de audio elegida y la confirmación de auriculares. |
| Acceso a `www.youtube.com` | Mostrar el botón y el panel «Estudio» en las páginas de video. |
| Micrófono (lo pide el navegador la primera vez) | Medir y grabar tu voz en tu ordenador. |

## Cambios

Si esta política cambia (por ejemplo, cuando la extensión permita iniciar sesión en Repertorio Vocal), se actualizará este documento y su fecha.

## Contacto

Dudas o solicitudes: abre un issue en https://github.com/soldiersnake/repertorio-vocal/issues
