import { useEffect, useState } from "react";
import { Loader2, Mic } from "lucide-react";
import { isMessageFor } from "@/lib/messages";
import { send } from "./messaging";
import { PlaybackControls } from "./PlaybackControls";

const TEST_SECONDS = 5;

type MicTestProps = { enabled: boolean; headphones: boolean };

/** Prueba de micrófono de 5 s; se escucha por la salida elegida (SPEC-03 §5.7). */
export function MicTest({ enabled, headphones }: MicTestProps) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);

  useEffect(() => {
    function onMessage(message: unknown) {
      if (!isMessageFor(message, "content")) return;
      if (message.type === "mic:test:result") {
        setSecondsLeft(null);
        setDurationMs(message.durationMs);
      } else if (message.type === "playback:progress" && message.source === "test") {
        setPositionMs(message.positionMs);
      } else if (message.type === "playback:ended" && message.source === "test") {
        setPlaying(false);
        setPositionMs(0);
      }
    }
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, []);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 1) return;
    const timer = window.setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  const recording = secondsLeft !== null;

  return (
    <div className="field">
      <button
        type="button"
        className="secondary"
        disabled={!enabled || recording}
        onClick={() => {
          setPlaying(false);
          setSecondsLeft(TEST_SECONDS);
          send({ target: "offscreen", type: "mic:test:start" });
        }}
      >
        {recording ? (
          <Loader2 aria-hidden size={18} strokeWidth={1.75} className="spin" />
        ) : (
          <Mic aria-hidden size={18} strokeWidth={1.75} />
        )}
        {recording ? `Grabando prueba… ${secondsLeft}` : `Probar micrófono (${TEST_SECONDS} s)`}
      </button>
      {!headphones ? <p className="caption">Marca que usas auriculares para hacer la prueba.</p> : null}
      {durationMs !== null && !recording ? (
        <PlaybackControls
          label="tu prueba de micrófono"
          durationMs={durationMs}
          playing={playing}
          positionMs={positionMs}
          onPlay={() => {
            setPlaying(true);
            send({ target: "offscreen", type: "playback:play", source: "test", voiceOnly: false });
          }}
          onStop={() => send({ target: "offscreen", type: "playback:stop" })}
        />
      ) : null}
    </div>
  );
}
