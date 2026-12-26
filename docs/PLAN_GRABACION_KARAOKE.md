# Plan — Grabación de tomas sobre karaoke de YouTube

> Estado: **aprobado en conversación (14-12-2026)**. Cada fase se baja a uno o más specs en `docs/specs/`; un spec se implementa en su propia rama solo después de aprobarlo.

## 1. Objetivo

Que el cantante pueda **ensayar con un karaoke de YouTube y grabarse**, con su voz y la pista en archivos separados que por defecto suenan juntos, y que Repertorio Vocal lleve el seguimiento (qué canciones, en qué punto están, cuántas tomas y cuándo fue el último ensayo).

Uso personal y para amigos, sin fines de lucro.

## 2. Arquitectura

```
┌──────────────────────────────┐          ┌───────────────────────────────────┐
│  WEB (Next.js + Supabase)    │          │  EXTENSIÓN (Chrome / Brave, MV3)  │
│  "cuaderno de ensayo"        │          │  "estudio de grabación"           │
│                              │          │                                   │
│  · piezas, estado, dificultad│  videoId │  · botón "Grabar toma" en YouTube │
│  · enlace de YouTube         │◄────────►│  · captura pestaña + micrófono    │
│  · nº de tomas, último ensayo│          │  · guarda voz + pista EN LOCAL    │
│  · registro de ensayos       │          │  · reproductor con 2 faders       │
└──────────────┬───────────────┘          └─────────────────┬─────────────────┘
               │ solo metadatos                             │ audio
               ▼                                            ▼
          Supabase (BD)                          Almacenamiento local del navegador
```

- **La llave entre ambos mundos es el `videoId` de YouTube** (11 caracteres). La web lo guarda en la pieza; la extensión lo lee de la URL del video que está sonando.
- **El audio nunca sale de la máquina del usuario.** En la BD solo hay metadatos (fecha, duración, pieza).

## 3. Decisiones tomadas

| # | Decisión | Motivo |
|---|---|---|
| D1 | La web hace el seguimiento; la extensión hace la grabación | La web no puede capturar el audio de otra pestaña sin pedir compartir pantalla cada vez |
| D2 | Voz y pista en **archivos separados**, grabados a la vez desde el mismo reloj | Quedan alineados por construcción; no se adivina por duración |
| D3 | Cada toma = carpeta con `voz.webm`, `pista.webm` y `toma.json` (videoId, inicio, ajuste de latencia, nota) | Como una sesión de DAW: el proyecto referencia pistas, no las mezcla |
| D4 | Reproducción con las dos pistas juntas por defecto y un fader por pista | Escucharse con o sin karaoke |
| D5 | Tomas ilimitadas por canción, guardadas en local (OPFS/IndexedDB de la extensión) + botón **Exportar** | Fluido para ensayar; sin coste de almacenamiento |
| D6 | **Nunca** se sube ni se comparte la pista. Si algún día se comparte algo, solo la voz | La pista es audio de terceros |
| D7 | En BD: nº de tomas y fecha de la última toma por pieza; "Último ensayo" = lo más reciente entre ensayos registrados y tomas | Lo pidió el usuario: repeticiones y última vez que se ensayó |
| D8 | Procesado del navegador desactivado al grabar (`echoCancellation`, `noiseSuppression`, `autoGainControl` = false) | Si no, Chrome trata la voz como una videollamada y estropea el timbre |
| D9 | Extensión con **WXT + React + TypeScript**, en la carpeta `extension/` de este mismo repo | Un solo repo; tipos y cliente de Supabase compartibles |
| D10 | **Cualquier entrada de audio** sirve: micrófono del portátil, USB, auriculares con micro o placa de audio (p. ej. Shure + Focusrite). Selector con todas las entradas (`enumerateDevices`), vúmetro para comprobar que llega señal y se recuerda la última elegida | La app no puede asumir el equipo de cada usuario |
| D12 | **Salida de audio elegible**: selector de salida (auriculares, altavoces, placa de audio…) junto al de entrada; el karaoke capturado, la prueba de micrófono y las tomas suenan por la salida elegida (`AudioContext.setSinkId` / `setSinkId` en el offscreen) y se recuerda la última | No todos tienen una placa de audio, ni la llevan siempre; cada uno escucha por lo que tenga |
| D11 | **Auriculares obligatorios** para grabar: antes de la primera toma de cada sesión se pide confirmar «Estoy usando auriculares», con la explicación de por qué | Sin auriculares el micrófono capta el karaoke que sale por los altavoces y la voz queda mezclada con el ambiente; el navegador no puede detectar de forma fiable si hay auriculares |

## 4. Fases

### F0 — Web: enlace de YouTube en la pieza
- **SPEC-01** · Campo "Enlace de YouTube" en la pieza, se guarda el `videoId`, botón "Practicar en YouTube".
- Hecho cuando: puedo pegar cualquier formato de enlace de YouTube, se normaliza, y desde la pieza abro el video.

### F1 — Extensión MVP (sin login, todo local)
- **SPEC-02** · Esqueleto WXT + botón "Grabar toma" inyectado en el reproductor de YouTube + selector de entrada de audio con vúmetro (D10) + confirmación de auriculares (D11).
- **SPEC-03** · Selector de **salida de audio** (D12) + icono de la barra de Chrome abre/cierra el panel del Estudio en la pestaña de YouTube (y, fuera de un video, explica dónde usarlo) + captura simultánea: pestaña (`chrome.tabCapture` → documento offscreen) + micrófono; devolver el audio de la pestaña a los auriculares; dos `MediaRecorder`.
- **SPEC-04** · Almacenamiento local de tomas (`toma.json` + 2 audios) y lista de tomas por video, **descargar** (mezcla, solo voz, pistas en .zip) y **caducidad de 30 días** salvo las marcadas con ★.
- **SPEC-05** · Fader por pista y ajuste fino de latencia (± ms) guardado en la toma; descarga en MP3 si hace falta.
- Hecho cuando: grabo 3 tomas de una canción, las vuelvo a escuchar alineadas y puedo bajar el karaoke para oírme solo.

### F2 — Conexión web ↔ extensión
- **SPEC-06** · Login de la extensión con la cuenta de Supabase (misma que la web). **Al publicarlo:** en la Chrome Web Store (Privacidad → Uso de datos) marcar «Información de identificación personal» (correo) e «Información de autenticación», y actualizar `extension/PRIVACIDAD.md`.
- **SPEC-07** · Tabla `takes` (solo metadatos) + la extensión reconoce la pieza por `videoId` ("Estás practicando: …") y registra cada toma; la web muestra nº de tomas y "Último ensayo" combinado (D7).
- Hecho cuando: grabo en YouTube y al abrir la pieza en la web veo la toma contada y la fecha actualizada.

### F3 — Mejoras (sin orden fijo)
- Forma de onda (wavesurfer.js) para saltar a la parte difícil.
- Calibración automática de latencia.
- Comparar dos tomas A/B.
- Guardar en una carpeta elegida por el usuario (File System Access API).
- Marcar la mejor toma.

## 5. Riesgos técnicos

| Riesgo | Mitigación |
|---|---|
| Al capturar la pestaña, Chrome la silencia para el usuario | Reenviar el stream capturado a la salida de audio (SPEC-03) |
| El service worker de MV3 no puede usar audio | Grabar en un documento offscreen (`reason: USER_MEDIA`) |
| Latencia de entrada/salida → voz corrida 50–150 ms | Ajuste manual en F1, calibración en F3; monitoreo directo de la Focusrite para cantar sin retardo |
| Publicidad de YouTube antes/durante el video | Empezar a grabar con el evento de reproducción del video, no con el clic; avisar si salta un anuncio |
| El usuario graba sin auriculares y la pista se cuela en la voz | Confirmación obligatoria (D11); en F3, aviso si la voz contiene mucho del karaoke (correlación entre pistas) |
| Perder tomas al desinstalar la extensión | Botón Exportar visible; aviso en la pantalla de tomas |

## 6. Preguntas abiertas

1. El producto nació para canto lírico (`composer` obligatorio). Para karaoke/pop, ¿renombrar la etiqueta a "Compositor / artista"? Se propone en SPEC-01 como cambio solo de texto.
2. ¿Publicar la extensión en Chrome Web Store (privada/no listada) o instalarla en modo desarrollador para ti y tus amigos? Se decide antes de F2.

## 7. Cómo se ejecuta cada spec

Spec aprobado → rama `feat/spec-XX-…` → Spec-impl → flujo del repo (Orquestador → Develop → Testing contra `docs/DIRECTRICES.md`) → registro en `docs/REGISTRO_AGENTES.md` → commit y PR del usuario.
