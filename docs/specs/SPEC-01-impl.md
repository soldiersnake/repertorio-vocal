# SPEC-01-impl — Enlace de YouTube en la pieza

> Implementa [SPEC-01](./SPEC-01-enlace-youtube.md) · Rama: `feat/spec-01-enlace-youtube` · Tarea del orquestador: **T3** · Estado: **pendiente de aprobación**

Orden pensado para que cada paso deje `npm run check` en verde: primero lo puro y testeable, luego datos, luego UI.

---

## Paso 1 — Migración

**Nuevo:** `supabase/migrations/0002_youtube_video_id.sql`, con el SQL de SPEC-01 §3.1 tal cual.

No se edita `0001_init.sql` (D-11).

---

## Paso 2 — Dominio `src/lib/youtube.ts`

```ts
/** Formato de un ID de video de YouTube. */
export const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const WATCH_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const SHORT_HOST = "youtu.be";
/** Rutas de youtube.com cuyo segundo segmento es el ID: /shorts/<id>, /embed/<id>, /live/<id>. */
const PATH_PREFIXES = new Set(["shorts", "embed", "live"]);

const asVideoId = (value: string | null | undefined): string | null =>
  value && YOUTUBE_VIDEO_ID_PATTERN.test(value) ? value : null;

/** Extrae el ID de 11 caracteres de un enlace de YouTube (o de un ID suelto). `null` si no es un video. */
export function parseYouTubeVideoId(input: string): string | null {
  const text = input.trim();
  if (text === "") return null;
  if (YOUTUBE_VIDEO_ID_PATTERN.test(text)) return text;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === SHORT_HOST) return asVideoId(segments[0]);
  if (!WATCH_HOSTS.has(host)) return null;
  if (segments[0] === "watch") return asVideoId(url.searchParams.get("v"));
  if (segments[0] && PATH_PREFIXES.has(segments[0])) return asVideoId(segments[1]);
  return null;
}

/** Enlace canónico para abrir el video. */
export function youTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}
```

**Nuevo:** `src/lib/youtube.test.ts`, con un `it.each` sobre **todas** las filas de la tabla de SPEC-01 §3.2, más:
- `" https://youtu.be/dQw4w9WgXcQ "` con espacios → ID;
- `"YOUTUBE.COM/watch?v=dQw4w9WgXcQ"` (host en mayúsculas, sin esquema) → ID;
- `"javascript:alert(1)"` → `null`;
- `youTubeWatchUrl("dQw4w9WgXcQ")` → URL exacta.

---

## Paso 3 — Tipos (`src/lib/types.ts`)

- En `Piece`: `youtube_video_id: string | null;` (después de `notes`).
- En `PIECE_FIELDS`: añadir `"youtube_video_id"` **antes de** `"notes"`, para que el foco al primer error siga el orden visual del formulario.

**Arrastre:** el fixture `PIECE` de `src/components/PieceForm.test.tsx` gana `youtube_video_id: null` (si no, falla el typecheck).

---

## Paso 4 — Validación (`src/lib/validation.ts`)

Mensaje en una constante exportada, porque la reutiliza el test:

```ts
export const YOUTUBE_URL_ERROR =
  "Pega un enlace de un video de YouTube, por ejemplo https://youtu.be/… o https://www.youtube.com/watch?v=…";

const youtubeVideoIdField = z.preprocess(
  blankToNull,
  z
    .string()
    .max(200, { error: YOUTUBE_URL_ERROR })
    .transform((value, ctx) => {
      const id = parseYouTubeVideoId(value);
      if (!id) {
        ctx.issues.push({ code: "custom", message: YOUTUBE_URL_ERROR, input: value });
        return z.NEVER;
      }
      return id;
    })
    .nullable(),
);
```

- `pieceSchema` gana `youtube_video_id: youtubeVideoIdField`.
- Texto del compositor (SPEC-01 §3.7): `"Escribe el compositor."` → `"Escribe el compositor o artista."`.
  - Ajustar `validation.test.ts:103` y `PieceForm.test.tsx:94`.

**Tests nuevos en `validation.test.ts`:**
1. Campo ausente o `""` → `youtube_video_id === null`.
2. `"https://youtu.be/dQw4w9WgXcQ?si=x"` → `"dQw4w9WgXcQ"`.
3. `"https://vimeo.com/1"` → error en `youtube_video_id` con `YOUTUBE_URL_ERROR`.

> Comprobación antes de cerrar el paso: la sintaxis de `ctx.issues.push` / `z.NEVER` en Zod 4 se verifica contra la doc de la versión instalada (`zod ^4.6`). Si difiere, se usa `.refine` + `.transform` con el mismo resultado observable.

---

## Paso 5 — Server Actions (`src/app/(app)/repertorio/actions.ts`)

Constantes y ayudante nuevos:

```ts
const UNIQUE_VIOLATION = "23505";
const DUPLICATE_VIDEO_ERROR = "Este video ya está asociado a otra pieza de tu repertorio.";

/** Estado de formulario cuando el video ya está en otra pieza; intenta nombrarla. */
async function duplicateVideoState(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  videoId: string,
  values: PieceFormValues,
): Promise<PieceFormState> {
  let message = DUPLICATE_VIDEO_ERROR;
  try {
    const { data } = await supabase
      .from("pieces")
      .select("title")
      .eq("user_id", userId)
      .eq("youtube_video_id", videoId)
      .maybeSingle<{ title: string }>();
    if (data) message = `Este video ya está asociado a otra pieza de tu repertorio: «${data.title}».`;
  } catch {
    // Sin título: se queda el mensaje genérico.
  }
  return { fieldErrors: { youtube_video_id: message }, values };
}
```

En `createPiece` y `updatePiece`, justo donde hoy se hace `if (error) return { error: SAVE_PIECE_ERROR, values };`:

```ts
if (error?.code === UNIQUE_VIOLATION && parsed.data.youtube_video_id) {
  return duplicateVideoState(supabase, user.id, parsed.data.youtube_video_id, values);
}
if (error) return { error: SAVE_PIECE_ERROR, values };
```

- `return` dentro del `try` existente; `redirect` sigue fuera del `try` (no se toca el patrón actual).
- D-12 se mantiene: sesión, zod y mensaje legible.

---

## Paso 6 — Formulario (`src/components/PieceForm.tsx`)

- `initialValues(piece)` gana:
  `youtube_video_id: piece.youtube_video_id ? youTubeWatchUrl(piece.youtube_video_id) : ""`.
- Etiqueta `Compositor` → `Compositor / artista`.
- Campo nuevo, justo antes del `TextAreaField` de notas:

```tsx
<TextField
  {...field("youtube_video_id")}
  label="Enlace de YouTube"
  hint="El karaoke o la versión con la que ensayas."
  inputMode="url"
  autoComplete="off"
  autoCapitalize="none"
  spellCheck={false}
  maxLength={200}
/>
```

**Tests en `PieceForm.test.tsx`:**
1. Escribir `"https://vimeo.com/1"` y enviar → el campo «Enlace de YouTube» tiene descripción accesible `YOUTUBE_URL_ERROR` y recibe el foco si es el primer error.
2. Renderizar con `piece={{ ...PIECE, youtube_video_id: "dQw4w9WgXcQ" }}` → el campo vale `https://www.youtube.com/watch?v=dQw4w9WgXcQ`.
3. Actualizar los selectores `/^Compositor/` (siguen valiendo con «Compositor / artista»).

---

## Paso 7 — Ficha de la pieza (`src/app/(app)/repertorio/[id]/page.tsx`)

En `<div className="flex flex-wrap items-start gap-3">`, **antes** del enlace «Editar pieza»:

```tsx
{piece.youtube_video_id ? (
  <a
    href={youTubeWatchUrl(piece.youtube_video_id)}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex h-11 items-center gap-2 rounded-ui bg-brass px-4 text-body font-semibold text-brass-ink no-underline transition-colors hover:bg-brass/90"
  >
    <Play aria-hidden size={18} strokeWidth={1.75} />
    Practicar en YouTube
    <span className="sr-only"> (se abre en una pestaña nueva)</span>
  </a>
) : null}
```

Las clases son las mismas del botón «Guardar pieza» (tokens `brass` / `brass-ink`, D-40).

Debajo de la fila de botones, solo si **no** hay video:

```tsx
<p className="text-small text-fg-muted">
  Añade el enlace de YouTube desde «Editar pieza» para practicar con él.
</p>
```

Imports: `Play` de `lucide-react` y `youTubeWatchUrl` de `@/lib/youtube`.

---

## Paso 8 — Producto

`PRODUCT.md`, sección «Para quién»: añadir la línea
«También sirve a quien ensaya repertorio popular con karaoke de YouTube.»

---

## Paso 9 — Cierre

1. `npm run check` en verde.
2. Testing revisa contra `docs/DIRECTRICES.md` (incluida D-05 `npx impeccable detect src`).
3. Fila T3 en `docs/REGISTRO_AGENTES.md` con el número de vueltas.
4. Commit sugerido (lo haces tú):
   ```
   feat(T3): enlace de YouTube en la pieza (SPEC-01)
   ```
5. Pasos manuales: aplicar `0002` en Supabase **antes** del deploy de Vercel; PR desde GitHub.

## Riesgos de la implementación

| Riesgo | Cómo se cubre |
|---|---|
| API de issues/transform distinta en Zod 4.6 | Verificar contra la doc al hacer el Paso 4; alternativa `.refine` + `.transform` |
| `select("*")` en producción antes de aplicar `0002` | No falla (la columna simplemente no viene), pero guardar sí; por eso la migración va antes del deploy |
| El título de la otra pieza contiene comillas | Se renderiza como texto (D-14), sin riesgo de inyección |
