import { useEffect, useReducer, useRef, useState } from "react";
import { Circle, Pause, Play, Square, X } from "lucide-react";
import {
  isMessageFor,
  type ShortcutAction,
  type TakeInfo,
} from "@/lib/messages";
import {
  formatDuration,
  takeElapsedMs,
  takeReducer,
  type TakePhase,
} from "@/lib/take";
import { send } from "./messaging";
import { PlaybackControls } from "./PlaybackControls";
import {
  currentVideoId,
  onVideoEnded,
  onVideoPlayPause,
  pauseVideo,
  playVideo,
  prepareVideo,
} from "./youtube-video";

const COUNTDOWN_SECONDS = 3;

type TakeSectionProps = {
  /** Karaoke conectado, entrada elegida y auriculares marcados. */
  canRecord: boolean;
  disabledReason: string | null;
  onBusyChange: (busy: boolean) => void;
};

/** Grabar una toma (voz + karaoke por separado) y escucharla (SPEC-03 §5.5–5.6). */
export function TakeSection({
  canRecord,
  disabledReason,
  onBusyChange,
}: TakeSectionProps) {
  const [phase, dispatch] = useReducer(takeReducer, { name: "idle" });
  const [fromStart, setFromStart] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [take, setTake] = useState<TakeInfo | null>(null);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [voiceOnly, setVoiceOnly] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const startSecondRef = useRef(0);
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
        case "take:recorded":
          dispatch({ type: "recorded" });
          setTake(message.take);
          setPositionMs(0);
          break;
        case "take:error":
          dispatch({ type: "failed" });
          setError(message.message);
          break;
        case "playback:progress":
          if (message.source === "take") setPositionMs(message.positionMs);
          break;
        case "take:shortcut":
          shortcutRef.current(message.action);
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
        startSecond: startSecondRef.current,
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
      voiceOnly,
    });
  }

  function toggleVoiceOnly(checked: boolean) {
    setVoiceOnly(checked);
    send({
      target: "offscreen",
      type: "playback:voice-only",
      voiceOnly: checked,
    });
  }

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
          Preparando la toma…
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="caption error">
          {error}
        </p>
      ) : null}

      {take && phase.name === "idle" ? (
        <div className="last-take">
          <p className="label">
            Última toma ·{" "}
            <span className="mono">{formatDuration(take.durationMs)}</span>
          </p>
          <PlaybackControls
            label="la última toma"
            durationMs={take.durationMs}
            playing={playing}
            positionMs={positionMs}
            onPlay={playTake}
            onStop={() => send({ target: "offscreen", type: "playback:stop" })}
          />
          <div className="check">
            <input
              id="rv-voice-only"
              type="checkbox"
              checked={voiceOnly}
              onChange={(event) => toggleVoiceOnly(event.target.checked)}
            />
            <label htmlFor="rv-voice-only">Solo mi voz</label>
          </div>
          <p className="caption full-only">
            La toma se borra al cerrar el panel. Guardar tomas llega en la
            próxima versión.
          </p>
        </div>
      ) : null}
    </section>
  );
}
