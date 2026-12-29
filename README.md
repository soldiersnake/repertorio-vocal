# Repertorio Vocal

App para cantantes líricos: repertorio de arias y canciones, estado de estudio, **tesitura** de cada pieza (regla visual C2–C6) y registro de ensayos.

Construida con un equipo de 3 agentes de Claude Code:

| Agente | Archivo | Rol |
|---|---|---|
| Orquestador | [`CLAUDE.md`](CLAUDE.md) | Divide el trabajo, asigna tareas y controla el bucle de revisión |
| Develop | [`.claude/agents/develop.md`](.claude/agents/develop.md) | Programa siguiendo su guía de código |
| Testing | [`.claude/agents/testing.md`](.claude/agents/testing.md) | Revisa contra [`docs/DIRECTRICES.md`](docs/DIRECTRICES.md) y devuelve los fallos hasta que todo pasa |

Historial de tareas y vueltas Develop↔Testing: [`docs/REGISTRO_AGENTES.md`](docs/REGISTRO_AGENTES.md).
Diseño: skill [Impeccable](https://impeccable.style) (`.claude/skills/impeccable`) + [`DESIGN.md`](DESIGN.md) y [`PRODUCT.md`](PRODUCT.md).

## Stack
Next.js 15 (App Router, Server Actions) · TypeScript estricto · Tailwind CSS v4 · Supabase (Postgres + Auth + RLS) · Vitest + Testing Library · Vercel.

## Puesta en marcha
```bash
cp .env.example .env.local   # rellena URL y publishable key de Supabase
npm install
npm run dev
npm run check                # typecheck + lint + tests + build
```
Esquema de base de datos: `supabase/migrations/`.

## Extensión «Estudio» (Chrome / Brave)
Graba tu voz mientras ensayas con un karaoke de YouTube. Vive en `extension/` (WXT + React + TypeScript) y tiene su propio `package.json`; la web y Vercel no la incluyen.

```bash
cd extension
npm install
npm run build        # genera extension/.output/chrome-mv3
npm run check        # typecheck + lint + tests + build
```

**Chrome Web Store** (publicada como oculta, solo con el enlace): https://chromewebstore.google.com/detail/plekobgmkcbdcpapkoacpjkbndhnmjcj · ID `plekobgmkcbdcpapkoacpjkbndhnmjcj`.

Para instalar la versión de desarrollo: `chrome://extensions` (o `brave://extensions`) → activar **Modo desarrollador** → **Cargar descomprimida** → carpeta `extension/.output/chrome-mv3`. Requiere Chrome 116 o superior.

Cómo grabar una toma:
1. Abre el karaoke en YouTube y pulsa el **icono de la extensión** en la barra de Chrome (o **Alt+Shift+E**). Esa pulsación conecta el audio de la pestaña: Chrome solo deja capturarlo así. El botón del micrófono en los controles del reproductor abre y cierra el panel.
2. Con auriculares puestos, marca «Estoy usando auriculares» y elige la entrada (tu micrófono o interfaz) y la salida (por dónde oyes el karaoke).
3. Pulsa **Grabar toma**: cuenta atrás de 3 s, el video arranca y se graban tu voz y el karaoke en pistas separadas. **Pausar** detiene video y grabación a la vez (también si pausas desde YouTube) y **Reanudar** los retoma; **Detener** termina la toma y pausa el video.
4. Cada toma **se guarda sola** con el nombre del video, su número y la fecha («Soltar (Karaoke) - 01 (25-12-26)»). En **Tomas de esta canción** la escuchas, la renombras, la marcas con **★** para conservarla, la **descargas** (mezcla en .webm o MP3, solo voz o pistas separadas en .zip) o la borras. Las que no tienen ★ se borran solas a los 30 días, con aviso unos días antes. Desinstalar la extensión borra todas las tomas: descarga las que quieras guardar.
5. **Mezcla y sincronía**: bajo el reproductor ajustas el volumen de tu voz y del karaoke (0–150 %, con botón de silenciar) y la **sincronía de la voz** (−500 a +500 ms; positivo = la voz suena más tarde). Cada toma guarda el **retraso medido de tu equipo** (lo que Chrome sabe de la salida y del micrófono) y, si no guardaste una sincronía por defecto, empieza con él; «Usar el medido» lo aplica. Se guarda en la toma al soltar el control y la descarga de la mezcla sale igual que la oyes, sin saturar. **«Usar en las próximas tomas»** guarda esa sincronía para las tomas nuevas: el desfase depende de tu equipo, se corrige una vez. En vista reducida solo queda el silencio del karaoke.
6. **Reproductor de la toma**: ▶/⏸ reanuda donde la dejaste, la barra se arrastra o se pulsa para saltar, −5 s / +5 s repiten una frase, y con la barra seleccionada ← → mueven 5 s e Inicio/Fin van a los extremos.
7. Atajos: **Alt+Shift+E** abre/cierra el Estudio, **Alt+Shift+R** graba o detiene y **Alt+Shift+P** pausa o reanuda (se cambian en `chrome://extensions/shortcuts`). El panel se puede **reducir** (botón junto a la X) y **arrastrar** por su cabecera; doble clic lo devuelve a la esquina.

Plan y especificaciones: [`docs/PLAN_GRABACION_KARAOKE.md`](docs/PLAN_GRABACION_KARAOKE.md) y [`docs/specs/`](docs/specs/).
