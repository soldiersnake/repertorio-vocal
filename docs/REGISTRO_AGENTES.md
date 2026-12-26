# Registro de agentes

| # | Tarea | Vueltas Develop↔Testing | Resultado |
|---|---|---|---|
| 1 | T1 — Base, tokens de diseño y autenticación | 1 (aprobada a la primera; Testing añadió excepción D-12a para signIn/signUp) | APROBADO |
| 2 | T2 — Repertorio, regla de tesitura y registro de ensayos | 2 (1º RECHAZADO: D-31 error de validación en campo equivocado, D-33 texto «Editar»; 2º APROBADO) | APROBADO |
| 3 | T3 — Enlace de YouTube en la pieza (SPEC-01) | 1 (implementado sin subagentes; `npm run check` e `impeccable detect` en verde, revisión manual contra DIRECTRICES) | APROBADO |
| 4 | T4 — Extensión Estudio: panel en YouTube, entrada de audio y prueba de micrófono (SPEC-02) | 1 (implementado sin subagentes; check de extensión y raíz en verde + prueba de humo en Chrome real con micrófono falso) | APROBADO |
| 5 | T5 — Grabar toma: captura del karaoke, salida elegible, voz y pista por separado, «Solo mi voz», aviso Bluetooth (SPEC-03) | 1 (implementado sin subagentes; paso 1 validado por Mariano en Chrome real: el permiso de captura persiste en la pestaña entre videos; check en verde + prueba de humo con captura falsa) | APROBADO (pendiente prueba manual con Focusrite) |
| 6 | T6 — Guardar tomas, lista por canción, descargar (mezcla/voz/zip) y caducidad de 30 días (SPEC-04) | 1 (implementado sin subagentes; paso 1 validado por Mariano en Chrome real: la descarga desde una pestaña de la extensión en segundo plano funciona sin el permiso `downloads`; 82 tests + prueba de humo completa con captura falsa) | APROBADO (pendiente prueba manual con Focusrite) |
| 7 | T7 — Mezcla por pista (0–150 % con silencio), sincronía de la voz ±300 ms guardada en la toma y por defecto, descarga MP3 y normalización de pico (SPEC-05) | 1 (implementado sin subagentes; paso 1 validado con MP3 real en Chrome automático; 100 tests + prueba de humo: faders, silencio, sincronía en caliente, persistencia, sincronía por defecto, vista reducida, descargas .webm y .mp3 con pico ≤ 0 dB a 150 %/150 %) | APROBADO (pendiente prueba manual con Focusrite y MP3 en el móvil) |
