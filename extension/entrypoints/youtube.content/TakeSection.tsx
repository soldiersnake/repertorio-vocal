import { useEffect, useReducer, useRef, useState } from "react";
import { Circle, Pause, Play, Square, X } from "lucide-react";
import {
  isMessageFor,
  type ReadyTake,
  type ShortcutAction,
} from "@/lib/messages";
import { clampLatency, type MixSettings } from "@/lib/mix-settings";
import { playFrom } from "@/lib/seek";
import { STORAGE } from "@/lib/storage-keys";
import type { TakeSummary } from "@/lib/takes";
import {
  formatDuration,
  takeElapsedMs,
  takeReducer,
  type TakePhase,
} from "@/lib/take";
import { send } from "./messaging";
import { KaraokeMute, MixControls } from "./MixControls";
import { TakePlayer } from "./TakePlayer";
import { TakesList } from "./TakesList";
import {
  currentVideoId,
  onVideoEnded,
  onVideoPlayPause,
  pauseVideo,
  playVideo,
  prepareVideo,
} from "./youtube-video";

const COUNTDOWN_SECONDS = 3;
/** Si el usuario no suelta el control (p. ej. lo mueve con la rueda), se guarda tras esta pausa. */
const MIX_SAVE_DELAY_MS = 500;

type TakeSectionProps = {
  /** Karaoke conectado, entrada elegida y auriculares marcados. */
  canRecord: boolean;
  disabledReason: string | null;
  onBusyChange: (busy: boolean) => void;
};

/**
 * Grabar una toma (voz + karaoke por separado), escucharla (SPEC-03 §5.5–5.6) y elegir entre
 * las tomas guardadas de la canción (SPEC-04).
 */
export function TakeSection({
  canRecord,
  disabledReason,
  onBusyChange,
}: TakeSectionProps) {
  const [phase, dispatch] = useReducer(takeReducer, { name: "idle" });
  const [fromStart, setFromStart] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [take, setTake] = useState<ReadyTake | null>(null);
  /** Toma guardada que se está abriendo para escucharla. */
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const startSecondRef = useRef(0);
  /** Sincronía por defecto (M5), leída al armar la toma. */
  /** null: el usuario no guardó una; la toma empezará con el retraso medido (SPEC-05.1 L3). */
  const defaultLatencyRef = useRef<number | null>(null);
  const mixSaveRef = useRef<number | null>(null);
  const phaseRef = useRef<TakePhase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const busy = phase.name !== "idle";
  useEffect(() => onBusyChange(busy), [busy, onBusyChange]);

  // Atajos de teclado: grabar/detener y pausar/reanudar según en qué punto esté la toma.
  // Se guarda en una ref para que el listener de mensajes vea siempre el estado actual.
  const shortcutRef = useRef<(action: ShortcutAction) => void>(() => undefined);
  useEffect(() => {
    shortcutRef.current = (action) => {
      if (action === "record") {
        if (phase.name === "idle" && canRecord) arm();
        else if (phase.name === "counting") dispatch({ type: "cancel" });
        else if (phase.name === "recording" || phase.name === "paused") stop();
      } else if (phase.name === "recording") pause();
      else if (phase.name === "paused") resume();
    };
  });

  // Mensajes del offscreen sobre la toma y su reproducción.
  useEffect(() => {
    function onMessage(message: unknown) {
      if (!isMessageFor(message, "content")) return;
      switch (message.type) {
        case "take:ready":
          // Recién grabada (y guardada o no) o una guardada que se abrió desde la lista.
          dispatch({ type: "recorded" });
          setTake(message.take);
          setLoadingId(null);
          setPlaying(false);
          setPositionMs(0);
          break;
        case "take:save-error":
          setError(message.message);
          break;
        case "takes:list:result":
          // Si se renombró la toma que está en el reproductor, que el título lo refleje.
          setTake((current) => {
            const updated = current?.id ? message.takes.find((t) => t.id === current.id) : undefined;
            return current && updated && updated.name !== current.name ? { ...current, name: updated.name } : current;
          });
          break;
        case "take:error":
          dispatch({ type: "failed" });
          setLoadingId(null);
          setError(message.message);
          break;
        case "playback:progress":
          if (message.source === "take") setPositionMs(message.positionMs);
          break;
        case "take:shortcut":
          shortcutRef.current(message.action);
          break;
        case "playback:paused":
          if (message.source === "take") {
            setPlaying(false);
            setPositionMs(message.positionMs);
          }
          break;
        case "playback:ended":
          if (message.source === "take") {
            setPlaying(false);
            setPositionMs(0);
          }
          break;
      }
    }
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, []);

  // Cuenta atrás: al llegar a 0 arrancan los grabadores y el video.
  useEffect(() => {
    if (phase.name !== "counting") return;
    const timer = window.setTimeout(() => {
      if (phase.secondsLeft > 1) {
        dispatch({ type: "tick" });
        return;
      }
      send({
        target: "offscreen",
        type: "take:start",
        videoId: currentVideoId(),
        videoTitle: document.title,
        startSecond: startSecondRef.current,
        latencyMs: defaultLatencyRef.current,
      });
      playVideo();
      dispatch({ type: "start", now: Date.now() });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const active = phase.name === "recording" || phase.name === "paused";

  // Durante la toma: cronómetro, fin del video, navegación a otro video y pausas hechas desde YouTube
  // (clic en el video o barra espaciadora), para que video y grabación vayan siempre a la par.
  useEffect(() => {
    if (!active) return;
    const stopOnLeave = () => {
      send({ target: "offscreen", type: "take:stop" });
      dispatch({ type: "stop" });
    };
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    const offEnded = onVideoEnded(stopOnLeave);
    const offPlayPause = onVideoPlayPause(
      () => {
        if (phaseRef.current.name !== "recording") return;
        send({ target: "offscreen", type: "take:pause" });
        dispatch({ type: "pause", now: Date.now() });
      },
      () => {
        if (phaseRef.current.name !== "paused") return;
        send({ target: "offscreen", type: "take:resume" });
        dispatch({ type: "resume", now: Date.now() });
      },
    );
    window.addEventListener("yt-navigate-start", stopOnLeave);
    return () => {
      window.clearInterval(tick);
      offEnded();
      offPlayPause();
      window.removeEventListener("yt-navigate-start", stopOnLeave);
    };
  }, [active]);

  function arm() {
    setError(null);
    setPlaying(false);
    send({ target: "offscreen", type: "playback:stop" });
    startSecondRef.current = prepareVideo(fromStart);
    void chrome.storage.local.get(STORAGE.defaultLatencyMs).then((stored) => {
      const value: unknown = stored[STORAGE.defaultLatencyMs];
      defaultLatencyRef.current = typeof value === "number" ? clampLatency(value) : null;
    });
    dispatch({ type: "arm", seconds: COUNTDOWN_SECONDS });
  }

  function pause() {
    send({ target: "offscreen", type: "take:pause" });
    dispatch({ type: "pause", now: Date.now() });
    pauseVideo();
  }

  function resume() {
    send({ target: "offscreen", type: "take:resume" });
    dispatch({ type: "resume", now: Date.now() });
    playVideo();
  }

  function stop() {
    send({ target: "offscreen", type: "take:stop" });
    dispatch({ type: "stop" });
    pauseVideo();
  }

  function playTake() {
    pauseVideo(); // Que el karaoke en vivo no se superponga a la toma.
    setPlaying(true);
    send({
      target: "offscreen",
      type: "playback:play",
      source: "take",
      fromMs: take ? playFrom(positionMs, take.durationMs) : 0,
    });
  }

  function selectTake(saved: TakeSummary) {
    if (saved.id === take?.id) return;
    setError(null);
    setPlaying(false);
    setLoadingId(saved.id);
    send({ target: "offscreen", type: "take:load", id: saved.id });
  }

  function onTakeDeleted(id: string) {
    if (take?.id === id) {
      setTake(null);
      setPlaying(false);
    }
  }

  /** Saltar a otro punto (SPEC-05.1): sonando, el sonido salta; parada, empezará desde ahí. */
  function seekTo(ms: number) {
    setPositionMs(ms);
    if (playing) send({ target: "offscreen", type: "playback:seek", positionMs: ms });
  }

  /** Mezcla en caliente (M1–M3) y guardado en la toma al soltar o tras una pausa (M4). */
  function changeMix(mix: MixSettings, commit: boolean) {
    if (!take) return;
    setTake({ ...take, ...mix });
    send({ target: "offscreen", type: "playback:mix", mix });
    const id = take.id;
    if (!id) return;
    if (mixSaveRef.current !== null) window.clearTimeout(mixSaveRef.current);
    const save = () => {
      mixSaveRef.current = null;
      send({ target: "offscreen", type: "take:mix", id, mix });
    };
    if (commit) save();
    else mixSaveRef.current = window.setTimeout(save, MIX_SAVE_DELAY_MS);
  }

  const mix: MixSettings | null = take
    ? { voiceGain: take.voiceGain, trackGain: take.trackGain, latencyMs: take.latencyMs }
    : null;

  return (
    <section className="take" aria-label="Toma">
      {phase.name === "idle" ? (
        <>
          <div className="check full-only">
            <input
              id="rv-from-start"
              type="checkbox"
              checked={fromStart}
              onChange={(event) => setFromStart(event.target.checked)}
            />
            <label htmlFor="rv-from-start">Empezar desde el principio</label>
          </div>
          <button
            type="button"
            className="primary record"
            disabled={!canRecord}
            onClick={arm}
          >
            <Circle
              aria-hidden
              size={16}
              strokeWidth={1.75}
              className="rec-dot"
            />
            Grabar toma
          </button>
          {!canRecord && disabledReason ? (
            <p className="caption">{disabledReason}</p>
          ) : null}
        </>
      ) : null}

      {phase.name === "counting" ? (
        <div className="countdown">
          <p className="countdown-number" aria-live="assertive">
            {phase.secondsLeft}
          </p>
          <button
            type="button"
            className="secondary"
            onClick={() => dispatch({ type: "cancel" })}
          >
            <X aria-hidden size={18} strokeWidth={1.75} />
            Cancelar
          </button>
        </div>
      ) : null}

      {active ? (
        <div className="recording">
          {phase.name === "recording" ? (
            <p className="rec-time" aria-live="off">
              <span className="rec-dot-live" aria-hidden />
              Grabando ·{" "}
              <span className="mono">
                {formatDuration(takeElapsedMs(phase, now))}
              </span>
            </p>
          ) : (
            <p className="rec-time" role="status">
              <Pause aria-hidden size={14} strokeWidth={1.75} />
              En pausa ·{" "}
              <span className="mono">
                {formatDuration(takeElapsedMs(phase, now))}
              </span>
            </p>
          )}
          <div className="take-actions">
            {phase.name === "recording" ? (
              <button type="button" className="secondary" onClick={pause}>
                <Pause aria-hidden size={16} strokeWidth={1.75} />
                Pausar
              </button>
            ) : (
              <button type="button" className="secondary" onClick={resume}>
                <Play aria-hidden size={16} strokeWidth={1.75} />
                Reanudar
              </button>
            )}
            <button type="button" className="primary" onClick={stop}>
              <Square aria-hidden size={16} strokeWidth={1.75} />
              Detener
            </button>
          </div>
        </div>
      ) : null}

      {phase.name === "processing" ? (
        <p className="caption" role="status">
          Guardando la toma…
        </p>
      ) : null}

      {loadingId && phase.name === "idle" ? (
        <p className="caption" role="status">
          Abriendo la toma…
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="caption error">
          {error}
        </p>
      ) : null}

      {take && phase.name === "idle" ? (
        <div className="last-take">
          <p className="label take-title" title={take.name}>
            <span className="take-name">{take.name}</span>
            <span className="mono">{formatDuration(take.durationMs)}</span>
          </p>
          <div className="player-row">
            <TakePlayer
              label={`la toma «${take.name}»`}
              durationMs={take.durationMs}
              playing={playing}
              positionMs={positionMs}
              onPlay={playTake}
              onPause={() => send({ target: "offscreen", type: "playback:pause" })}
              onSeek={seekTo}
            />
            {mix ? <KaraokeMute mix={mix} onChange={changeMix} /> : null}
          </div>
          {mix ? <MixControls mix={mix} measuredLatencyMs={take.measuredLatencyMs} onChange={changeMix} /> : null}
        </div>
      ) : null}

      {phase.name === "idle" ? (
        <div className="full-only">
          <TakesList
            selectedId={take?.id ?? loadingId}
            onSelect={selectTake}
            onDeleted={onTakeDeleted}
          />
        </div>
      ) : null}
    </section>
  );
}
