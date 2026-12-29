import { useState, type KeyboardEvent } from "react";
import { Pause, Play } from "lucide-react";
import { clampPosition, seekBy, SEEK_STEP_MS } from "@/lib/seek";
import { formatDuration } from "@/lib/take";

type TakePlayerProps = {
  label: string;
  durationMs: number;
  playing: boolean;
  positionMs: number;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (positionMs: number) => void;
};

/**
 * Reproductor de la toma (SPEC-05.1): ▶/⏸ que reanuda donde quedó, barra arrastrable,
 * −5 s / +5 s y teclado (← → 5 s, Inicio / Fin).
 */
export function TakePlayer({ label, durationMs, playing, positionMs, onPlay, onPause, onSeek }: TakePlayerProps) {
  /** Mientras se arrastra, la barra muestra dónde caerá sin mover todavía el sonido. */
  const [dragMs, setDragMs] = useState<number | null>(null);
  const shown = dragMs ?? clampPosition(positionMs, durationMs);

  function commit() {
    if (dragMs === null) return;
    onSeek(dragMs);
    setDragMs(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const target: Record<string, number | undefined> = {
      ArrowLeft: seekBy(shown, -SEEK_STEP_MS, durationMs),
      ArrowDown: seekBy(shown, -SEEK_STEP_MS, durationMs),
      ArrowRight: seekBy(shown, SEEK_STEP_MS, durationMs),
      ArrowUp: seekBy(shown, SEEK_STEP_MS, durationMs),
      Home: 0,
      End: durationMs,
    };
    const next = target[event.key];
    if (next === undefined) return;
    // Que YouTube no reciba la flecha (adelantaría su video) y que no actúe el paso nativo de 0,1 s.
    event.preventDefault();
    event.stopPropagation();
    setDragMs(null);
    onSeek(next);
  }

  return (
    <div className="player player--seekable">
      <button
        type="button"
        className="secondary small seek-step full-only"
        aria-label="Retroceder 5 segundos"
        onClick={() => onSeek(seekBy(shown, -SEEK_STEP_MS, durationMs))}
      >
        −5 s
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={playing ? `Pausar ${label}` : `Reproducir ${label}`}
        onClick={playing ? onPause : onPlay}
      >
        {playing ? <Pause aria-hidden size={18} strokeWidth={1.75} /> : <Play aria-hidden size={18} strokeWidth={1.75} />}
      </button>
      <button
        type="button"
        className="secondary small seek-step full-only"
        aria-label="Avanzar 5 segundos"
        onClick={() => onSeek(seekBy(shown, SEEK_STEP_MS, durationMs))}
      >
        +5 s
      </button>
      <input
        type="range"
        className="seek"
        min={0}
        max={Math.max(1, Math.round(durationMs))}
        step={100}
        value={shown}
        aria-label={`Posición en ${label}`}
        aria-valuetext={`${formatDuration(shown)} de ${formatDuration(durationMs)}`}
        style={{ ["--fill" as string]: `${durationMs > 0 ? (shown / durationMs) * 100 : 0}%` }}
        onChange={(event) => setDragMs(clampPosition(Number(event.target.value), durationMs))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      <span className="time">
        {formatDuration(shown)} / {formatDuration(durationMs)}
      </span>
    </div>
  );
}
