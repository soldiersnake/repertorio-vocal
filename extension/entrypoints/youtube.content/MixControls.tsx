import { useRef, useState } from "react";
import { RotateCcw, Volume2, VolumeX } from "lucide-react";
import {
  clampGain,
  clampLatency,
  GAIN_MAX,
  GAIN_MIN,
  GAIN_STEP,
  gainLabel,
  LATENCY_MAX,
  LATENCY_MIN,
  LATENCY_STEP,
  latencyLabel,
  type MixSettings,
} from "@/lib/mix-settings";
import { STORAGE } from "@/lib/storage-keys";

type MixControlsProps = {
  mix: MixSettings;
  /** Retraso del equipo medido al grabar la toma (SPEC-05.1 L4); 0 si no hay medida. */
  measuredLatencyMs?: number;
  /** `commit`: el usuario soltó el control; se guarda en la toma al momento. */
  onChange: (mix: MixSettings, commit: boolean) => void;
};

type Track = "voiceGain" | "trackGain";

/**
 * Volumen de la voz y del karaoke, con silencio, y sincronía de la voz (SPEC-05 M1–M5).
 * Solo en la vista ampliada; en la reducida queda `KaraokeMute`.
 */
export function MixControls({ mix, measuredLatencyMs = 0, onChange }: MixControlsProps) {
  const [notice, setNotice] = useState<string | null>(null);

  function setLatency(value: number, commit: boolean) {
    onChange({ ...mix, latencyMs: clampLatency(value) }, commit);
  }

  async function saveAsDefault() {
    await chrome.storage.local.set({ [STORAGE.defaultLatencyMs]: mix.latencyMs });
    setNotice(`Las próximas tomas empezarán con ${latencyLabel(mix.latencyMs)}.`);
  }

  return (
    <div className="mix full-only" aria-label="Mezcla">
      <Fader id="rv-voice" label="Voz" track="voiceGain" mix={mix} onChange={onChange} />
      <Fader id="rv-karaoke" label="Karaoke" track="trackGain" mix={mix} onChange={onChange} />

      <div className="mix-row mix-sync">
        <label htmlFor="rv-sync" className="mix-label">
          Sincronía de la voz
        </label>
        <span className="mono mix-value">{latencyLabel(mix.latencyMs)}</span>
        <input
          id="rv-sync"
          type="range"
          min={LATENCY_MIN}
          max={LATENCY_MAX}
          step={LATENCY_STEP}
          value={mix.latencyMs}
          aria-valuetext={latencyLabel(mix.latencyMs)}
          onChange={(event) => setLatency(Number(event.target.value), false)}
          onPointerUp={() => onChange(mix, true)}
          onKeyUp={() => onChange(mix, true)}
        />
        <div className="mix-sync-actions">
          <button
            type="button"
            className="secondary small"
            aria-label="Voz 5 ms antes"
            onClick={() => setLatency(mix.latencyMs - LATENCY_STEP, true)}
          >
            −5
          </button>
          <button
            type="button"
            className="secondary small"
            aria-label="Voz 5 ms más tarde"
            onClick={() => setLatency(mix.latencyMs + LATENCY_STEP, true)}
          >
            +5
          </button>
          <button
            type="button"
            className="secondary small"
            disabled={mix.latencyMs === 0}
            onClick={() => setLatency(0, true)}
          >
            <RotateCcw aria-hidden size={14} strokeWidth={1.75} />
            Restablecer
          </button>
        </div>
        {measuredLatencyMs !== 0 ? (
          <p className="caption mix-measured">
            Retraso medido de tu equipo: <span className="mono">{latencyLabel(measuredLatencyMs)}</span>
            {mix.latencyMs !== measuredLatencyMs ? (
              <>
                {" · "}
                <button type="button" className="link-button" onClick={() => setLatency(measuredLatencyMs, true)}>
                  Usar el medido
                </button>
              </>
            ) : null}
          </p>
        ) : null}
        <button type="button" className="link-button" onClick={() => void saveAsDefault()}>
          Usar en las próximas tomas
        </button>
        <p className="caption" role="status">
          {notice}
        </p>
      </div>
    </div>
  );
}

type FaderProps = {
  id: string;
  label: string;
  track: Track;
  mix: MixSettings;
  onChange: (mix: MixSettings, commit: boolean) => void;
};

function Fader({ id, label, track, mix, onChange }: FaderProps) {
  const value = mix[track];
  const toggleMute = useMute(track, mix, onChange);
  const muted = value === 0;
  return (
    <div className="mix-row">
      <label htmlFor={id} className="mix-label">
        {label}
      </label>
      <span className={`mono mix-value${value > 1 ? " mix-value--boost" : ""}`}>{gainLabel(value)}</span>
      <input
        id={id}
        type="range"
        min={GAIN_MIN}
        max={GAIN_MAX}
        step={GAIN_STEP}
        value={value}
        aria-valuetext={gainLabel(value)}
        onChange={(event) => onChange({ ...mix, [track]: clampGain(Number(event.target.value)) }, false)}
        onPointerUp={() => onChange(mix, true)}
        onKeyUp={() => onChange(mix, true)}
      />
      <button
        type="button"
        className="icon-button"
        aria-pressed={muted}
        aria-label={`Silenciar ${label.toLowerCase()}`}
        onClick={toggleMute}
      >
        {muted ? <VolumeX aria-hidden size={18} strokeWidth={1.75} /> : <Volume2 aria-hidden size={18} strokeWidth={1.75} />}
      </button>
    </div>
  );
}

/** Silenciar recuerda el volumen anterior para devolverlo al quitar el silencio. */
function useMute(track: Track, mix: MixSettings, onChange: (mix: MixSettings, commit: boolean) => void) {
  const previous = useRef(1);
  return () => {
    const value = mix[track];
    if (value > 0) {
      previous.current = value;
      onChange({ ...mix, [track]: 0 }, true);
    } else {
      onChange({ ...mix, [track]: previous.current || 1 }, true);
    }
  };
}

/** Vista reducida (M8): solo silenciar el karaoke, junto al reproductor. */
export function KaraokeMute({ mix, onChange }: MixControlsProps) {
  const toggleMute = useMute("trackGain", mix, onChange);
  const muted = mix.trackGain === 0;
  return (
    <button
      type="button"
      className="icon-button compact-only"
      aria-pressed={muted}
      aria-label="Silenciar karaoke"
      title={muted ? "Karaoke en silencio" : "Silenciar karaoke"}
      onClick={toggleMute}
    >
      {muted ? <VolumeX aria-hidden size={18} strokeWidth={1.75} /> : <Volume2 aria-hidden size={18} strokeWidth={1.75} />}
    </button>
  );
}
