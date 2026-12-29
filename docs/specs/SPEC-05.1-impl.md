# SPEC-05.1 — Implementación

1. **Lógica pura**: `LATENCY_MIN/MAX` = ±500. Nuevo `lib/seek.ts` con `seekBy` y `clampPosition` (límites y pasos, con tests). Nuevo `measuredLatencyMs(outputS, baseS, inputS)` en `mix-settings.ts`, que devuelve un valor negativo redondeado a 5 ms y acotado.
2. **Mensajes**:
   - `playback:play` admite `fromMs` (opcional) y se añaden `playback:seek {positionMs}` y `playback:pause`, que responde con `playback:paused {source, positionMs}`.
   - `take:start` incluye `useDefaultLatency`.
   - `ReadyTake` incluye `measuredLatencyMs`.
3. **Almacén**: `StoredTake.measuredLatencyMs`, con 0 en los registros antiguos.
4. **Offscreen**:
   - `play(source, offset)` ya existía. Se añaden `seek` (reinicia en el nuevo punto sin avisar de fin) y `pause` (detiene sin avisar de fin y devuelve la posición).
   - Al empezar la toma se mide `playbackContext.outputLatency + baseLatency` y `micTrack.getSettings().latency`.
5. **Panel**:
   - `PlaybackControls` con modo `seekable`: deslizador (`input type=range`), ▶/⏸, ±5 s y teclado. `MicTest` sigue igual.
   - `TakeSection` lleva la posición y la pausa.
   - `MixControls` muestra el retraso medido y el botón «Usar el medido».
6. **Cierre**: versión 0.4.1, README, REGISTRO (T8), `npm run check` y prueba de humo (saltos, pausa/reanudar, teclado, retraso medido), y PR.
