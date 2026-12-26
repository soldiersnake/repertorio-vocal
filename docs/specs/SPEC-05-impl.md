# SPEC-05-impl — Volumen por pista, sincronía y descarga en MP3

> Implementa [SPEC-05](./SPEC-05-mezcla-latencia.md) · Rama: `feat/spec-05-mezcla-latencia` · Tarea del orquestador: **T7** · Estado: **pendiente de aprobación**

El orden valida primero lo que puede tumbar el diseño: que el codificador MP3 funcione dentro de la extensión (WebAssembly y política de seguridad de Manifest V3). La interfaz queda para el final.

---

## Paso 1 — Prueba del MP3 en la página de descarga (riesgo de §8)

1. `npm install @mediabunny/mp3-encoder`.
2. En `descargar/main.ts`, rama temporal `?prueba=mp3`: tono de 3 s → `registerMp3Encoder()` + `Mp3OutputFormat` (192 kb/s, cargado con `import()` dinámico) → descarga y cierre.
3. Comprobar en el Chrome automático: que Manifest V3 deja cargar el WebAssembly (si hace falta, `content_security_policy.extension_pages` con `'wasm-unsafe-eval'`, que **no** muestra aviso al instalar) y que el `.mp3` se abre (`ffprobe`).
4. Medir el tamaño que añade al paquete.

> Si el Chrome automático lo valida, no hace falta que lo pruebes tú en este paso; lo verás en la prueba final.

## Paso 2 — Lógica pura en `lib/` (con tests)

| Archivo | Qué | Tests |
|---|---|---|
| `mix-settings.ts` | `GAIN_MIN/MAX/STEP` (0 / 1.5 / 0.05), `LATENCY_MIN/MAX/STEP` (−300 / 300 / 5); `clampGain`, `clampLatency`; `withMixDefaults(take)` para registros antiguos; `gainLabel(g)` («120 %», «Silencio»); `latencyLabel(ms)` («+25 ms · más tarde», «−10 ms · antes», «0 ms»); `trackDelaysWithLatency(voiceDelay, trackDelay, latencyMs)` → retardos finales ≥ 0 (si la sincronía es negativa, retrasa el karaoke) | límites, redondeo al paso, etiquetas, retardos con sincronía positiva, negativa y cero |
| `mixdown.ts` | `MixInput` con `voiceGain`/`trackGain`; `mixRange` aplica ganancias y un factor global; `peakOf(input)` por tramos; `normalizeFactor(peak)` (1 si ≤ 1; si no, 0,98 / pico) | ganancias, sincronía en muestras exactas, pico, normalización (nunca > 1), tramos encadenados = mezcla entera |
| `takes.ts` | `StoredTake` con `voiceGain`, `trackGain`; `DownloadFormat` + `"mezcla-mp3"`; `fileNameFor` con `.mp3` | sufijo MP3 |
| `messages.ts` | `playback:mix`, `take:mix`, `take:ready` ampliado, `take:download` con `mezcla-mp3`; se retira `playback:voice-only` | guardas nuevas |
| `storage-keys.ts` | `defaultLatencyMs` | — |

## Paso 3 — Almacén (`takes-db.ts`)

- `saveTake` acepta `latencyMs` inicial (el por defecto de M5) y guarda `voiceGain = trackGain = 1`.
- `setMix(id, { voiceGain, trackGain, latencyMs })`.
- Las lecturas (`getTake`, `listTakes`) pasan por `withMixDefaults`.
- Tests con `fake-indexeddb`: guardar la mezcla, leer un registro antiguo sin esos campos.

## Paso 4 — Offscreen

- Reproducción: `GainNode` de voz y de karaoke (sustituye a la ganancia única del karaoke); `playback:mix` → `setTargetAtTime` con constante de 0,01 s (rampa ~30 ms).
- Sincronía: los retardos de arranque salen de `trackDelaysWithLatency`. Si cambia `latencyMs` durante la reproducción, se reanuda en la posición actual tras 200 ms sin cambios.
- `take:mix` → `setMix` y se actualiza la toma cargada. Toma nueva: `latencyMs` = `defaultLatencyMs`, que el panel envía en `take:start`.
- `take:ready` lleva `voiceGain`, `trackGain` y `latencyMs`.

## Paso 5 — Página de descarga

- `mezcla` y `mezcla-mp3`: decodificar → primera pasada `peakOf` → factor → segunda pasada `mixRange` por tramos → codificador (Opus/.webm o MP3 192 kb/s).
- `mezcla-mp3`: `import("@mediabunny/mp3-encoder")` solo en este formato.
- Se retira la rama de prueba del Paso 1.

## Paso 6 — Panel

- `MixControls.tsx` (nuevo, `full-only`), bajo el reproductor:
  - Voz y Karaoke: `<input type="range">` con `<label>`, valor visible, `aria-valuetext` («120 %») y botón de silenciar (`aria-pressed`). Por encima de 100 %, la etiqueta en ámbar.
  - Sincronía: deslizador, −5 / +5, «Restablecer» y «Usar en las próximas tomas» (aviso breve de confirmación en `role="status"`).
  - En caliente → `playback:mix`; al soltar (`change`) o tras 500 ms → `take:mix` (si la toma está guardada).
- En vista reducida queda solo el botón de silenciar el karaoke junto al reproductor.
- Se elimina la casilla «Solo mi voz».
- `TakesList`: menú de descarga con «Mezcla (.webm)», «Mezcla (MP3)», «Solo mi voz» y «Pistas separadas (.zip)».

## Paso 7 — Licencias, documentación y verificación

- `extension/THIRD_PARTY_LICENSES.md`: Mediabunny y `@mediabunny/mp3-encoder` (MPL-2.0), LAME (LGPL-2.0) con enlace a su código fuente, fflate (MIT), React y lucide (MIT/ISC).
- Versión `0.4.0`. README, ficha de la tienda, PLAN, REGISTRO_AGENTES (fila T7).
- `npm run check` (extensión y raíz) y prueba de humo en Chrome automático: faders en caliente (ganancia del nodo), silencio, sincronía (retardos de arranque), persistencia tras cerrar y reabrir, toma antigua con valores por defecto, «Usar en las próximas tomas», descargas `.webm` y `.mp3` con `ffprobe` (duración y que el pico no pase de 0 dB con faders al 150 %).
- Tu prueba manual: una toma real con la Focusrite, ajustar voz/karaoke y la sincronía de oído, y escuchar el MP3 en el móvil.
- Commits en `feat/spec-05-mezcla-latencia`; subo la rama y abro la PR; tú mergeas.
