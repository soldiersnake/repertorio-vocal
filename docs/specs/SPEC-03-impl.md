# SPEC-03-impl — Grabar una toma y elegir la salida de audio

> Implementa [SPEC-03](./SPEC-03-grabar-toma.md) · Rama: `feat/spec-03-grabar-toma` · Tarea del orquestador: **T5** · Estado: **pendiente de aprobación**

Orden pensado para validar primero lo que puede tumbar el diseño (permiso de captura, salida elegida, sincronía) y dejar la interfaz para el final.

---

## Paso 1 — Prueba de concepto de la captura (verificación temprana de §3)

Rama de trabajo, sin UI final:

1. `wxt.config.ts`: `permissions` + `tabCapture`; `action: { default_title }`; `commands._execute_action` con `Alt+Shift+E`; `version: "0.2.0"`.
2. `background.ts`: `chrome.action.onClicked` → guardar `tabId` como **habilitado** en `storage.session` (`captureEnabledTabs`) y pedir el `streamId`:
   ```ts
   const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
   ```
   y enviarlo al offscreen (`capture:start`).
3. `offscreen`: `getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } } })` → `AudioContext` de reproducción → `destination`.
4. Comprobar en **Chrome y Brave reales** (no en mi entorno de pruebas: el YouTube simulado no reproduce el comportamiento de permisos):
   - el karaoke deja de sonar en la pestaña y vuelve a sonar desde el offscreen;
   - si, tras el clic en el icono, un `getMediaStreamId` **posterior** (p. ej. al navegar a otro video en la SPA) funciona o lanza error.

**Resultado esperado y decisión:** si el permiso **no** sobrevive a la navegación, el background borra el `tabId` de `captureEnabledTabs` en `tabs.onUpdated` (cambio de URL) y el panel muestra el aviso de §3 en cada video. Esto se documenta en el registro antes de seguir.

> Este paso necesita que tú pruebes la build en tu Chrome; te paso el zip/carpeta y una lista de 4 comprobaciones.

## Paso 2 — Lógica pura en `lib/` (con tests)

| Archivo | Qué | Tests |
|---|---|---|
| `devices.ts` | `AudioInput` → `AudioDevice` (`deviceId`, `label`, `groupId`) para entradas y salidas; `pickDevice` sin cambios de reglas | casos actuales + salidas |
| `bluetooth.ts` | `isSameBluetoothDevice(input, output)`: mismo `groupId` **y** etiqueta que coincide con `/bluetooth\|hands-free\|manos libres\|headset\|airpods\|buds/i` | Focusrite (no), AirPods mismo grupo (sí), BT distinto grupo (no), etiquetas vacías (no) |
| `take.ts` | `formatDuration(ms)` → `m:ss`; `takeSummary(meta)`; `startOffsetMs(voiceStart, trackStart)` | redondeos, > 10 min, desfase positivo/negativo |
| `countdown.ts` | máquina de estados `idle → counting(n) → recording → stopped` con eventos `arm`, `tick`, `cancel`, `start`, `stop`, `ended` | transiciones válidas e inválidas |
| `messages.ts` | tipos nuevos de SPEC-03 §5.8 + guardas | uno por tipo nuevo, campos mal formados |
| `storage-keys.ts` | `audioOutput`, `captureEnabledTabs` | — |

## Paso 3 — Offscreen: tres contextos de audio

Se separan responsabilidades para que un fallo de un dispositivo no arrastre a los demás:

| Contexto | `sinkId` | Para qué |
|---|---|---|
| `meterContext` (ya existe) | `{ type: "none" }` | vúmetro de la entrada |
| `playbackContext` | salida elegida | karaoke capturado en vivo, prueba de micro, toma |
| — (sin contexto) | — | los `MediaRecorder` graban los `MediaStream` directamente |

- `output:select` → `playbackContext.setSinkId(id)`; si falla, `mic:error` con texto de salida y volver a `""` (predeterminada).
- `listInputs()` pasa a `listDevices()`: envía `mic:devices` y `output:devices` (con `groupId`).
- **Captura** (`capture:start` con `streamId`): stream de la pestaña → `MediaStreamSource` → `GainNode` → `playbackContext.destination`. `capture:stop` lo libera.
- **Toma**:
  - `take:start`: crea `voiceRecorder` (stream del micro) y `trackRecorder` (stream de la pestaña), los arranca **en la misma tarea** y guarda `performance.now()` justo antes de cada `start()`.
  - `take:stop` / fin: al recibir los dos `onstop`, decodifica ambos `Blob` a `AudioBuffer` (`decodeAudioData`) y guarda en memoria `{ voice, track, meta }`; envía `take:recorded` con los metadatos (sin audio).
- **Reproducción** (`playback:play` con `"test"` | `"take"` y `voiceOnly`): `AudioBufferSourceNode` por pista sobre `playbackContext`, ambos `start(t0)` con el mismo `t0 = ctx.currentTime + 0.1`, desplazando el que arrancó antes según `startOffsetMs`. «Solo mi voz» = ganancia del karaoke a 0 en caliente. Progreso a ~4 Hz (`playback:progress`), `playback:ended` al terminar.
- La prueba de micro de SPEC-02 se decodifica igual y se reproduce por esta vía; se elimina el envío en base64 al panel (`lib/base64.ts` se queda solo si algún test o uso lo necesita; si no, se borra con sus tests).

## Paso 4 — Background

- `action.onClicked(tab)`:
  - si la pestaña es `/watch` de YouTube → añadir a `captureEnabledTabs`, enviar `action:toggle` a la pestaña; si el panel queda abierto, `getMediaStreamId` → `capture:start`.
  - si no → `chrome.action.setBadgeText({ tabId, text: "?" })` + `setTitle` «Abre un video de YouTube y pulsa de nuevo» durante 4 s; si eso resulta poco visible en la prueba manual, se cambia por `ayuda.html` (decisión en el registro).
- `studio:open` desde el botón del reproductor: abre el offscreen como hoy y responde `capture:status` según `captureEnabledTabs`.
- `tabs.onUpdated` (cambio de URL) / `tabs.onRemoved`: limpiar según el resultado del Paso 1.
- Reenvío de `output:*`, `capture:*`, `take:*`, `playback:*` igual que los `mic:*` actuales.

## Paso 5 — Panel

Componentes nuevos (mismo estilo y tokens que SPEC-02):

- `OutputSelect` — gemelo de `InputSelect` + texto de ayuda de §5.3.
- `BluetoothNotice` — usa `isSameBluetoothDevice`.
- `CaptureNotice` — aviso de §3 cuando `capture:status` = `no-habilitada`.
- `TakeRecorder` — casilla «Empezar desde el principio», botón «Grabar toma» / «Cancelar» / «Detener», cuenta atrás grande accesible (`aria-live="assertive"`), cronómetro `mm:ss` con cifras tabulares.
- `TakePlayer` — «Última toma · m:ss», Reproducir/Detener, «Solo mi voz», barra de progreso (`role="progressbar"`), aviso de que se borra al cerrar.
- `MicTest` — mismos controles que `TakePlayer` en lugar de `<audio>`.

Control del video de YouTube (`lib/youtube-video.ts`, solo DOM, sin lógica de dominio):
- `findVideo()` → `document.querySelector<HTMLVideoElement>("#movie_player video")`.
- «Desde el principio»: `video.currentTime = 0; video.pause()` al armar; `video.play()` al llegar a 0.
- `video.addEventListener("ended", …)` → `take:stop`.
- Navegación a otro video durante la toma → `take:stop` antes de desmontar.

## Paso 6 — Privacidad, tienda y docs

- `extension/PRIVACIDAD.md`: captura del audio de la pestaña (§5.9) + tabla de permisos con `tabCapture`.
- `extension/store/FICHA_CHROME_WEB_STORE.md`: justificación de `tabCapture` y descripción nueva.
- `README.md`: atajo `Alt+Shift+E` y cómo grabar.
- `docs/DIRECTRICES.md` §6: D-52 se amplía a «micrófono **y captura de pestaña** solo en offscreen».
- `docs/REGISTRO_AGENTES.md`: T5 + decisión del Paso 1.

## Paso 7 — Verificación

1. `npm run check` en `extension/` y en la raíz.
2. Prueba de humo automatizada en Chrome con micro falso: paneles, selector de salida, cuenta atrás, grabación de una toma corta y reproducción (sin YouTube real; la captura de pestaña se prueba con la página simulada).
3. **Prueba manual tuya** con la lista de SPEC-03 §7: YouTube real, Focusrite, cambio de salida, toma de ≥ 1 minuto escuchada a oído.

Commit sugerido:

```
feat(T5): grabar tomas con voz y karaoke por separado + salida de audio elegible (SPEC-03)
```

## Riesgos de la implementación

| Riesgo | Cómo se cubre |
|---|---|
| Permiso de captura no persiste entre videos | Paso 1 primero; aviso por video |
| `decodeAudioData` de WebM/Opus largo tarda | Solo al terminar la toma; indicador «Preparando toma…» |
| Reproducir la pestaña capturada añade latencia al oído (~20–50 ms) | Recomendar el monitoreo directo de la interfaz para la voz; el karaoke con ese retardo es asumible al cantar |
| Brave con Shields | Probarlo en el Paso 1 |
