# SPEC-03 — Extensión: grabar una toma (voz + karaoke por separado) y elegir la salida de audio

> Fase **F1** del [plan de grabación](../PLAN_GRABACION_KARAOKE.md) · Estado: **aprobado (15-12-2026)** · Rama propuesta: `feat/spec-03-grabar-toma` · Tarea del orquestador: **T5** · Versión de la extensión: **0.2.0**

## 1. Objetivo

Que el panel «Estudio» grabe **una toma**: tu voz y el karaoke de YouTube en **dos pistas separadas**, grabadas a la vez, que luego escuchas **juntas** (o solo tu voz). Además:

- **Salida de audio elegible** (D12): el karaoke, las pruebas y las tomas suenan por la salida que elijas.
- El **icono de la barra de Chrome** abre y cierra el panel.
- **Aviso** si entrada y salida son los mismos auriculares Bluetooth.

Guardar las tomas en el ordenador y la lista de tomas por canción llegan en **SPEC-04**; aquí la última toma vive en memoria mientras el panel está abierto.

## 2. Historias de usuario

1. Pulso el **icono de Repertorio Vocal** en la barra de Chrome estando en un video de YouTube y se abre el panel. Fuera de un video, el icono me dice que abra uno.
2. En el panel elijo **entrada** y **salida** de audio; la extensión recuerda ambas.
3. Con auriculares marcados, pulso **«Grabar toma»**: cuenta atrás 3-2-1, el video arranca (desde donde está o desde el principio, a mi elección) y se graban mi voz y el karaoke.
4. Mientras grabo, escucho el karaoke por la **salida elegida** (p. ej. auriculares en la Focusrite) y veo el tiempo de grabación y mi vúmetro.
5. Paro con **«Detener»**, o se para sola cuando termina el video.
6. Escucho la toma: **voz + karaoke juntos** por defecto, o **solo mi voz**.
7. Si elijo como entrada y salida los mismos auriculares Bluetooth, veo un aviso de que el sonido bajará de calidad.

## 3. Restricción de Chrome que condiciona el diseño

Chrome solo deja capturar el audio de una pestaña (`chrome.tabCapture`) si el usuario **invocó la extensión en esa pestaña**: clic en su icono de la barra o su atajo de teclado. Un clic en un botón dentro de YouTube (nuestro botón del reproductor) **no cuenta**.

Por eso:

- **Icono de la barra** y **atajo `Alt+Shift+E`** abren el panel **y** habilitan la grabación en esa pestaña.
- Si el panel se abrió con el botón del reproductor, el botón «Grabar toma» se sustituye por el aviso: «Para grabar el karaoke en esta pestaña, pulsa una vez el icono de Repertorio Vocal en la barra de Chrome (o Alt+Shift+E).» Tras pulsarlo, se habilita sin cerrar el panel.
- El permiso dura mientras la pestaña siga abierta; al recargar o cambiar de video puede pedirse de nuevo.

> **Verificación temprana obligatoria (Paso 1 del Spec-impl):** confirmar en Chrome y Brave reales cuánto dura la habilitación tras un clic en el icono (¿sobrevive a la navegación SPA entre videos?). Si no sobrevive, el aviso se mostrará tras cada cambio de video; el resto del spec no cambia.

## 4. Arquitectura

```
                  clic icono / Alt+Shift+E
                            │
YouTube (pestaña)           ▼              Extensión
┌────────────────────┐  ┌──────────────────────────┐
│ panel (Shadow DOM) │◄►│ background               │── tabCapture.getMediaStreamId(tabId)
│  · entrada/salida  │  │  · toggle panel          │
│  · grabar/detener  │  │  · streamId → offscreen  │
│  · escuchar toma   │  └────────────┬─────────────┘
│ <video> de YouTube │               ▼
│  (play/seek/ended) │  ┌──────────────────────────┐
└────────────────────┘  │ offscreen                │
                        │  · micro (ya existe)     │
                        │  · pestaña: audio karaoke│──► AudioContext(sinkId = salida elegida)
                        │  · 2 × MediaRecorder     │      (el karaoke vuelve a sonar)
                        │  · reproducción de toma  │──► misma salida elegida
                        └──────────────────────────┘
```

- **Captura de la pestaña** en el offscreen (`getUserMedia` con `chromeMediaSource: "tab"` y el `streamId`). Al capturarla, Chrome **silencia la pestaña**: el offscreen reproduce ese audio en un `AudioContext` con `sinkId` = salida elegida. Así el karaoke suena por donde el usuario quiera.
- La captura está activa **mientras el panel está abierto y habilitado** (no solo al grabar), para que la salida elegida se aplique también al preparar la toma. Al cerrar el panel se libera y YouTube vuelve a sonar normal.
- **Dos `MediaRecorder`** (voz y karaoke) arrancan en el mismo ciclo de eventos. Se guarda la marca de tiempo de inicio de cada uno; el desfase residual se corrige con el ajuste de latencia de SPEC-05.
- La **reproducción** (prueba de micrófono y tomas) pasa al offscreen, con la misma salida elegida. En el panel quedan botones propios (Reproducir / Detener / Solo mi voz) en lugar del `<audio>` de SPEC-02: desde la página de YouTube no se puede elegir la salida.
- El panel controla el `<video>` de YouTube solo para: leer el `videoId` y el segundo actual, poner el video al principio, darle a play tras la cuenta atrás y saber cuándo termina (`ended`).

## 5. Alcance

### 5.1 Manifest (`wxt.config.ts`)

| Campo | Cambio |
|---|---|
| `permissions` | + `tabCapture` |
| `action` | `default_title: "Repertorio Vocal — Estudio"` (sin popup: el clic llega a `action.onClicked`) |
| `commands` | `_execute_action` con `suggested_key: { default: "Alt+Shift+E" }` |
| `version` | `0.2.0` |

### 5.2 Icono de la barra

- En un video de YouTube (`/watch`): abre o cierra el panel en esa pestaña y habilita la captura.
- En cualquier otra página: el icono muestra un globo (`action.setBadgeText` + `setTitle`) o, si no basta, abre una página breve `ayuda.html`: «Abre un video de YouTube y pulsa de nuevo el icono.»

### 5.3 Salida de audio (D12)

- Selector «Salida de audio» debajo de «Entrada de audio», con las `audiooutput` de `enumerateDevices` (las enumera el offscreen, que tiene el permiso).
- Misma lógica de memoria que la entrada (`pickDevice` reutilizado, clave `storage.local.audioOutput`).
- Texto de ayuda: «Por aquí suenan el karaoke mientras el Estudio está abierto, tus pruebas y tus tomas.»
- Aplicación: `AudioContext.setSinkId(deviceId)` en el contexto de reproducción del offscreen. Si falla (dispositivo desconectado): aviso y vuelta a la predeterminada.

### 5.4 Aviso Bluetooth

Si la entrada y la salida elegidas comparten `groupId` (mismo aparato físico) **y** la etiqueta sugiere Bluetooth (`/bluetooth|hands-free|manos libres|headset|airpods|buds/i`):

> «Estás usando el micrófono de tus auriculares Bluetooth: mientras esté abierto, el sonido pasa a calidad de llamada. Para escuchar mejor, usa otro micrófono (por ejemplo el del portátil).»

Solo aviso; no bloquea. La función de detección va en `lib/` con tests.

### 5.5 Grabar una toma

Requisitos para habilitar «Grabar toma»: captura habilitada (§3), entrada elegida y **auriculares marcados**.

Opciones junto al botón:
- «Empezar desde el principio» (casilla, marcada por defecto).

Flujo:
1. Pulsar «Grabar toma» → si «desde el principio», el panel pone el video en 0 y en pausa.
2. Cuenta atrás **3-2-1** visible en el panel (cancelable con «Cancelar»).
3. Al llegar a 0: el panel da play al video **y** pide al offscreen iniciar los dos `MediaRecorder` (orden: grabadores primero, play inmediatamente después).
4. Durante la toma: botones «Pausar» y «Detener», cronómetro `mm:ss` en cifras tabulares (cuenta solo el tiempo grabado), vúmetro activo.
   - **Pausa** *(añadido el 23-12-2026 tras probar el paso 1)*: «Pausar» pausa a la vez el video y los dos grabadores (`MediaRecorder.pause()` en la misma tarea, así siguen alineados); «Reanudar» vuelve a dar play al video y reanuda los grabadores. Pausar o reanudar el video desde YouTube (clic en el video, barra espaciadora) hace lo mismo con la grabación, para que video y toma vayan siempre a la par.
5. Fin: «Detener» (que además **pausa el video**), evento `ended` del video, o navegación a otro video / cerrar el panel (en estos dos últimos casos la toma se conserva igual que con «Detener»). Se puede detener estando en pausa.
6. El offscreen devuelve la toma al panel como metadatos (`duración`, `videoId`, `segundoInicial`, tipos MIME, marcas de inicio de cada grabador). El audio **se queda en el offscreen** (en memoria), no viaja al panel.

Formato: `audio/webm;codecs=opus` (fallback según `isTypeSupported`), voz en mono, karaoke en estéreo.

### 5.6 Escuchar la toma

- Bloque «Última toma · 3:42» con: **Reproducir / Detener**, casilla **«Solo mi voz»** y barra de progreso.
- Reproducción en el offscreen: dos `AudioBufferSourceNode` arrancados en el mismo instante (`start(t0)`) sobre el contexto con la salida elegida; «Solo mi voz» silencia la ganancia del karaoke en caliente.
- Aviso fijo: «La toma se borra al cerrar el panel. Guardar tomas llega en la próxima versión.» (desaparece con SPEC-04).

### 5.7 Prueba de micrófono (cambio respecto a SPEC-02)

Se mantiene, pero se reproduce en el offscreen por la salida elegida, con los mismos botones Reproducir / Detener (sin `<audio>`).

### 5.8 Mensajes nuevos (`lib/messages.ts`)

`output:devices`, `output:select`, `capture:status` (`habilitada | no-habilitada | error`), `take:arm` (cuenta atrás), `take:start`, `take:stop`, `take:recorded` (metadatos), `playback:play` (`"test" | "take"`, `voiceOnly`), `playback:stop`, `playback:progress`, `playback:ended`, `action:toggle` (background → panel). Con su guarda en `isMessageFor` y tests.

### 5.9 Privacidad y tienda

- `PRIVACIDAD.md`: añadir que la extensión **captura el audio de la pestaña de YouTube** solo mientras el Estudio está abierto, para reproducirlo por la salida elegida y grabar la toma; todo queda en el ordenador.
- `store/FICHA_CHROME_WEB_STORE.md`: justificación del permiso `tabCapture` y descripción actualizada («graba tomas con tu voz y la pista por separado»).

### 5.10 Vista del panel y atajos *(añadido el 23/24-12-2026 tras probarlo en YouTube)*

- **Tamaños en px**: YouTube fija la raíz en 10 px, así que el panel no usa `rem` (todo salía un 37 % más pequeño).
- **Dos columnas** (600 px): «Grabar» a la izquierda y «Configuración de audio» a la derecha; en ventanas de menos de 1100 px, una columna de 360 px.
- **Vista reducida** (botón junto a la X, se recuerda en `storage.local`): solo grabar/pausar/detener, la última toma y el nivel; el aviso de karaoke sin conectar se sigue viendo.
- **Arrastrar el panel** por su cabecera, siempre dentro de la ventana (`lib/panel-position.ts`); la posición se recuerda y el doble clic en la cabecera lo devuelve a la esquina.
- **Atajos** (`chrome.commands`, cambiables en `chrome://extensions/shortcuts`): **Alt+Shift+R** graba o detiene la toma (cancela la cuenta atrás si la hay) y **Alt+Shift+P** pausa o reanuda. Funcionan con el foco en cualquier parte de la página.
- Si la salida de audio desaparece (auriculares desconectados), el offscreen recrea el contexto de reproducción y el karaoke vuelve a sonar.

## 6. Fuera de alcance

- Guardar tomas en el ordenador y la lista de tomas (SPEC-04).
- Faders por pista, ajuste de latencia y exportar (SPEC-05).
- Login y conexión con Repertorio Vocal (F2).
- Mezclar voz + karaoke en un solo archivo.

## 7. Criterios de aceptación

- [ ] Icono de la barra y `Alt+Shift+E` abren/cierran el panel en un video; fuera de un video informan de que hay que abrir uno.
- [ ] Abriendo con el botón del reproductor, «Grabar toma» muestra el aviso de §3; tras pulsar el icono se habilita sin cerrar el panel.
- [ ] Con el panel abierto y habilitado, el karaoke suena por la salida elegida (probado: altavoces del PC ↔ auriculares en la Focusrite); al cerrar el panel vuelve a sonar normal en YouTube.
- [ ] Entrada y salida se recuerdan tras recargar; si una se desconecta, aviso y vuelta a la predeterminada.
- [ ] Sin auriculares marcados, «Grabar toma» está deshabilitado.
- [ ] Una toma de al menos 1 minuto se escucha con voz y karaoke **alineados a oído** (desfase no perceptible o < 100 ms); «Solo mi voz» funciona en caliente.
- [ ] La toma se detiene con «Detener», al terminar el video y al navegar a otro video, conservando lo grabado; «Detener» deja el video en pausa.
- [ ] El panel se lee a tamaño normal en YouTube, se reduce y amplía, se arrastra sin salirse de la ventana y recuerda vista y posición.
- [ ] Alt+Shift+R graba/detiene y Alt+Shift+P pausa/reanuda la toma con el panel abierto.
- [ ] «Pausar»/«Reanudar» pausan y reanudan video y grabación a la vez (también si se pausa desde YouTube); la toma resultante no incluye las pausas y sigue alineada.
- [ ] El aviso Bluetooth aparece con unos auriculares Bluetooth como entrada y salida, y no con la Focusrite.
- [ ] Ningún audio sale del ordenador (D-53); permisos: solo los de §5.1 (D-51).
- [ ] `cd extension && npm run check` en verde; `npm run check` de la raíz en verde.

## 8. Riesgos

| Riesgo | Mitigación |
|---|---|
| La habilitación de `tabCapture` no sobrevive a la navegación SPA | Verificación temprana (§3); aviso por video si hace falta |
| Desfase entre las dos pistas | Arranque en el mismo ciclo + marcas de inicio guardadas; ajuste manual en SPEC-05 |
| Tomas largas en memoria (5 min ≈ 5–8 MB) | Aceptable en F1; SPEC-04 las guarda en disco |
| `setSinkId` en `AudioContext` requiere Chrome ≥ 110 | Ya exigimos ≥ 116 |
| Anuncios de YouTube durante la toma | Fuera de alcance; documentar que conviene un video sin anuncios o esperar a que pase |
