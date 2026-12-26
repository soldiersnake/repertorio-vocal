# SPEC-05 — Extensión: volumen por pista, ajuste de sincronía y descarga en MP3

> Fase **F1** del [plan de grabación](../PLAN_GRABACION_KARAOKE.md) · Estado: **aprobado (26-12-2026)** · Rama propuesta: `feat/spec-05-mezcla-latencia` · Tarea del orquestador: **T7** · Versión de la extensión: **0.4.0**

## 1. Objetivo

Escuchar y descargar cada toma **con la mezcla a tu gusto**:

- **Volumen de cada pista** (voz y karaoke), en caliente mientras suena (D4).
- **Ajuste de sincronía**: si tu voz suena un poco adelantada o atrasada respecto al karaoke, la corriges en milisegundos y queda guardado en la toma (plan, SPEC-05).
- **Descarga de la mezcla en MP3**, para reproductores y móviles que no abren `.webm`.

La mezcla y el ajuste se guardan **en cada toma** y se aplican al escucharla y al descargar la mezcla. Las pistas originales no se tocan nunca.

## 2. Historias de usuario

1. Mientras escucho una toma, subo mi voz y bajo el karaoke para oír mejor la afinación.
2. Silencio el karaoke con un botón para escuchar solo mi voz (sustituye a la casilla «Solo mi voz»).
3. Noto que mi voz entra un poco tarde: la adelanto unos milisegundos hasta que encaja, sin dejar de escuchar.
4. Si el desfase es siempre el mismo con mi equipo, pulso «Usar en las próximas tomas» y no tengo que corregirlo cada vez.
5. Descargo la mezcla tal como la escucho, en `.webm` o en **MP3**.
6. Al volver a abrir la toma otro día, conserva mi mezcla y mi ajuste.

## 3. Decisiones

| # | Decisión | Por qué |
|---|---|---|
| M1 | Dos **faders** (voz y karaoke) de **0 % a 150 %**, por defecto 100 %, en pasos de 5 %. Cada uno con botón de **silenciar**. | 150 % permite levantar una voz grabada baja; el silencio rápido cubre el «solo mi voz» y el «solo karaoke». |
| M2 | La casilla «Solo mi voz» se sustituye por el **silencio del karaoke**. | Hacen lo mismo; un solo control. |
| M3 | **Sincronía de la voz**: de **−300 a +300 ms** en pasos de 5 ms, con botones −5 / +5 y «Restablecer». Valor positivo = la voz suena **más tarde**; negativo = **antes**. | Cubre la latencia típica de interfaces y auriculares con cable (5–50 ms) y deja margen para Bluetooth. |
| M4 | Mezcla y sincronía se **guardan en la toma** al soltar el control (sin botón Guardar). | Igual que el resto del Estudio: ensayar sin fricción. |
| M5 | **«Usar en las próximas tomas»**: guarda la sincronía actual como **ajuste por defecto** (`storage.local`), que se aplica a cada toma nueva al grabarla. | El desfase depende del equipo, no de la canción; se corrige una vez. |
| M6 | Descarga **«Mezcla (MP3)»** a 192 kb/s estéreo con el codificador MP3 oficial de Mediabunny (`@mediabunny/mp3-encoder`, basado en LAME). Se carga **solo en la página de descarga** y solo al pedir MP3. | MP3 lo abre cualquier reproductor; no engorda el panel. |
| M7 | La descarga de la mezcla (`.webm` y MP3) aplica volúmenes y sincronía, y **evita la saturación**: si la suma pasa de 0 dB, se baja todo lo justo (normalización de pico en dos pasadas). | Con faders por encima de 100 % la mezcla podría saturar. |
| M8 | **Vista reducida**: sin faders ni sincronía; solo el reproductor y el silencio del karaoke. | Lo esencial mientras grabas; los ajustes finos, en la vista ampliada. |

## 4. Modelo de datos

`StoredTake` (IndexedDB, misma versión 1; los registros sin estos campos se leen con los valores por defecto):

```ts
voiceGain: number;   // 0–1.5, por defecto 1
trackGain: number;   // 0–1.5, por defecto 1
latencyMs: number;   // −300–300, ya existía (siempre 0 hasta ahora)
```

`storage.local`: `defaultLatencyMs` (M5), por defecto 0.

El `toma.json` de la descarga de pistas separadas incluye estos tres campos; los audios del .zip siguen siendo los originales.

## 5. Alcance

### 5.1 Reproductor (offscreen)
- Cada pista pasa por su propio `GainNode` (voz y karaoke); cambiar un fader ajusta la ganancia en caliente (con una rampa corta de 30 ms para que no haga clic).
- La sincronía se suma al retardo de la voz al arrancar la reproducción (si el resultado es negativo, se retrasa el karaoke en su lugar). Si cambia mientras suena, la reproducción **se reanuda en el mismo punto** con el nuevo ajuste (tras 200 ms sin cambios, para no reiniciar en cada paso).
- `take:ready` incluye `voiceGain`, `trackGain` y `latencyMs` de la toma para que el panel muestre sus valores.
- Al guardar una toma nueva se le aplica `latencyMs = defaultLatencyMs`.

### 5.2 Panel
- Bajo el reproductor, bloque **«Mezcla»** (solo en vista ampliada):
  - **Voz** y **Karaoke**: deslizador con el porcentaje («120 %») y botón de silenciar (icono de altavoz tachado cuando está en silencio).
  - **Sincronía de la voz**: deslizador con el valor («+25 ms · más tarde», «−10 ms · antes», «0 ms»), botones −5 / +5, «Restablecer» y «Usar en las próximas tomas» (con confirmación breve: «Las próximas tomas empezarán con +25 ms»).
- Mover un control → mensaje en caliente al offscreen; al soltarlo (o 500 ms sin cambios) → se guarda en la toma.
- Si la toma no se pudo guardar (solo en memoria), los controles funcionan pero no se guardan.
- Atajos de teclado: sin cambios.

### 5.3 Descargar (`descargar.html`)
- Menú de descarga: «Mezcla (.webm)», **«Mezcla (MP3)»**, «Solo mi voz», «Pistas separadas (.zip)».
- La mezcla aplica `voiceGain`, `trackGain` y `latencyMs`, con la normalización de pico de M7 (primera pasada: calcula el pico por tramos; segunda: codifica con la ganancia corregida).
- MP3: `registerMp3Encoder()` + `Mp3OutputFormat`, cargado con `import()` dinámico solo para este formato.
- Nombre de archivo: `… - 01 (25-12-26).mp3`.

### 5.4 Mensajes (`lib/messages.ts`)
- Al offscreen: `playback:mix { voiceGain, trackGain, latencyMs }` (en caliente) y `take:mix { id, voiceGain, trackGain, latencyMs }` (guardar).
- Se retira `playback:voice-only`; `take:ready` amplía `take` con los tres valores.
- Al background: `take:download` acepta el formato `"mezcla-mp3"`.

### 5.5 Lógica pura con tests (`lib/`)
- `mix-settings.ts`: límites y pasos de faders y sincronía, valores por defecto para registros antiguos, formato de etiquetas («120 %», «+25 ms · más tarde»), retardos finales de cada pista a partir de la sincronía (incluido el caso negativo).
- `mixdown.ts`: ganancias por pista, pico de la mezcla por tramos y factor de normalización; tests con señales sintéticas (la mezcla con ganancias da el resultado esperado; nunca supera 1 tras normalizar; la sincronía desplaza la voz las muestras exactas).
- `takes-db.ts`: guardar la mezcla de una toma; leer tomas antiguas sin esos campos.

### 5.6 Privacidad, licencias y documentación
- Sin permisos nuevos.
- `THIRD_PARTY_LICENSES.md` en `extension/`: Mediabunny y su extensión MP3 (MPL-2.0) y **LAME (LGPL)**, con enlace a su código fuente.
- README (mezcla, sincronía, MP3), ficha de la tienda (descripción), PLAN y REGISTRO_AGENTES.

## 6. Fuera de alcance
- **Calibración automática** de la latencia (medirla con un clic y el micrófono): con auriculares el micrófono no oye la salida, así que exigiría un montaje especial; se valora más adelante si el ajuste manual se queda corto.
- Efectos (reverberación, ecualizador, afinación) y edición (recortar la toma).
- Mezcla en tiempo real **mientras grabas** (volumen del karaoke en los auriculares): se valora aparte.
- Conexión con el repertorio de la web → F2 (SPEC-06/07).

## 7. Criterios de aceptación
- [ ] Los faders de voz y karaoke cambian el volumen en caliente, sin clics; silenciar el karaoke equivale al antiguo «Solo mi voz».
- [ ] La sincronía desplaza la voz de forma audible y la reproducción continúa en el mismo punto al cambiarla.
- [ ] Mezcla y sincronía se conservan al cerrar el panel y al volver a abrir la toma; las tomas grabadas antes de esta versión se abren con 100 % / 100 % / 0 ms.
- [ ] «Usar en las próximas tomas» hace que la siguiente toma grabada empiece con ese ajuste.
- [ ] La descarga de la mezcla (.webm y MP3) suena como el reproductor (volúmenes y sincronía) y no satura con los faders al 150 %; el MP3 se abre en VLC y en el móvil.
- [ ] En vista reducida solo aparecen el reproductor y el silencio del karaoke.
- [ ] `cd extension && npm run check` y `npm run check` de la raíz en verde, con los tests nuevos.

## 8. Riesgos
| Riesgo | Mitigación |
|---|---|
| El codificador MP3 (WebAssembly de LAME) pesa y tarda en cargar | Solo en la página de descarga y solo al elegir MP3; aviso «Preparando…» como hoy |
| Licencia LGPL de LAME | Aviso y enlace al código fuente en `THIRD_PARTY_LICENSES.md`; la librería se usa sin modificar |
| Reiniciar la reproducción al cambiar la sincronía suena brusco | Espera de 200 ms tras el último cambio y reanudación en el mismo punto |
| Faders por encima de 100 % saturan al escuchar | Etiqueta en ámbar por encima de 100 %; en la descarga, normalización de pico (M7) |
| Más controles hacen crecer el panel | Bloque «Mezcla» compacto (3 filas) y oculto en vista reducida |
