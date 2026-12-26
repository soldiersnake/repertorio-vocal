# SPEC-04-impl — Guardar tomas, lista por canción, descargar y limpieza

> Implementa [SPEC-04](./SPEC-04-guardar-tomas.md) · Rama: `feat/spec-04-guardar-tomas` · Tarea del orquestador: **T6** · Estado: **pendiente de aprobación**

El orden valida primero lo que puede tumbar el diseño: que la página de descarga pueda descargar sin el permiso `downloads` y que la mezcla se codifique bien. La interfaz queda para el final.

---

## Paso 1 — Prueba de concepto de la descarga (riesgo de §8)

Sin UI final:

1. `entrypoints/descargar/index.html` + `main.ts`: genera un archivo de prueba (un tono de 3 s), lo codifica en Opus con `AudioEncoder` + `webm-muxer`, lo descarga con un `<a download>` creado por código y llama a `window.close()`.
2. `background.ts`: mensaje temporal para abrirla con `chrome.tabs.create({ url, active: false })`.
3. Comprobar en **tu Chrome**:
   - que la descarga ocurre sola con la pestaña en segundo plano y que la pestaña se cierra;
   - que el `.webm` se abre en VLC y en el móvil.

**Si Chrome bloquea la descarga automática** (pestaña en segundo plano sin gesto del usuario): la pestaña se abre **activa** y muestra un botón «Descargar» (el clic es el gesto). Se documenta en el registro antes de seguir.

> Te paso la build y 3 comprobaciones; el resto de pasos no dependen de tu equipo.

## Paso 2 — Lógica pura en `lib/` (con tests)

| Archivo | Qué | Tests |
|---|---|---|
| `takes.ts` | `cleanVideoTitle(title)` (quita « - YouTube» y el «(3) » inicial); `nextTakeNumber(numbers)`; `defaultTakeName(title, n, date)` → «… - 01 (25-12-26)»; `validateTakeName(name)` (1–150, recortado); `fileNameFor(name, format)` (sin `\ / : * ? " < > \|`, sin puntos ni espacios al final, máx. 180); `sortTakes`; `retention(take, now)` → `{ expired, daysLeft }` con `TAKE_RETENTION_DAYS = 30` y `WARN_DAYS = 5`; `retentionLabel(daysLeft)` («Se borra hoy/mañana/en N días»); `formatBytes`; `lowSpace(freeBytes)` (< 1 GB) | títulos con y sin sufijo/contador; 1→01, 99→100; fechas límite (día 25, 30, 31; cambio de mes y año); nombres vacíos/largos; caracteres prohibidos; ★ nunca caduca |
| `messages.ts` | tipos de SPEC-04 §5.8 + guardas; `TakeSummary` | uno por tipo nuevo y campos mal formados |
| `storage-keys.ts` | `uninstallNoticeSeen` (`storage.local`, aviso G10 mostrado) | — |

## Paso 3 — Almacén IndexedDB (`lib/takes-db.ts`, compartido)

- Abre `repertorio-vocal-estudio` v1; `onupgradeneeded` crea `takes` (índices `byVideo`, `byCreatedAt`) y `audio` (clave compuesta `[takeId, kind]`).
- API (promesas, sin dependencias):
  - `saveTake(meta, voice: Blob, track: Blob)`: una transacción `readwrite` sobre los dos almacenes; calcula `number` con `nextTakeNumber` dentro de la misma transacción (así dos guardados seguidos no repiten número).
  - `listTakes(videoId)`, `getTake(id)`, `getAudio(id, kind)`.
  - `renameTake(id, name)`, `setKeep(id, keep)`, `markDownloaded(id, at)`.
  - `deleteTake(id)` (registro + 2 audios, una transacción).
  - `purgeExpired(now)` → nº borradas; `countExpiringSoon(now)`; `usage()` → `{ takesCount, bytes }`.
- Tests con **`fake-indexeddb`** (dependencia de desarrollo): todas las operaciones, que el borrado no deje audios huérfanos, numeración tras borrar la última y una del medio, y que `purgeExpired` respete ★.

## Paso 4 — Offscreen

- Al arrancar: `navigator.storage.persist()` y `purgeExpired(Date.now())` **antes** de atender `takes:list`.
- `take:start` recibe `videoTitle`; al terminar la toma (ya decodificada) → `saveTake` → `take:saved` (o `take:save-error` y la toma sigue en memoria, como ahora).
- `takes:list { videoId }` → `takes:list:result` con resumen, `usage` (`bytes` + `freeBytes` de `navigator.storage.estimate()`) y `expiringSoon`.
- `take:load { id }` → lee los 2 audios, decodifica y deja la toma como `lastTake` (mismos retardos guardados) → `take:loaded`.
- `take:rename`, `take:keep`, `take:delete` → operación + `takes:list:result` actualizado. Si se borra la toma cargada, se descarga de memoria y se para la reproducción.
- Nada de audio en mensajes (D-53).

## Paso 5 — Página de descarga (`entrypoints/descargar/`)

- Lee `?toma=&formato=`, muestra «Preparando la descarga…» con el nombre de la toma.
- `voz`: `getAudio(id, "voz")` tal cual.
- `pistas`: `fflate.zipSync` (sin compresión: el audio ya va comprimido) con `voz.webm`, `pista.webm` y `toma.json`.
- `mezcla`: decodifica ambas pistas, `OfflineAudioContext` (2 canales, 48 kHz, duración = la mayor + retardo), cada pista en un `AudioBufferSourceNode` con su retardo, y luego `AudioEncoder` (`opus`, 48 kHz, estéreo, 128 kb/s) → `webm-muxer` → `Blob`. La función de mezcla vive en `lib/mixdown.ts` para probar la alineación con audio sintético (impulsos a tiempos conocidos).
- Descarga con `fileNameFor(...)`, `markDownloaded`, aviso `takes:changed` al panel (vía background) y `window.close()`. Si falla, la pestaña queda abierta con el error y un botón «Reintentar».
- Estilos con los tokens de la extensión (`assets/tokens.css`).

## Paso 6 — Background

- `take:download { id, format }` → `chrome.tabs.create({ url: descargar.html?…, active: false })` (o `active: true` según el resultado del Paso 1).
- Reenvía `takes:changed` de la página de descarga a la pestaña del Estudio.

## Paso 7 — Panel

- `TakeSection`: «Última toma» pasa a ser la **toma seleccionada**. Al grabar, la recién guardada queda seleccionada. Se quita la nota de «La toma se borra al cerrar…».
- `TakesList.tsx` (nuevo), debajo del reproductor y solo en vista ampliada (`full-only`):
  - título «Tomas de esta canción (N)»; filas con nombre (elipsis + `title` con el nombre completo), duración y estado (★ / «Descargada» / «Se borra en N días»); fila seleccionada resaltada;
  - acciones con botones de icono con `aria-label`: escuchar, ★, descargar (menú de 3 opciones, se cierra con Escape o al hacer clic fuera), renombrar (campo en línea) y borrar (confirmación en la fila);
  - scroll propio con altura máxima de ~6 filas;
  - vacío: «Aún no hay tomas de esta canción. Graba la primera.»
- Pide `takes:list` al abrir el panel y en cada cambio de video (`currentVideoId`), y refresca con `takes:list:result` / `takes:changed`.
- Línea de espacio bajo la lista: «Tomas guardadas: 23 · 148 MB»; aviso de poco espacio (G8 §5.7).
- Avisos del Estudio: «N tomas se borrarán esta semana…» si `expiringSoon > 0`; aviso G10 de desinstalación la primera vez que se guarda una toma (con «Entendido», se recuerda en `uninstallNoticeSeen`).
- Durante «Guardando…» el botón de cerrar queda deshabilitado (como al grabar).
- Atajos de teclado y vista reducida: sin cambios (la lista no aparece en reducida).

## Paso 8 — Manifest, documentación y verificación

- `wxt.config.ts`: `unlimitedStorage`, versión `0.3.0`; dependencias `fflate`, `webm-muxer`, `fake-indexeddb` (dev).
- `PRIVACIDAD.md`, ficha de la tienda (justificación de `unlimitedStorage` y descripción), README, DIRECTRICES D-53, PLAN (SPEC-04 incluye descarga; SPEC-05 = faders + latencia), REGISTRO_AGENTES (fila T6).
- `npm run check` (extensión y raíz) y prueba de humo en Chrome real con YouTube simulado: grabar 2 tomas → ver la lista con «… - 01» y «… - 02» → cerrar y reabrir → siguen → renombrar → ★ → descargar las 3 variantes (comprobar archivos: duración, que el .zip trae 3 ficheros) → borrar con confirmación → caducidad con la fecha del sistema simulada (toma con `createdAt` de hace 31 días y otra con ★).
- Prueba manual tuya: 2–3 tomas reales con la Focusrite, descargar la mezcla y escucharla en VLC y en el móvil para comprobar la alineación de oído.
- Commit en `feat/spec-04-guardar-tomas` con tu identidad; tú subes y mergeas.
