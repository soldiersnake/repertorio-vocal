# SPEC-02 — Extensión: esqueleto, panel «Estudio» en YouTube y prueba de entrada de audio

> Fase **F1** del [plan de grabación](../PLAN_GRABACION_KARAOKE.md) · Estado: **aprobado (14-12-2026)** · Rama propuesta: `feat/spec-02-extension-estudio` · Tarea del orquestador: **T4**

## 1. Objetivo

Crear la extensión de Chrome/Brave y dejar resuelto **todo lo que hay que tener listo antes de grabar**:

- la extensión se instala y aparece dentro de YouTube;
- el usuario elige **cualquier entrada de audio** y ve que llega señal (D10);
- confirma que **usa auriculares** (D11);
- puede hacer una **prueba de micrófono** (grabar 5 s y escucharse) para comprobar que la entrada y el nivel son correctos.

La captura del karaoke y las tomas reales llegan en SPEC-03; este spec deja la arquitectura (documento offscreen, mensajería) que SPEC-03 reutiliza.

## 2. Historias de usuario

1. Instalo la extensión en Chrome o Brave (modo desarrollador) y, al abrir un video de YouTube, veo un botón **«Estudio»** junto a los controles del reproductor.
2. La primera vez, la extensión me pide **permiso para el micrófono** con una explicación clara de para qué lo usa.
3. En el panel veo **todas mis entradas de audio** con su nombre (p. ej. «Focusrite USB», «Micrófono del portátil», «AirPods»), elijo una y un **vúmetro** se mueve cuando hablo o canto.
4. La extensión **recuerda la entrada** que elegí la próxima vez; si la desconecté, me lo dice y vuelve a la predeterminada.
5. Antes de la primera grabación de la sesión, el panel me pide confirmar **«Estoy usando auriculares»** y me explica por qué.
6. Pulso **«Probar micrófono»**: graba 5 segundos de mi voz y me los reproduce, para saber cómo suena y si el nivel es correcto.

## 3. Arquitectura

```
YouTube (pestaña)                      Extensión
┌─────────────────────────┐   mensajes   ┌──────────────────────────┐
│ content script          │◄────────────►│ background (service      │
│  · botón «Estudio»      │              │  worker): enruta mensajes│
│  · panel (Shadow DOM,   │              │  y crea el offscreen     │
│    React)               │              └────────────┬─────────────┘
└─────────────────────────┘                           │
                                                      ▼
                                        ┌──────────────────────────┐
                                        │ offscreen document       │
                                        │  · getUserMedia (micro)  │
                                        │  · AnalyserNode → nivel  │
                                        │  · MediaRecorder (prueba)│
                                        └──────────────────────────┘
        permiso.html (pestaña de la extensión, solo la 1ª vez: pide el micrófono)
```

**Por qué así:**

- **El audio no se procesa en la página de YouTube.** Si el content script pidiera el micro, el permiso quedaría a nombre de `youtube.com` y el audio viviría en una página ajena. En un documento *offscreen* de la extensión, el permiso es de la extensión y el audio no toca la página.
- **El service worker de MV3 no puede usar audio**, por eso existe el offscreen (motivo `USER_MEDIA`). SPEC-03 añade ahí la captura de la pestaña.
- **Un documento offscreen no puede mostrar el aviso de permiso.** Por eso la primera vez se abre `permiso.html`, una página de la extensión que pide el micro una sola vez; después el offscreen ya lo tiene concedido.
- **Shadow DOM** aísla el panel del CSS de YouTube (y al revés).

## 4. Alcance

### 4.1 Estructura y herramientas

- Carpeta nueva `extension/` en este repo, con su propio `package.json`.
- **WXT + React 19 + TypeScript estricto**, Manifest V3, objetivo Chrome (Brave usa la misma build).
- Estilos: CSS propio con los **mismos tokens** de `src/app/globals.css` (`--bg`, `--surface`, `--brass`, …) copiados en `extension/assets/tokens.css`. Tipografía Instrument Sans e IBM Plex Mono vía `@fontsource` (Gloock solo si aparece un título; aquí no hace falta).
- Tests con Vitest para la lógica pura.
- La raíz del repo **ignora** `extension/`: `tsconfig.json` (`exclude`), `eslint.config.mjs` (`ignores`) y Vitest (ya solo incluye `src/**`). Así `npm run check` de la web no cambia y Vercel sigue construyendo solo la web.

```
extension/
  package.json            # scripts: dev, build, zip, typecheck, lint, test, check
  wxt.config.ts           # manifest: nombre, permisos, host_permissions
  assets/tokens.css
  entrypoints/
    youtube.content/      # botón + panel (React en Shadow DOM)
    background.ts         # enrutado de mensajes, ciclo de vida del offscreen
    offscreen/            # página offscreen (audio)
    permiso/              # página de permiso del micrófono
  lib/                    # lógica pura + tests
    audio-level.ts        # RMS → nivel 0..1 y dBFS
    devices.ts            # elegir dispositivo guardado / fallback
    messages.ts           # tipos de mensajes y guardas
    youtube-page.ts       # ¿es /watch?, videoId de la URL
```

### 4.2 Manifest

| Campo | Valor |
|---|---|
| `name` | Repertorio Vocal — Estudio |
| `permissions` | `offscreen`, `storage` |
| `host_permissions` | `https://www.youtube.com/*` |
| content script `matches` | `https://www.youtube.com/*` |

Nada más (`tabCapture` entra en SPEC-03). Sin permisos de «leer todos los sitios».

### 4.3 Botón «Estudio» en YouTube

- Solo en páginas `/watch`. YouTube es una SPA: escuchar `yt-navigate-finish` (y, de respaldo, cambios de URL) para montar o desmontar el botón al cambiar de video sin recargar.
- Se inserta en la barra de controles del reproductor (`.ytp-right-controls`), a la izquierda de los iconos de YouTube. **Fallback:** si ese contenedor no existe (YouTube cambió su DOM), botón flotante abajo a la derecha del reproductor. Ningún otro selector de YouTube se usa en este spec.
- Icono `Mic` de lucide (o `Disc3`) + `aria-label="Abrir Estudio de Repertorio Vocal"`.
- Al pulsarlo se abre/cierra el **panel**.

### 4.4 Panel «Estudio»

Panel lateral de 320 px anclado a la derecha de la ventana, por encima de YouTube, cerrable con su botón y con `Esc`. Contenido, en este orden:

1. **Encabezado:** «Estudio» + botón cerrar.
2. **Entrada de audio:** `<select>` con todas las entradas (`enumerateDevices`, `kind === "audioinput"`), etiqueta «Entrada de audio». Botón pequeño «Actualizar» por si conectas algo con el panel abierto (además del evento `devicechange`).
3. **Vúmetro:** barra horizontal con el nivel actual (latón) y marca de pico que cae lentamente; texto de ayuda según el nivel:
   - sin señal durante 3 s → «No llega sonido. Revisa que la entrada correcta esté elegida y que el micrófono esté encendido.»
   - pico ≥ −1 dBFS → «Estás saturando: baja la ganancia de tu interfaz o aléjate un poco del micrófono.»
   - otro caso → sin texto.
4. **Auriculares:** casilla «Estoy usando auriculares» con la explicación debajo:
   «Sin auriculares, el micrófono capta el karaoke que sale por los altavoces y se mezcla con tu voz.»
   Se guarda en `storage.session` (dura hasta cerrar el navegador).
5. **Probar micrófono:** botón «Probar micrófono (5 s)» → cuenta atrás visible → reproduce la grabación en un `<audio controls>` dentro del panel. La prueba no se guarda (vive en memoria hasta cerrar el panel).
   Deshabilitado hasta que estén marcados los auriculares (así se aprende el hábito desde la primera prueba).
6. **Estado del permiso:** si falta el permiso, en lugar de 2–5 se muestra «Necesitamos acceso a tu micrófono para grabarte» + botón «Dar permiso», que abre `permiso.html`.

El vúmetro solo corre **mientras el panel está abierto**; al cerrarlo, el offscreen libera el micro (se apaga el indicador de grabación del navegador).

### 4.5 Captura en el documento offscreen

Restricciones de `getUserMedia` (D8):

```ts
{
  audio: {
    deviceId: { exact: deviceId },
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
  },
}
```

- Nivel: `AnalyserNode` (fftSize 2048) → RMS y pico → mensajes al panel a ~20 por segundo. Solo números, nunca audio.
- Prueba: `MediaRecorder` 5 s → `Blob` → se envía al panel como `ArrayBuffer` junto con su `mimeType`.

### 4.6 Elección y memoria del dispositivo (`lib/devices.ts`)

Se guarda en `storage.local` `{ deviceId, label }`. Al abrir el panel:

1. Si existe una entrada con ese `deviceId` → se usa.
2. Si no, pero hay una con la misma `label` → se usa (Chrome a veces cambia los IDs) y se actualiza lo guardado.
3. Si no → entrada predeterminada + aviso «No encontramos “<label>”. Usamos la entrada predeterminada.»

### 4.7 Mensajes (`lib/messages.ts`)

Tipos discriminados con guardas (sin `any`), p. ej. `studio:open`, `studio:close`, `mic:select`, `mic:level`, `mic:test:start`, `mic:test:result`, `mic:error`. Los errores de `getUserMedia` se traducen a textos legibles (`NotAllowedError` → permiso, `NotFoundError` → entrada desconectada, `NotReadableError` → «Otra aplicación está usando el micrófono»).

## 5. Directrices que aplican a la extensión

Las mismas de `docs/DIRECTRICES.md` que no son específicas de Next/Supabase: D-20 (sin `any`), D-22 (lógica pura en `lib/` con test), D-23, D-24, D-33 (español y vocabulario), D-40 (solo tokens), D-41 (contraste), D-42 (foco visible), D-43, D-44 (lucide). Al cerrar el spec, Testing añade a `DIRECTRICES.md` una sección **«Extensión»** con: permisos mínimos en el manifest, audio solo en offscreen, nada de audio enviado a red.

## 6. Fuera de alcance

- Capturar el audio de la pestaña de YouTube y grabar tomas (SPEC-03).
- Guardar tomas, reproductor con faders, latencia (SPEC-04/05).
- Login o conexión con Supabase (F2).
- Publicación en Chrome Web Store.
- Firefox / Safari.

## 7. Criterios de aceptación

- [ ] `cd extension && npm run build` genera la extensión; se carga con «Cargar descomprimida» en Chrome **y** en Brave sin errores en `chrome://extensions`.
- [ ] En un video de YouTube aparece el botón «Estudio»; al navegar a otro video sin recargar, sigue apareciendo una sola vez; fuera de `/watch` no aparece.
- [ ] Primera vez: el panel ofrece «Dar permiso», abre `permiso.html` y tras aceptar el panel muestra las entradas con su nombre.
- [ ] Probado con al menos **dos entradas distintas** (p. ej. Focusrite y micro del portátil): el vúmetro responde a la elegida y no a la otra.
- [ ] Al recargar YouTube se recuerda la entrada; si se desconecta, aparece el aviso y se usa la predeterminada.
- [ ] Sin auriculares marcados, «Probar micrófono» está deshabilitado; al marcarlos se habilita y la marca dura toda la sesión del navegador.
- [ ] La prueba de 5 s se oye sin efectos de llamada (sin supresión de ruido ni control de ganancia automático).
- [ ] Al cerrar el panel se apaga el indicador de micrófono del navegador.
- [ ] El panel no rompe la página de YouTube (controles, atajos de teclado y pantalla completa siguen funcionando) y se navega con teclado.
- [ ] `cd extension && npm run check` (typecheck + lint + test + build) en verde; `npm run check` de la raíz sigue en verde.

## 8. Archivos afectados

| Archivo | Cambio |
|---|---|
| `extension/**` | nuevo |
| `tsconfig.json`, `eslint.config.mjs` | excluir `extension/` |
| `README.md` | sección «Extensión»: instalar, `npm run dev`, cargar descomprimida |
| `docs/DIRECTRICES.md` | sección «Extensión» (al cerrar, la escribe Testing) |
| `docs/REGISTRO_AGENTES.md` | fila T4 |

## 9. Pasos manuales del usuario

1. `cd extension && npm install && npm run build`.
2. Chrome → `chrome://extensions` (Brave → `brave://extensions`) → activar «Modo desarrollador» → «Cargar descomprimida» → carpeta `extension/.output/chrome-mv3`.
3. Abrir un video de YouTube y seguir la lista de criterios de la §7 con tus auriculares y tu Focusrite, y con otra entrada.

## 10. Preguntas abiertas

1. **Ubicación del botón:** dentro de los controles del reproductor (más integrado, se oculta con ellos) o flotante siempre visible (más robusto si YouTube cambia). Propuesta: controles + flotante solo como respaldo.
2. **Duración de la marca de auriculares:** por sesión del navegador (propuesta) o pedirla antes de cada toma.
