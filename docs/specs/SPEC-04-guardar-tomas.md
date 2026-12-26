# SPEC-04 — Extensión: guardar tomas, lista por canción, descargar y limpieza automática

> Fase **F1** del [plan de grabación](../PLAN_GRABACION_KARAOKE.md) · Estado: **aprobado (25-12-2026)** · Rama propuesta: `feat/spec-04-guardar-tomas` · Tarea del orquestador: **T6** · Versión de la extensión: **0.3.0**

## 1. Objetivo

Que las tomas **no se pierdan al cerrar el panel** y que el usuario se quede **solo con las que le sirven**:

- Cada toma se guarda sola en el navegador, con su voz y su karaoke por separado (D2, D3).
- En el panel aparece la **lista de tomas de la canción** que estás viendo: escuchar, renombrar, borrar, **conservar** (★) y **descargar**.
- Las tomas que no conservas se **borran solas a los 30 días**, con aviso antes.

Todo sigue siendo **local** (D5, D6): nada sale del ordenador salvo los archivos que tú descargas.

## 2. Historias de usuario

1. Grabo una toma y, al detenerla, **queda guardada sola**, con el nombre del video, su número y la fecha.
2. Mañana vuelvo al mismo karaoke y **veo mis tomas anteriores** de esa canción, de la más nueva a la más antigua.
3. Pulso una toma de la lista y la escucho (voz + karaoke, o «Solo mi voz»).
4. Le cambio el nombre a una toma.
5. Borro las que no me sirven, con una confirmación para no borrar por error.
6. **Descargo** las buenas: la mezcla para escucharla en el móvil, solo mi voz para revisar la afinación, o las pistas separadas para editarlas.
7. Marco con **★ «Conservar»** las que quiero tener en el Estudio sin que caduquen.
8. Las demás se borran solas a los 30 días; unos días antes veo un aviso para descargarlas o conservarlas.
9. Veo cuánto espacio ocupan mis tomas.

## 3. Decisiones

| # | Decisión | Por qué |
|---|---|---|
| G1 | **Guardado automático** al terminar cada toma (Detener, fin del video o cambio de video). Sin botón «Guardar». | Ensayar es repetir: confirmar cada toma corta el ritmo. |
| G2 | Almacenamiento en **IndexedDB de la extensión** (en el disco, dentro del perfil de Chrome). Lo abren solo el documento **offscreen** y la página de **descarga**, ambos de la extensión. | El audio no viaja nunca al panel ni a YouTube (D-53); el panel recibe solo metadatos. IndexedDB guarda `Blob` de forma nativa y con transacciones. |
| G3 | Permiso **`unlimitedStorage`** + `navigator.storage.persist()`. | Sin él, Chrome puede vaciar los datos de la extensión si el disco se llena. Es un permiso **sin aviso** al instalar. |
| G4 | La lista se agrupa por **`videoId`** de YouTube. | Es el mismo dato que guarda cada pieza del repertorio (SPEC-01); en SPEC-07 se enlazan las tomas con la pieza por ese `videoId`. |
| G5 | Nombre por defecto: **«<título del video> - NN (dd-mm-aa)»**, p. ej. «Dante Spinetta - Soltar (Karaoke) - 01 (25-12-26)». NN es el número de toma de esa canción, con dos cifras, y sube solo. Editable. | Se reconoce la canción, el orden y el día sin escribir nada (pedido por Mariano, 25-12-2026). |
| G6 | Borrar pide confirmación **dentro del panel**, no con `window.confirm`. | Un diálogo del navegador detiene YouTube. |
| G7 | **Descargar** en tres formatos: **mezcla** (voz + karaoke), **solo voz** y **pistas separadas** (.zip). | Escucharse en cualquier sitio, revisar la voz sola o editar en un programa de audio (decidido el 25-12-2026). |
| G8 | **Caducidad de 30 días** para las tomas no marcadas con **★ Conservar**. Aviso en la fila cuando faltan 5 días o menos y aviso general al abrir el Estudio. | El navegador no es un archivo: lo bueno se descarga o se conserva; lo demás no se acumula (decidido el 25-12-2026). |
| G9 | La descarga se prepara en una **página de la extensión** que se abre, descarga el archivo y se cierra sola. | Así no hace falta el permiso `downloads` (que muestra un aviso y desactivaría la extensión al actualizarse hasta que el usuario lo acepte) y el audio no pasa por YouTube. |
| G10 | **Desinstalar la extensión borra todas las tomas.** Se avisa una vez en el panel y en el README; lo que quieras guardar para siempre, descárgalo. | Es como funciona el almacenamiento de las extensiones. |

## 4. Modelo de datos (IndexedDB `repertorio-vocal-estudio`, versión 1)

**Almacén `takes`** (clave `id`, UUID): solo metadatos, se leen para la lista sin cargar audio.

```ts
type StoredTake = {
  id: string;                  // crypto.randomUUID()
  videoId: string | null;      // null si se grabó fuera de un video identificable
  videoTitle: string;          // título limpio del video al grabar
  name: string;                // G5, editable
  number: number;              // nº de toma de ese video (1, 2, 3…), base del «NN»
  createdAt: number;           // epoch ms
  keep: boolean;               // ★ Conservar: no caduca (G8)
  downloadedAt: number | null; // última descarga; informativo («Descargada»)
  durationMs: number;
  startSecond: number;         // segundo del video en que empezó la toma
  voiceDelayMs: number;        // alineación calculada al grabar (alignmentDelays)
  trackDelayMs: number;
  latencyMs: number;           // ajuste manual de SPEC-05; aquí siempre 0
  voiceMime: string;
  trackMime: string;
  bytes: number;               // voz + pista, para el contador de espacio
};
```

Índices: `byVideo` (`videoId`), `byCreatedAt` (`createdAt`).

**Almacén `audio`** (clave `[takeId, kind]`, `kind` = `"voz"` | `"pista"`): el `Blob` tal cual sale del `MediaRecorder`.

Equivale a la carpeta de D3 (`toma.json` + `voz.webm` + `pista.webm`), que es justo lo que contiene la descarga de pistas separadas.

Guardar y borrar = **una sola transacción** sobre los dos almacenes: o todo o nada.

## 5. Alcance

### 5.1 Manifest y dependencias
- Permisos: `offscreen`, `storage`, `tabCapture`, **`unlimitedStorage`** (nuevo, sin aviso). Sin `downloads` (G9).
- Página nueva de la extensión: `descargar.html`.
- Dependencias: **`fflate`** (MIT, crear el .zip) y **`mediabunny`** (MPL-2.0, codificar en Opus y empaquetar en .webm). *Cambio en la implementación: `webm-muxer` está obsoleto y su autor lo sustituyó por Mediabunny, que además codifica el audio; queda abierta la puerta a MP3 con su codificador oficial.*
- Versión **0.3.0**.

### 5.2 Guardar (offscreen)
- Al terminar la toma y decodificarla, el offscreen la guarda (G1) y responde con `take:saved`. Mientras guarda, el panel muestra «Guardando…» y no deja cerrarse.
- **Título:** lo manda el panel con `take:start`: `document.title` sin « - YouTube» ni el contador de notificaciones del principio («(3) …»). Sin título, «Toma».
- **Número:** el mayor `number` guardado de ese `videoId` + 1 (la primera es 01). Si borras la última, su número se reutiliza; si borras una del medio, no se renumera nada. Desde 100, tres cifras.
- **Nombre:** `«<título> - NN (dd-mm-aa)»` con la fecha local de la grabación.
- Si guardar falla (sin espacio, error de IndexedDB): la toma sigue en memoria para escucharla y el panel avisa: «No se pudo guardar la toma: no queda espacio. Borra tomas antiguas.»

### 5.3 Lista de tomas (panel, columna «Grabar»)
- Debajo del reproductor, en el espacio libre de hoy: «Tomas de esta canción (N)».
- Cada fila: **nombre** (si es largo, se corta con «…» y se ve entero al pasar el ratón), duración `m:ss`, y si aplica **★**, «Descargada» o «Se borra en N días». La fila seleccionada se resalta.
- Acciones por fila:
  - **Escuchar:** la carga en el reproductor.
  - **★ Conservar / Quitar ★:** se alterna con un clic.
  - **Descargar** (icono ↓): menú con «Mezcla (voz + karaoke)», «Solo mi voz» y «Pistas separadas (.zip)».
  - **Renombrar** (lápiz): campo en línea; Enter guarda, Escape cancela; máximo 150 caracteres; vacío no se permite.
  - **Borrar** (papelera): confirmación en la fila: «¿Borrar «…»? No se puede deshacer.» → Borrar / Cancelar.
- Orden: la más nueva primero. Scroll propio a partir de ~6 filas.
- Al cambiar de video en YouTube, la lista se recarga con el nuevo `videoId`.
- Sin tomas: «Aún no hay tomas de esta canción. Graba la primera.»
- La toma recién grabada aparece arriba y queda seleccionada.
- **Vista reducida:** la lista se oculta; se ve solo el reproductor con la toma seleccionada.

### 5.4 Reproductor
- «Última toma» pasa a ser **la toma seleccionada** (nombre · duración), con los mismos controles de SPEC-03.
- Al seleccionar una toma guardada, el offscreen lee sus 2 audios, los decodifica y los deja listos (`take:loaded`). Solo se decodifica la que se va a escuchar.
- Se quita la nota «La toma se borra al cerrar el panel…».

### 5.5 Descargar (`descargar.html`, G7 + G9)
- El panel pide al background abrir `descargar.html?toma=<id>&formato=mezcla|voz|pistas` en una pestaña nueva **en segundo plano**. La página muestra «Preparando la descarga…», lee la toma de IndexedDB, genera el archivo, lo descarga con un enlace `download` y se cierra sola. Si algo falla, se queda abierta con el error.
- **Mezcla:** voz + karaoke alineados con los mismos retardos que el reproductor, renderizados con `OfflineAudioContext` (estéreo, 48 kHz) y codificados en **Opus** con `AudioEncoder` (WebCodecs) dentro de un **.webm**. Volúmenes al 100 % (los faders llegan en SPEC-05).
- **Solo mi voz:** el `voz.webm` original, sin recodificar.
- **Pistas separadas:** un **.zip** con `voz.webm`, `pista.webm` y `toma.json` (los metadatos de §4), sin recodificar.
- **Nombre del archivo:** el nombre de la toma, limpio de caracteres no válidos en Windows, más el sufijo: `… - 01 (25-12-26).webm`, `… - 01 (25-12-26) - voz.webm`, `… - 01 (25-12-26) - pistas.zip`.
- Tras descargar, la toma queda marcada «Descargada» (`downloadedAt`). Descargar **no** la conserva: si quieres que siga en el Estudio, márcala con ★.
- Compatibilidad del .webm (Opus): Chrome, Edge, Firefox, VLC, Android y iPhone con iOS 17 o superior. Si hace falta MP3 para otros reproductores, se valora en SPEC-05.

### 5.6 Limpieza automática (G8)
- Una toma **caduca** cuando han pasado **30 días** desde `createdAt` y no tiene ★.
- La limpieza se hace al **abrir el Estudio** (al arrancar el offscreen), antes de mostrar ninguna lista: se borran las tomas caducadas.
- En la fila, si faltan **5 días o menos**: «Se borra en N días» (o «Se borra mañana» / «Se borra hoy»).
- Aviso general al abrir el Estudio si alguna toma, de cualquier canción, caduca en los próximos 5 días: «3 tomas se borrarán esta semana. Descarga o marca con ★ las que quieras conservar.»
- El plazo de 30 días queda como constante (`TAKE_RETENTION_DAYS`) para poder hacerlo configurable más adelante.

### 5.7 Espacio
- Bajo la lista: «Tomas guardadas: 23 · 148 MB» (todas las canciones), con `navigator.storage.estimate()`.
- Aviso si quedan **menos de 1 GB** libres: «Queda poco espacio para tomas. Descarga las que quieras y borra el resto.»
- Referencia: una toma ocupa ~1,5 MB por minuto (voz + karaoke, Opus).

### 5.8 Mensajes nuevos (`lib/messages.ts`)
- Al offscreen: `takes:list { videoId }`, `take:load { id }`, `take:rename { id, name }`, `take:keep { id, keep }`, `take:delete { id }`. `take:start` añade `videoTitle`.
- Al background: `take:download { id, format }`.
- Al panel: `takes:list:result { videoId, takes: TakeSummary[], usage: { takesCount, bytes, freeBytes }, expiringSoon: number }`, `take:saved { take }`, `take:loaded { take }`, `take:save-error { message }`, `takes:changed` (tras una descarga, para refrescar «Descargada»).
- Todo validado con `isMessageFor` (D-55). Los `Blob` **nunca** van en mensajes (D-53).

### 5.9 Lógica pura con tests (`lib/`)
- `takes.ts`: limpieza del título, siguiente número, nombre por defecto, validación de nombres, nombre de archivo para Windows, orden de la lista, caducidad («se borra en N días», caducada sí/no), formato de bytes y umbral de espacio.
- Acceso a IndexedDB en un módulo compartido por offscreen y `descargar.html`, probado con **`fake-indexeddb`** en Vitest: guardar, listar por video, renombrar, conservar, borrar, limpieza de caducadas y transacción completa.
- Mezcla: prueba de que la duración y la alineación del render coinciden con la toma (con audio sintético).

### 5.10 Privacidad, tienda y documentación
- `PRIVACIDAD.md`: las tomas se guardan en tu navegador, caducan a los 30 días salvo las conservadas, se borran al desinstalar y solo salen del ordenador si tú las descargas; permiso `unlimitedStorage`.
- Ficha de la tienda: justificación de `unlimitedStorage` y nueva descripción (guardar, descargar, caducidad).
- README: guardado, lista, ★, descargas, caducidad y aviso de G10.
- DIRECTRICES D-53: «el audio grabado se guarda y se reproduce en el offscreen y solo se lee para descargarlo en `descargar.html`».
- PLAN: SPEC-04 incluye la descarga; SPEC-05 queda en faders y ajuste de latencia.

## 6. Fuera de alcance
- **Faders** por pista y **ajuste de latencia** → SPEC-05.
- Plazo de caducidad configurable y página con **todas las tomas de todas las canciones** → más adelante, si hace falta.
- Descarga en MP3 → se valora en SPEC-05.
- Favoritos y enlace con el repertorio de la web (nº de tomas, «Último ensayo») → F2 (SPEC-06/07).
- Sincronizar tomas entre ordenadores: nunca (D5/D6).

## 7. Criterios de aceptación
- [ ] Al detener una toma queda guardada sola con el nombre «<título> - NN (dd-mm-aa)»; tras cerrar el panel y reiniciar Chrome sigue en la lista del mismo video.
- [ ] La lista muestra solo las tomas del video abierto, la más nueva primero, y se actualiza al cambiar de video.
- [ ] Una toma guardada suena alineada igual que recién grabada, con y sin «Solo mi voz».
- [ ] Renombrar, ★ y borrar (con confirmación en el panel) funcionan y persisten.
- [ ] Las tres descargas producen archivos que se abren en VLC: la mezcla suena alineada, la voz es la original y el .zip trae `voz.webm`, `pista.webm` y `toma.json`. La toma queda «Descargada».
- [ ] Una toma sin ★ con más de 30 días desaparece al abrir el Estudio; con ★, no. El aviso de «se borra en N días» y el aviso general aparecen con fechas simuladas en los tests.
- [ ] El contador de espacio refleja las tomas.
- [ ] Si guardar falla, la toma se puede escuchar igual y se ve el aviso.
- [ ] En vista reducida no aparece la lista; el reproductor sí.
- [ ] Ningún audio viaja en mensajes ni pasa por YouTube (D-53); permisos: los de §5.1.
- [ ] `cd extension && npm run check` en verde (tests nuevos incluidos) y `npm run check` de la raíz en verde.

## 8. Riesgos
| Riesgo | Mitigación |
|---|---|
| Chrome vacía los datos con el disco lleno | `unlimitedStorage` + `persist()` (G3) |
| El usuario pierde una toma buena por la caducidad | Aviso en la fila y aviso general 5 días antes; ★ Conservar; descargar |
| El usuario desinstala y pierde todo sin saberlo | Aviso en panel y README (G10) |
| Chrome bloquea la descarga automática de la página en segundo plano | La página queda abierta con un botón «Descargar» manual; se verifica en el Paso 1 del Spec-impl |
| Codificar la mezcla de una toma larga tarda | Se hace en la página de descarga, con aviso «Preparando…»; una toma de 5 min debería tardar unos segundos con WebCodecs |
| Tomas largas ocupan mucha memoria al decodificar | Solo se decodifica la toma seleccionada o la que se descarga |
| Cambio futuro del esquema | IndexedDB versionado (`onupgradeneeded`); `latencyMs` ya reservado para SPEC-05 |
