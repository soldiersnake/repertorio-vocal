# SPEC-02-impl — Extensión: esqueleto, panel «Estudio» y prueba de entrada de audio

> Implementa [SPEC-02](./SPEC-02-extension-estudio.md) · Rama: `feat/spec-02-extension-estudio` (sale de `main` con SPEC-01 ya mergeado) · Tarea del orquestador: **T4** · Estado: **aprobado (15-12-2026)**

Decisiones abiertas de SPEC-02 resueltas al aprobarlo: botón **dentro de los controles** del reproductor con flotante como respaldo; confirmación de auriculares **por sesión del navegador**.

Orden pensado para validar pronto lo arriesgado (permiso del micro y offscreen) antes de pulir la interfaz.

---

## Paso 0 — Preparar la raíz del repo

- `tsconfig.json`: `"exclude": ["node_modules", "extension"]`.
- `eslint.config.mjs`: añadir `"extension/**"` a `ignores`.
- `vitest.config.mts` ya incluye solo `src/**`: sin cambios.
- `.gitignore`: `extension/.output/`, `extension/.wxt/`, `extension/node_modules/`.
- Comprobar que `npm run check` de la raíz sigue en verde.

## Paso 1 — Proyecto WXT

```bash
cd extension
npm init -y
npm i react react-dom lucide-react @fontsource-variable/instrument-sans @fontsource/ibm-plex-mono
npm i -D wxt @wxt-dev/module-react typescript @types/react @types/react-dom @types/chrome \
        vitest eslint typescript-eslint
```

Versiones exactas: las que instale npm en ese momento, verificadas contra la doc de WXT (Context7) antes de escribir la config.

`extension/package.json` → scripts:

| Script | Comando |
|---|---|
| `dev` | `wxt` (abre Chrome con la extensión cargada y recarga en caliente) |
| `build` | `wxt build` |
| `zip` | `wxt zip` |
| `typecheck` | `wxt prepare && tsc --noEmit` |
| `lint` | `eslint . --max-warnings=0` |
| `test` | `vitest run` |
| `check` | `npm run typecheck && npm run lint && npm test && npm run build` |
| `postinstall` | `wxt prepare` |

`extension/wxt.config.ts`:

```ts
import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Repertorio Vocal — Estudio",
    description: "Graba tu voz mientras ensayas con un karaoke de YouTube.",
    permissions: ["offscreen", "storage"],
    host_permissions: ["https://www.youtube.com/*"],
  },
});
```

`tsconfig.json` de la extensión extiende `./.wxt/tsconfig.json` con `strict: true`.

**Hito:** `npm run build` genera `.output/chrome-mv3` y se carga en Chrome sin errores (todavía vacía).

## Paso 2 — Lógica pura `extension/lib/` (con tests)

| Archivo | Exporta | Tests |
|---|---|---|
| `audio-level.ts` | `rms(samples: Float32Array): number`; `toDbfs(rms: number): number` (−∞ → `-Infinity`, clamp a 0); `meterLevel(dbfs: number): number` (−60 dB → 0, 0 dB → 1, lineal en dB); `levelHint(state): "sin-senal" \| "saturando" \| null` según §4.4 (3 s sin señal = nivel < −60 dBFS sostenido; saturación = pico ≥ −1 dBFS) | silencio, seno a −6 dBFS, saturación, transición a «sin señal» tras 3 s |
| `devices.ts` | `pickDevice(saved, available)` → `{ device, notice }` con las 3 reglas de §4.6 | ID igual; ID cambiado pero misma etiqueta; desconectado → predeterminada + aviso; lista vacía |
| `messages.ts` | unión discriminada `StudioMessage` + `isStudioMessage(x): x is StudioMessage`; `micErrorMessage(name: string): string` | guardas con objetos válidos e inválidos; cada error de `getUserMedia` → su texto |
| `youtube-page.ts` | `isWatchPage(url: URL)`; `videoIdFromUrl(url: URL)` (reusa la misma lógica que `src/lib/youtube.ts`, copiada: la extensión no importa de la web) | `/watch?v=`, `/shorts/` (no es watch), home, resultados |
| `base64.ts` | `arrayBufferToBase64`, `base64ToBlob(b64, mime)` | ida y vuelta |

**Por qué base64:** los mensajes de `chrome.runtime` se serializan como JSON; un `ArrayBuffer` no llega. La prueba de 5 s en Opus ronda 40–60 KB, así que en base64 es asumible.

Mensajes (`messages.ts`):

```ts
type StudioMessage =
  | { type: "studio:open" }                                   // panel → background
  | { type: "studio:close" }                                  // panel → background
  | { type: "mic:devices"; devices: AudioInput[]; selectedId: string | null; notice: string | null }
  | { type: "mic:select"; deviceId: string }                  // panel → offscreen
  | { type: "mic:level"; rms: number; peak: number }          // offscreen → panel (~20/s)
  | { type: "mic:test:start" }                                // panel → offscreen
  | { type: "mic:test:result"; base64: string; mimeType: string }
  | { type: "mic:error"; message: string }
  | { type: "mic:permission-needed" };

type AudioInput = { deviceId: string; label: string };
```

Cada mensaje lleva además `target: "background" | "offscreen" | "content"` para que cada contexto ignore lo que no es suyo.

## Paso 3 — Permiso del micrófono `entrypoints/permiso/`

- `index.html` + `main.tsx`: página con el texto «Repertorio Vocal necesita acceso a tu micrófono para grabarte mientras ensayas. El audio se queda en tu ordenador.» y un botón «Permitir micrófono».
- Al pulsar: `navigator.mediaDevices.getUserMedia({ audio: true })` → detener las pistas en seguida → mensaje «Listo, ya puedes cerrar esta pestaña y volver a YouTube.» Si lo deniega: explicar cómo reactivarlo (icono del candado → Micrófono → Permitir).
- Se abre desde el panel con `browser.tabs.create({ url: browser.runtime.getURL("/permiso.html") })` vía background (el content script no puede abrir páginas de la extensión directamente en todos los casos).

**Hito:** permiso concedido a `chrome-extension://<id>` y visible en `chrome://settings/content/microphone`.

## Paso 4 — Documento offscreen `entrypoints/offscreen/`

- `index.html` + `main.ts` (sin React).
- Estado interno: `stream`, `audioContext`, `analyser`, `rafId`.
- Al recibir `mic:select`:
  1. parar el stream anterior;
  2. `getUserMedia` con las restricciones de SPEC-02 §4.5 (`deviceId: { exact }`, `echoCancellation`/`noiseSuppression`/`autoGainControl` en `false`, `channelCount: 1`);
  3. `AudioContext` → `MediaStreamSource` → `AnalyserNode` (fftSize 2048); **no** se conecta a `destination` (no se reproduce lo que entra);
  4. bucle con `setInterval(50 ms)` (no `requestAnimationFrame`: el offscreen no tiene pantalla) que calcula RMS y pico con `lib/audio-level` y envía `mic:level`.
- Al arrancar: `enumerateDevices()`; si las etiquetas vienen vacías ⇒ no hay permiso ⇒ `mic:permission-needed`. Si no, `pickDevice` con lo guardado en `storage.local` y responde `mic:devices`.
- `mic:test:start`: `MediaRecorder` sobre el mismo stream (`audio/webm;codecs=opus` si `isTypeSupported`), 5 s, `onstop` → base64 → `mic:test:result`.
- Errores de `getUserMedia` → `mic:error` con `micErrorMessage(err.name)`.
- `navigator.mediaDevices.ondevicechange` → reenviar `mic:devices`.

## Paso 5 — Background `entrypoints/background.ts`

```ts
export default defineBackground(() => {
  // Permite que el content script lea/escriba storage.session (por defecto solo contextos de la extensión).
  browser.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });
  // …enrutado
});
```

- `studio:open` (desde una pestaña): guardar `tabId` activo del estudio; asegurar el offscreen:
  ```ts
  const exists = (await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] })).length > 0;
  if (!exists) await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: "Medir y grabar la entrada de audio elegida por el usuario.",
  });
  ```
  Proteger con una promesa en curso para no crearlo dos veces si llegan dos `studio:open` seguidos.
- `studio:close` o pestaña del estudio cerrada (`tabs.onRemoved`) o navegación fuera de `/watch`: `chrome.offscreen.closeDocument()` → se libera el micro y se apaga el indicador.
- Mensajes `target: "content"` que llegan del offscreen → `browser.tabs.sendMessage(tabIdEstudio, msg)`.
- Mensajes `target: "offscreen"` del panel → `browser.runtime.sendMessage(msg)`.
- `permiso:abrir` → `tabs.create` de `permiso.html`.
- Solo un estudio abierto a la vez: si se abre en otra pestaña, la anterior recibe `studio:close`.

## Paso 6 — Content script `entrypoints/youtube.content/`

`index.tsx`:

```ts
export default defineContentScript({
  matches: ["https://www.youtube.com/*"],
  cssInjectionMode: "ui",
  async main(ctx) { /* montar botón + panel */ },
});
```

- **Botón** (`StudioButton.tsx`): UI en Shadow DOM con `createShadowRootUi`, `position: "inline"`, `anchor: ".ytp-right-controls"`, `append: "first"`. Si el anchor no existe tras 3 s, se monta con `position: "overlay"` sobre `#movie_player` (respaldo flotante).
- **SPA:** escuchar `yt-navigate-finish` en `window` y `ctx.addEventListener` para limpiar; en cada navegación: si `isWatchPage` → asegurar botón montado (sin duplicar); si no → desmontar botón y panel (`studio:close`).
- **Panel** (`StudioPanel.tsx`): otra UI en Shadow DOM con `position: "modal"` o `overlay` fijada a la derecha, 320 px, `z-index` por encima del reproductor; foco al título al abrir y devuelto al botón al cerrar; `Esc` cierra; **no** se capturan atajos de YouTube fuera del panel (`stopPropagation` solo en eventos de teclado nacidos dentro del panel).
- Componentes del panel (React, sin librería de UI):
  - `PermissionNotice` — texto + «Dar permiso».
  - `InputSelect` — `<label>` + `<select>` + botón «Actualizar» (icono `RefreshCw`).
  - `LevelMeter` — barra `role="meter"` con `aria-valuemin=0 aria-valuemax=1 aria-valuenow`, marca de pico con caída de 1.5 dB por tick; texto de `levelHint` en una región `aria-live="polite"`.
  - `HeadphonesCheck` — casilla + explicación; lee/escribe `storage.session` clave `headphonesConfirmed`.
  - `MicTest` — botón (deshabilitado sin auriculares) → «Grabando… 5, 4, 3…» → `<audio controls>` con `URL.createObjectURL(base64ToBlob(...))`; revocar la URL al desmontar.
- **Estilos:** `style.css` importa `assets/tokens.css` y las fuentes; reglas a mano con las variables (`var(--surface)`, `var(--brass)`…), radio `var(--radius)`, foco `2px solid var(--brass)` con `outline-offset: 2px`, objetivos ≥ 44 px, cifras tabulares en el medidor.

## Paso 7 — Calidad

- `extension/eslint.config.mjs` con `typescript-eslint` estricto + reglas de hooks de React.
- `npm run check` en `extension/` en verde y `npm run check` en la raíz en verde.
- README raíz: sección «Extensión» con los pasos de SPEC-02 §9.
- Testing añade la sección «Extensión» a `docs/DIRECTRICES.md` (permisos mínimos, audio solo en offscreen, nada de audio a red) y revisa contra ella.

## Paso 8 — Prueba manual (la haces tú)

Lista de SPEC-02 §7, en Chrome y en Brave, con la Focusrite + auriculares y con otra entrada (micro del portátil o auriculares con micro).

Commit sugerido:

```
feat(T4): extensión Estudio — panel en YouTube, entrada de audio y prueba de micrófono (SPEC-02)
```

## Riesgos de la implementación

| Riesgo | Cómo se cubre |
|---|---|
| `.ytp-right-controls` cambia o no existe aún al cargar | Espera de 3 s + respaldo flotante (Paso 6) |
| `storage.session` inaccesible desde el content script | `setAccessLevel` en el background (Paso 5) |
| Mensajes con binarios no llegan | base64 (Paso 2) |
| Brave bloquea algo de la extensión con Shields | Probar en Brave como criterio de aceptación; si Shields interfiere, documentarlo en el README |
| El offscreen se queda abierto y el micro encendido | Cierre en `studio:close`, `tabs.onRemoved` y navegación fuera de `/watch` |
| `getContexts` requiere Chrome ≥ 116 | Aceptable (Chrome y Brave actuales); se documenta la versión mínima en el manifest (`minimum_chrome_version: "116"`) |
