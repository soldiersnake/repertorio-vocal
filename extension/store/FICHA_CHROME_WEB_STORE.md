# Ficha para la Chrome Web Store — Repertorio Vocal: Estudio

> Publicada (oculta): https://chromewebstore.google.com/detail/plekobgmkcbdcpapkoacpjkbndhnmjcj · ID `plekobgmkcbdcpapkoacpjkbndhnmjcj`

Archivos de esta carpeta: `icon-128.png`, `captura-1280x800.png`, `promo-440x280.png`.
Paquete: `extension/.output/repertorio-vocal-estudio-<versión>-chrome.zip` (se genera con `npm run zip`; para actualizar, sube la versión en `package.json` y súbelo en la pestaña «Paquete»).

---

## 1. Paquete

Panel → **Nuevo elemento** → subir `repertorio-vocal-estudio-0.1.0-chrome.zip`.

## 2. Ficha de Play Store → «Ficha de la tienda»

**Descripción** (copiar tal cual):

```
Ensaya cantando sobre un karaoke de YouTube y escúchate.

Repertorio Vocal: Estudio añade un botón de micrófono a los controles del reproductor de YouTube. Al pulsarlo se abre un panel para preparar tu ensayo:

• Elige cualquier entrada de audio: el micrófono del portátil, unos auriculares con micro o tu interfaz de audio (Focusrite, Behringer, etc.).
• Comprueba en el vúmetro que llega señal, con avisos si no se oye nada o si estás saturando.
• Confirma que usas auriculares, para que el karaoke no se cuele en tu voz.
• Elige por dónde quieres oír el karaoke y tus tomas: auriculares, altavoces o tu interfaz.
• Graba una toma: cuenta atrás, el video arranca y se graban tu voz y el karaoke en pistas separadas.
• Escucha la toma con pausa, salta a cualquier punto con la barra o retrocede 5 segundos para repetir una frase.
• Ajusta el volumen de tu voz y del karaoke (hasta 150 %, con silencio) y la sincronía de la voz, en milisegundos, si tu equipo la retrasa.
• Haz una prueba de micrófono de 5 segundos y escúchate sin los filtros de videollamada del navegador.

Atajos: Alt+Shift+E abre o cierra el Estudio, Alt+Shift+R graba o detiene la toma y Alt+Shift+P la pausa o reanuda.
El panel se puede reducir y mover para que no tape tu lista de YouTube.

Tus tomas se guardan solas en tu ordenador, con el nombre del video, su número y la fecha. Las escuchas, las renombras, las borras o las descargas: la mezcla (en .webm o MP3, tal como la oyes), solo tu voz o las pistas separadas. Las que no marques con ★ se borran solas a los 30 días.

La extensión recuerda tu entrada y tu salida. El audio nunca sale de tu ordenador: no se envía a ningún servidor.

Próximamente: conectar tus tomas con tu repertorio en Repertorio Vocal.

Esta extensión no está afiliada a YouTube ni a Google.
```

- **Categoría:** Herramientas (o «Ocio»/«Fotos, música y vídeo» si aparece)
- **Idioma:** Español
- **Icono de la tienda:** `icon-128.png`
- **Capturas de pantalla:** `captura-1280x800.png`
- **Mosaico promocional pequeño (440×280):** `promo-440x280.png`
- **Sitio web oficial / página de inicio:** `https://github.com/soldiersnake/repertorio-vocal`
- **URL de asistencia:** `https://github.com/soldiersnake/repertorio-vocal/issues`

## 3. «Prácticas de privacidad»

**Propósito único:**

```
Ayudar a cantantes a preparar y comprobar su entrada de audio (micrófono o interfaz) mientras ensayan con un karaoke de YouTube.
```

**Justificación de permisos:**

| Permiso | Texto |
|---|---|
| `offscreen` | `Se usa para abrir el micrófono elegido por el usuario en un documento interno de la extensión y medir su nivel o grabar una prueba de 5 segundos, sin procesar audio dentro de la página de YouTube.` |
| `storage` | `Guarda en el navegador la entrada y la salida de audio que eligió el usuario y su confirmación de que usa auriculares.` |
| `unlimitedStorage` | `Guarda las tomas del usuario (su voz y el karaoke) en el almacenamiento local de la extensión sin que Chrome las borre si el disco se llena. Las tomas no salen del dispositivo.` |
| `tabCapture` | `Captura solo el audio de la pestaña de YouTube donde el usuario abrió el Estudio pulsando el icono de la extensión (o Alt+Shift+E), para reproducir el karaoke por la salida de audio elegida y grabarlo en una pista separada de la voz. No captura imagen ni contenido de la página y el audio no sale del dispositivo.` |
| Permiso de host (`https://www.youtube.com/*`) | `Muestra el botón y el panel «Estudio» en las páginas de video de YouTube. No lee ni modifica el contenido de la página más allá de añadir ese botón.` |

**¿Usas código remoto?** → **No, no uso código remoto.**

**Uso de datos (qué datos recoges):** **no marcar ninguna categoría.** La extensión accede al micrófono, pero no recoge ni transmite datos: nada sale del dispositivo.

Certificaciones (marcar las tres):
- ☑ No vendo ni transfiero datos de usuarios a terceros, salvo en los casos de uso aprobados.
- ☑ No uso ni transfiero datos de usuarios para fines no relacionados con el propósito único.
- ☑ No uso ni transfiero datos de usuarios para determinar la solvencia o conceder préstamos.

**URL de la política de privacidad:**

```
https://github.com/soldiersnake/repertorio-vocal/blob/main/extension/PRIVACIDAD.md
```

(Funciona cuando la rama `feat/spec-02-extension-estudio` está mergeada en `main`.)

## 4. «Distribución»

- **Pago:** Gratuito
- **Visibilidad:** **No listado**
- **Regiones:** Todas

## 5. Cuenta (si te lo pide la primera vez)

Correo de contacto verificado de la cuenta de desarrollador.

## 6. Enviar

Botón **«Enviar para revisión»**. La revisión suele tardar de 1 a 3 días; los permisos de micrófono pueden alargarla. Cuando la aprueben, el enlace de la ficha es lo que compartes con tus amigos.
