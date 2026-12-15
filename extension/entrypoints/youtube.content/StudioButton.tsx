import { Mic } from "lucide-react";
import { studioState, useStudioOpen } from "./studio-state";

/** Botón «Estudio»: dentro de los controles del reproductor o flotante como respaldo. */
export function StudioButton({ floating }: { floating: boolean }) {
  const open = useStudioOpen();
  return (
    <button
      type="button"
      className={floating ? "studio-button studio-button--floating" : "studio-button"}
      aria-label="Abrir Estudio de Repertorio Vocal"
      aria-pressed={open}
      title="Estudio de Repertorio Vocal"
      data-studio-toggle=""
      onClick={() => studioState.toggle()}
    >
      <Mic aria-hidden size={floating ? 20 : 22} strokeWidth={1.75} />
      {floating ? <span>Estudio</span> : null}
    </button>
  );
}
