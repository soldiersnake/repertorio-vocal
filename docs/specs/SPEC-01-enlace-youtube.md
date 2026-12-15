# SPEC-01 — Enlace de YouTube en la pieza

> Fase **F0** del [plan de grabación](../PLAN_GRABACION_KARAOKE.md) · Estado: **aprobado (14-12-2026)** · Rama propuesta: `feat/spec-01-enlace-youtube` · Tarea del orquestador: **T3**

## 1. Objetivo

Cada pieza puede tener un enlace al karaoke (o la versión) de YouTube con el que se ensaya. La web guarda solo el **`videoId`**, que será la llave con la que la extensión reconoce la pieza (F2). Desde la ficha de la pieza, un botón abre el video para practicar.

## 2. Historias de usuario

1. Como cantante, al crear o editar una pieza **pego el enlace de YouTube** tal cual lo copié (de la barra, de "Compartir", del móvil o de un Short) y se acepta.
2. Si pego algo que no es un video de YouTube, **veo un error claro bajo el campo** y no pierdo lo demás que escribí.
3. En la ficha de la pieza tengo un botón **"Practicar en YouTube"** que abre el video en una pestaña nueva.
4. No puedo asociar **el mismo video a dos piezas** mías; si lo intento, me dice en cuál está.

## 3. Alcance

### 3.1 Base de datos — `supabase/migrations/0002_youtube_video_id.sql` (migración nueva, D-11)

```sql
alter table public.pieces
  add column youtube_video_id text
  check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$');

-- Un mismo video no puede estar en dos piezas del mismo usuario (la extensión necesita una coincidencia única).
create unique index pieces_user_video_uidx
  on public.pieces(user_id, youtube_video_id)
  where youtube_video_id is not null;
```

Las políticas RLS existentes de `pieces` ya cubren la columna nueva; no se tocan.

### 3.2 Dominio — `src/lib/youtube.ts` (funciones puras, D-22) + `src/lib/youtube.test.ts`

| Función | Contrato |
|---|---|
| `parseYouTubeVideoId(input: string): string \| null` | Devuelve el ID de 11 caracteres o `null`. Recorta espacios. |
| `youTubeWatchUrl(videoId: string): string` | `https://www.youtube.com/watch?v=<id>` |

`parseYouTubeVideoId` acepta (con o sin `https://`, con o sin `www.`/`m.`/`music.`):

| Entrada | Resultado |
|---|---|
| `https://www.youtube.com/watch?v=dQw4w9WgXcQ` | `dQw4w9WgXcQ` |
| `https://www.youtube.com/watch?list=PL…&v=dQw4w9WgXcQ&t=42s` | `dQw4w9WgXcQ` (orden de parámetros indiferente) |
| `https://youtu.be/dQw4w9WgXcQ?si=abc` | `dQw4w9WgXcQ` |
| `https://www.youtube.com/shorts/dQw4w9WgXcQ` | `dQw4w9WgXcQ` |
| `https://www.youtube.com/embed/dQw4w9WgXcQ` | `dQw4w9WgXcQ` |
| `https://www.youtube.com/live/dQw4w9WgXcQ` | `dQw4w9WgXcQ` |
| `https://m.youtube.com/watch?v=dQw4w9WgXcQ` | `dQw4w9WgXcQ` |
| `https://music.youtube.com/watch?v=dQw4w9WgXcQ` | `dQw4w9WgXcQ` |
| `dQw4w9WgXcQ` (ID suelto) | `dQw4w9WgXcQ` |
| `https://www.youtube.com/playlist?list=PL…` | `null` (lista sin video) |
| `https://www.youtube.com/@canal` | `null` |
| `https://vimeo.com/123456` | `null` |
| `https://evil.com/watch?v=dQw4w9WgXcQ` | `null` (dominio no permitido) |
| `https://www.youtube.com/watch?v=corto` | `null` (ID que no cumple `^[A-Za-z0-9_-]{11}$`) |
| `""`, `"   "` | `null` |

Implementación con `new URL()` (no regex sobre toda la cadena); dominios permitidos en una lista cerrada: `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtu.be`.

### 3.3 Tipos y validación

- `src/lib/types.ts`: `Piece` gana `youtube_video_id: string | null`; `PIECE_FIELDS` gana `"youtube_video_id"`.
- `src/lib/validation.ts`, en `pieceSchema`:
  - `youtube_video_id`: vacío → `null`; si hay texto, se transforma con `parseYouTubeVideoId`; si da `null`, error:
    **«Pega un enlace de un video de YouTube, por ejemplo https://youtu.be/… o https://www.youtube.com/watch?v=…»**
  - Tests nuevos en `validation.test.ts`: vacío, enlace válido normalizado a ID, enlace inválido.

### 3.4 Server Actions — `src/app/(app)/repertorio/actions.ts`

`createPiece` y `updatePiece` ya pasan `parsed.data` al insert/update; con el campo en el esquema queda cubierto. Añadir:

- Si Supabase devuelve error con `code === "23505"` (índice único), responder `fieldErrors.youtube_video_id`:
  **«Este video ya está asociado a otra pieza de tu repertorio: «<título>».»**
  El título se obtiene con una consulta `select title from pieces where user_id = … and youtube_video_id = …`. Si esa consulta falla, mensaje sin título: «Este video ya está asociado a otra pieza de tu repertorio.»
- Se mantiene D-12 completo (sesión, zod, error legible).

### 3.5 Formulario — `src/components/PieceForm.tsx`

- Campo nuevo justo **antes de «Notas»**, en su propia fila de ancho completo.
  - `label`: **Enlace de YouTube**
  - `hint`: **«El karaoke o la versión con la que ensayas.»**
  - `type="text"`, `inputMode="url"`, `autoComplete="off"`, `spellCheck={false}` (no `type="url"`: rechazaría el ID suelto).
  - `maxLength={200}`.
- `initialValues(piece)`: si la pieza tiene `youtube_video_id`, se rellena con `youTubeWatchUrl(id)`; si no, `""`.
- Validación en cliente con el mismo `pieceSchema` (ya funciona así).
- Test en `PieceForm.test.tsx`: escribir un enlace inválido → error bajo el campo con `aria-describedby`; editar pieza con video → el campo muestra la URL `watch?v=`.

### 3.6 Ficha de la pieza — `src/app/(app)/repertorio/[id]/page.tsx`

- Si la pieza tiene `youtube_video_id`, en la fila de botones (junto a "Editar pieza"), **antes** de "Editar pieza":
  - Enlace con aspecto de botón primario a `youTubeWatchUrl(id)`, `target="_blank"`, `rel="noopener noreferrer"`.
  - Texto: **Practicar en YouTube**; icono `Play` de `lucide-react` (`strokeWidth={1.75}`, `aria-hidden`); `ExternalLink` pequeño opcional.
  - Nombre accesible con aviso de pestaña nueva: `<span className="sr-only"> (se abre en una pestaña nueva)</span>`.
  - Alto 44 px (D-34), foco visible (D-42), solo tokens (D-40).
- Si no tiene video: no se muestra el botón y, en su lugar, un texto en `text-small text-fg-muted`: **«Añade el enlace de YouTube desde «Editar pieza» para practicar con él.»**

### 3.7 Texto de producto (pregunta abierta 1 del plan)

- Etiqueta del campo `composer` en el formulario: **«Compositor»** → **«Compositor / artista»**. Solo texto; la columna y los mensajes de validación siguen igual salvo «Escribe el compositor.» → «Escribe el compositor o artista.».
- `PRODUCT.md`: en «Para quién», añadir que también sirve para quien ensaya repertorio popular con karaoke.

> Si prefieres no tocar el enfoque lírico todavía, esta sección 3.7 se elimina del spec antes de aprobarlo.

## 4. Fuera de alcance

- Incrustar el reproductor de YouTube en la web.
- Leer título/miniatura del video (API de YouTube).
- Mostrar el video en el listado del repertorio.
- Cualquier cosa de la extensión o de tomas (F1/F2).

## 5. Criterios de aceptación

- [ ] La migración `0002` aplica sobre una BD con datos de `0001` sin errores y las piezas existentes quedan con `youtube_video_id = null`.
- [ ] Todos los casos de la tabla 3.2 tienen test y pasan.
- [ ] Crear pieza con `https://youtu.be/<id>?si=…` guarda solo `<id>` en BD.
- [ ] Editar esa pieza muestra `https://www.youtube.com/watch?v=<id>` en el campo.
- [ ] Vaciar el campo y guardar deja `youtube_video_id = null` y el botón desaparece de la ficha.
- [ ] Un enlace inválido muestra el error bajo el campo (cliente y servidor) y conserva el resto de valores.
- [ ] Asociar a una segunda pieza un video ya usado muestra el error con el título de la otra pieza; no se guarda.
- [ ] "Practicar en YouTube" abre el video correcto en pestaña nueva y su nombre accesible avisa de ello.
- [ ] A 390 px el botón y el campo no generan scroll horizontal.
- [ ] `npm run check` en verde y Testing responde **APROBADO** contra `docs/DIRECTRICES.md`.

## 6. Archivos afectados

| Archivo | Cambio |
|---|---|
| `supabase/migrations/0002_youtube_video_id.sql` | nuevo |
| `src/lib/youtube.ts`, `src/lib/youtube.test.ts` | nuevos |
| `src/lib/types.ts` | campo en `Piece` y `PIECE_FIELDS` |
| `src/lib/validation.ts`, `src/lib/validation.test.ts` | campo `youtube_video_id` |
| `src/app/(app)/repertorio/actions.ts` | manejo de `23505` |
| `src/components/PieceForm.tsx`, `src/components/PieceForm.test.tsx` | campo + etiqueta compositor |
| `src/app/(app)/repertorio/[id]/page.tsx` | botón / texto vacío |
| `PRODUCT.md` | §3.7 |
| `docs/REGISTRO_AGENTES.md` | fila T3 al cerrar |

## 7. Pasos manuales del usuario

1. Aplicar `0002` en Supabase (SQL Editor o `supabase db push`) **antes** de desplegar en Vercel; si se despliega antes, el select `*` no falla pero los guardados con el campo sí.
2. Revisar diffs, commit, push y PR desde la web del repositorio.
