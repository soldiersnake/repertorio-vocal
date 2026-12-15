import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Headphones, Loader2, Mic, RefreshCw, X } from "lucide-react";
import {
  decayPeak,
  levelHint,
  meterLevel,
  SILENCE_DBFS,
  toDbfs,
  type LevelHint,
  type LevelTracker,
} from "@/lib/audio-level";
import { base64ToBlob } from "@/lib/base64";
import { inputLabel, pickDevice, type AudioInput, type SavedInput } from "@/lib/devices";
import {
  isMessageFor,
  type BackgroundMessage,
  type CaptureState,
  type OffscreenMessage,
} from "@/lib/messages";
import { STORAGE } from "@/lib/storage-keys";
import { studioState } from "./studio-state";

const TEST_SECONDS = 5;

const HINTS: Record<Exclude<LevelHint, null>, string> = {
  "sin-senal":
    "No llega sonido. Revisa que la entrada correcta esté elegida y que el micrófono esté encendido.",
  saturando:
    "Estás saturando: baja la ganancia de tu interfaz o aléjate un poco del micrófono.",
};

function send(message: BackgroundMessage | OffscreenMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => {
    // Extensión recargada o sin receptor: se ignora.
  });
}

function isSavedInput(value: unknown): value is NonNullable<SavedInput> {
  return (
    typeof value === "object" &&
    value !== null &&
    "deviceId" in value &&
    "label" in value &&
    typeof value.deviceId === "string" &&
    typeof value.label === "string"
  );
}

async function readSavedInput(): Promise<SavedInput> {
  const stored = await chrome.storage.local.get(STORAGE.audioInput);
  const value: unknown = stored[STORAGE.audioInput];
  return isSavedInput(value) ? value : null;
}

type TestState =
  | { phase: "idle" }
  | { phase: "recording"; secondsLeft: number }
  | { phase: "done"; url: string };

type PanelProps = {
  /** Devuelve el foco al botón «Estudio» al cerrar. */
  onClosed: () => void;
};

export function StudioPanel({ onClosed }: PanelProps) {
  const titleId = useId();
  const selectId = useId();
  const headphonesId = useId();
  const headphonesHelpId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [permissionNeeded, setPermissionNeeded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioInput[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [level, setLevel] = useState({ rmsDbfs: -Infinity, peakHoldDbfs: -Infinity });
  const [hint, setHint] = useState<LevelHint>(null);
  const trackerRef = useRef<LevelTracker>({ silentSince: null });
  const [headphones, setHeadphones] = useState(false);
  const [test, setTest] = useState<TestState>({ phase: "idle" });
  const [capture, setCapture] = useState<{ state: CaptureState; message: string | null } | null>(
    null,
  );

  const close = useCallback(() => {
    studioState.setOpen(false);
    onClosed();
  }, [onClosed]);

  const selectDevice = useCallback((device: AudioInput) => {
    setSelectedId(device.deviceId);
    setError(null);
    trackerRef.current = { silentSince: null };
    send({ target: "offscreen", type: "mic:select", deviceId: device.deviceId });
  }, []);

  // Abrir el estudio al montar, cerrarlo al desmontar (libera el micrófono).
  useEffect(() => {
    titleRef.current?.focus();
    send({ target: "background", type: "studio:open" });
    void chrome.storage.session.get(STORAGE.headphonesConfirmed).then((stored) => {
      setHeadphones(stored[STORAGE.headphonesConfirmed] === true);
    });
    return () => send({ target: "background", type: "studio:close" });
  }, []);

  // Mensajes del offscreen (reenviados por el background).
  useEffect(() => {
    function onMessage(message: unknown) {
      if (!isMessageFor(message, "content")) return;
      switch (message.type) {
        case "mic:permission-needed":
          setPermissionNeeded(true);
          setDevices(null);
          break;
        case "mic:devices":
          setPermissionNeeded(false);
          setDevices(message.devices);
          void readSavedInput().then((saved) => {
            const choice = pickDevice(saved, message.devices);
            setNotice(choice.notice);
            if (choice.save) void chrome.storage.local.set({ [STORAGE.audioInput]: choice.save });
            if (choice.device) selectDevice(choice.device);
            else setSelectedId(null);
          });
          break;
        case "mic:level": {
          const rmsDbfs = toDbfs(message.rms);
          const peakDbfs = toDbfs(message.peak);
          setLevel((prev) => ({
            rmsDbfs,
            peakHoldDbfs: decayPeak(
              Number.isFinite(prev.peakHoldDbfs) ? prev.peakHoldDbfs : SILENCE_DBFS,
              Number.isFinite(peakDbfs) ? peakDbfs : SILENCE_DBFS,
            ),
          }));
          const next = levelHint(trackerRef.current, { rmsDbfs, peakDbfs }, Date.now());
          trackerRef.current = next.tracker;
          setHint(next.hint);
          break;
        }
        case "mic:test:result": {
          const url = URL.createObjectURL(base64ToBlob(message.base64, message.mimeType));
          setTest({ phase: "done", url });
          break;
        }
        case "mic:error":
          setError(message.message);
          break;
        case "studio:closed":
          studioState.setOpen(false);
          break;
        case "capture:status":
          setCapture({ state: message.state, message: message.message });
          break;
      }
    }
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, [selectDevice]);

  // Cuenta atrás de la prueba.
  useEffect(() => {
    if (test.phase !== "recording" || test.secondsLeft <= 1) return;
    const timer = window.setTimeout(
      () => setTest({ phase: "recording", secondsLeft: test.secondsLeft - 1 }),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [test]);

  // Liberar la URL de la prueba anterior.
  useEffect(() => {
    if (test.phase !== "done") return;
    return () => URL.revokeObjectURL(test.url);
  }, [test]);

  function onSelectChange(deviceId: string) {
    const device = devices?.find((d) => d.deviceId === deviceId);
    if (!device) return;
    setNotice(null);
    void chrome.storage.local.set({ [STORAGE.audioInput]: device });
    selectDevice(device);
  }

  function onHeadphonesChange(checked: boolean) {
    setHeadphones(checked);
    void chrome.storage.session.set({ [STORAGE.headphonesConfirmed]: checked });
  }

  function startTest() {
    setTest({ phase: "recording", secondsLeft: TEST_SECONDS });
    send({ target: "offscreen", type: "mic:test:start" });
  }

  // Las teclas pulsadas dentro del panel no llegan a los atajos de YouTube.
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    event.stopPropagation();
    if (event.key === "Escape") close();
  }

  const meter = meterLevel(level.rmsDbfs);
  const peakMark = meterLevel(level.peakHoldDbfs);
  const canTest = headphones && selectedId !== null && test.phase !== "recording";

  return (
    <section
      className="panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => event.stopPropagation()}
      onKeyPress={(event) => event.stopPropagation()}
    >
      <header className="panel-header">
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          Estudio
        </h2>
        <button type="button" className="icon-button" aria-label="Cerrar Estudio" onClick={close}>
          <X aria-hidden size={20} strokeWidth={1.75} />
        </button>
      </header>

      {capture ? (
        capture.state === "habilitada" ? (
          <p className="caption capture-ok" role="status">
            Karaoke conectado: lo oyes a través del Estudio.
          </p>
        ) : (
          <p className="caption capture-notice" role="status">
            {capture.message}
          </p>
        )
      ) : null}

      {permissionNeeded ? (
        <div className="stack">
          <p>Necesitamos acceso a tu micrófono para grabarte.</p>
          <button
            type="button"
            className="primary"
            onClick={() => send({ target: "background", type: "permission:open" })}
          >
            <Mic aria-hidden size={18} strokeWidth={1.75} />
            Dar permiso
          </button>
          <p className="caption">Se abrirá una pestaña para concederlo. Después vuelve aquí.</p>
        </div>
      ) : devices === null ? (
        <p className="caption loading">
          <Loader2 aria-hidden size={16} strokeWidth={1.75} className="spin" />
          Buscando entradas de audio…
        </p>
      ) : (
        <>
          <div className="field">
            <label htmlFor={selectId}>Entrada de audio</label>
            <div className="row">
              <select
                id={selectId}
                value={selectedId ?? ""}
                onChange={(event) => onSelectChange(event.target.value)}
                disabled={devices.length === 0}
              >
                {devices.length === 0 ? <option value="">Sin entradas</option> : null}
                {devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {inputLabel(device)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="icon-button"
                aria-label="Actualizar lista de entradas"
                onClick={() => send({ target: "offscreen", type: "mic:refresh" })}
              >
                <RefreshCw aria-hidden size={18} strokeWidth={1.75} />
              </button>
            </div>
            {notice ? <p className="caption">{notice}</p> : null}
          </div>

          <div className="field">
            <span className="label" id={`${selectId}-meter`}>
              Nivel
            </span>
            <div
              className="meter"
              role="meter"
              aria-labelledby={`${selectId}-meter`}
              aria-valuemin={0}
              aria-valuemax={1}
              aria-valuenow={Number(meter.toFixed(2))}
              aria-valuetext={
                Number.isFinite(level.rmsDbfs) ? `${Math.round(level.rmsDbfs)} dBFS` : "Sin señal"
              }
            >
              <div className="meter-fill" style={{ transform: `scaleX(${meter})` }} />
              <div className="meter-peak" style={{ left: `${peakMark * 100}%` }} />
            </div>
            <p className="caption hint" aria-live="polite">
              {hint ? HINTS[hint] : ""}
            </p>
          </div>

          <div className="field">
            <div className="check">
              <input
                id={headphonesId}
                type="checkbox"
                checked={headphones}
                aria-describedby={headphonesHelpId}
                onChange={(event) => onHeadphonesChange(event.target.checked)}
              />
              <label htmlFor={headphonesId}>
                <Headphones aria-hidden size={18} strokeWidth={1.75} />
                Estoy usando auriculares
              </label>
            </div>
            <p id={headphonesHelpId} className="caption">
              Sin auriculares, el micrófono capta el karaoke que sale por los altavoces y se mezcla
              con tu voz.
            </p>
          </div>

          <div className="field">
            <button type="button" className="primary" disabled={!canTest} onClick={startTest}>
              {test.phase === "recording" ? (
                <Loader2 aria-hidden size={18} strokeWidth={1.75} className="spin" />
              ) : (
                <Mic aria-hidden size={18} strokeWidth={1.75} />
              )}
              {test.phase === "recording"
                ? `Grabando… ${test.secondsLeft}`
                : `Probar micrófono (${TEST_SECONDS} s)`}
            </button>
            {!headphones ? (
              <p className="caption">Marca que usas auriculares para hacer la prueba.</p>
            ) : null}
            {test.phase === "done" ? (
              <audio controls src={test.url} aria-label="Tu prueba de micrófono" />
            ) : null}
          </div>
        </>
      )}

      {error ? (
        <p role="alert" className="caption error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
