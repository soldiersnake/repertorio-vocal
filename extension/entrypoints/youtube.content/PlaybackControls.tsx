import { Play, Square } from "lucide-react";
import { formatDuration } from "@/lib/take";

type PlaybackControlsProps = {
  label: string;
  durationMs: number;
  playing: boolean;
  positionMs: number;
  onPlay: () => void;
  onStop: () => void;
};

/** Reproducir/Detener con barra de progreso; el sonido sale del offscreen por la salida elegida. */
export function PlaybackControls({ label, durationMs, playing, positionMs, onPlay, onStop }: PlaybackControlsProps) {
  const progress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  return (
    <div className="player">
      <button
        type="button"
        className="icon-button"
        aria-label={playing ? `Detener ${label}` : `Reproducir ${label}`}
        onClick={playing ? onStop : onPlay}
      >
        {playing ? (
          <Square aria-hidden size={18} strokeWidth={1.75} />
        ) : (
          <Play aria-hidden size={18} strokeWidth={1.75} />
        )}
      </button>
      <div
        className="progress"
        role="progressbar"
        aria-label={`Progreso: ${label}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(durationMs / 1000)}
        aria-valuenow={Math.round(positionMs / 1000)}
        aria-valuetext={`${formatDuration(positionMs)} de ${formatDuration(durationMs)}`}
      >
        <div className="progress-fill" style={{ transform: `scaleX(${progress})` }} />
      </div>
      <span className="time">
        {formatDuration(playing ? positionMs : 0)} / {formatDuration(durationMs)}
      </span>
    </div>
  );
}
