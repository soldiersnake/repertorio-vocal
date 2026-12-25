import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import {
  Headphones,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  PlugZap,
  X,
} from "lucide-react";
import {
  decayPeak,
  levelHint,
  meterLevel,
  SILENCE_DBFS,
  toDbfs,
  type LevelHint,
  type LevelTracker,
} from "@/lib/audio-level";
import { isSameBluetoothDevice } from "@/lib/bluetooth";
import {
  pickDevice,
  type AudioDevice,
  type DeviceKind,
  type SavedDevice,
} from "@/lib/devices";
import { isMessageFor, type CaptureState } from "@/lib/messages";
import { clampPosition, parsePosition, type Point } from "@/lib/panel-position";
import { STORAGE } from "@/lib/storage-keys";
import { DeviceSelect } from "./DeviceSelect";
import { send } from "./messaging";
import { MicTest } from "./MicTest";
import { studioState } from "./studio-state";
import { TakeSection } from "./TakeSection";

const HINTS: Record<Exclude<LevelHint, null>, string> = {
  "sin-senal":
    "No llega sonido. Revisa que la entrada correcta esté elegida y que el micrófono esté encendido.",
  saturando:
    "Estás saturando: baja la ganancia de tu interfaz o aléjate un poco del micrófono.",
};

const OUTPUT_HELP =
  "Por aquí suenan el karaoke mientras el Estudio está abierto, tus pruebas y tus tomas.";

const BLUETOOTH_NOTICE =
  "Estás usando el micrófono de tus auriculares Bluetooth: mientras esté abierto, el sonido pasa a calidad de llamada. Para escuchar mejor, usa otro micrófono (por ejemplo el del portátil).";

function isSavedDevice(value: unknown): value is NonNullable<SavedDevice> {
  return (
    typeof value === "object" &&
    value !== null &&
    "deviceId" in value &&
    "label" in value &&
    typeof value.deviceId === "string" &&
    typeof value.label === "string"
  );
}

async function readSaved(key: string): Promise<SavedDevice> {
  const stored = await chrome.storage.local.get(key);
  const value: unknown = stored[key];
  return isSavedDevice(value) ? value : null;
}

function saveDevice(key: string, device: AudioDevice): void {
  void chrome.storage.local.set({
    [key]: { deviceId: device.deviceId, label: device.label },
  });
}

type DeviceState = {
  devices: AudioDevice[] | null;
  selectedId: string | null;
  notice: string | null;
};
const EMPTY: DeviceState = { devices: null, selectedId: null, notice: null };

type PanelProps = {
  /** Devuelve el foco al botón «Estudio» al cerrar. */
  onClosed: () => void;
};

export function StudioPanel({ onClosed }: PanelProps) {
  const titleId = useId();
  const meterLabelId = useId();
  const headphonesId = useId();
  const headphonesHelpId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [permissionNeeded, setPermissionNeeded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState<DeviceState>(EMPTY);
  const [output, setOutput] = useState<DeviceState>(EMPTY);
  const [level, setLevel] = useState({
    rmsDbfs: -Infinity,
    peakHoldDbfs: -Infinity,
  });
  const [hint, setHint] = useState<LevelHint>(null);
  const trackerRef = useRef<LevelTracker>({ silentSince: null });
  const [headphones, setHeadphones] = useState(false);
  const [capture, setCapture] = useState<{
    state: CaptureState;
    message: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  // Vista reducida: solo grabar/pausar/detener, la última toma y el nivel. Se recuerda.
  const [compact, setCompact] = useState(false);
  // Posición arrastrada por el usuario; null = esquina superior derecha. Se recuerda.
  const [position, setPosition] = useState<Point | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  const close = useCallback(() => {
    studioState.setOpen(false);
    onClosed();
  }, [onClosed]);

  const selectInput = useCallback((device: AudioDevice) => {
    setInput((prev) => ({ ...prev, selectedId: device.deviceId }));
    setError(null);
    trackerRef.current = { silentSince: null };
    send({
      target: "offscreen",
      type: "mic:select",
      deviceId: device.deviceId,
    });
  }, []);

  const selectOutput = useCallback((device: AudioDevice) => {
    setOutput((prev) => ({ ...prev, selectedId: device.deviceId }));
    send({
      target: "offscreen",
      type: "output:select",
      deviceId: device.deviceId,
    });
  }, []);

  /** Aplica la memoria (SPEC-02 §4.6) a una lista nueva de dispositivos. */
  const applyDevices = useCallback(
    (kind: DeviceKind, devices: AudioDevice[]) => {
      const key = kind === "entrada" ? STORAGE.audioInput : STORAGE.audioOutput;
      const setState = kind === "entrada" ? setInput : setOutput;
      const select = kind === "entrada" ? selectInput : selectOutput;
      void readSaved(key).then((saved) => {
        const choice = pickDevice(saved, devices, kind);
        setState({
          devices,
          selectedId: choice.device?.deviceId ?? null,
          notice: choice.notice,
        });
        if (choice.save) saveDevice(key, choice.save);
        if (choice.device) select(choice.device);
      });
    },
    [selectInput, selectOutput],
  );

  // Abrir el estudio al montar, cerrarlo al desmontar (libera micrófono y captura).
  useEffect(() => {
    titleRef.current?.focus();
    send({ target: "background", type: "studio:open" });
    void chrome.storage.session
      .get(STORAGE.headphonesConfirmed)
      .then((stored) => {
        setHeadphones(stored[STORAGE.headphonesConfirmed] === true);
      });
    void chrome.storage.local
      .get([STORAGE.studioCompact, STORAGE.studioPosition])
      .then((stored) => {
        setCompact(stored[STORAGE.studioCompact] === true);
        setPosition(parsePosition(stored[STORAGE.studioPosition]));
      });
    return () => send({ target: "background", type: "studio:close" });
  }, []);

  // Mensajes del offscreen y del background.
  useEffect(() => {
    function onMessage(message: unknown) {
      if (!isMessageFor(message, "content")) return;
      switch (message.type) {
        case "mic:permission-needed":
          setPermissionNeeded(true);
          setInput(EMPTY);
          setOutput(EMPTY);
          break;
        case "mic:devices":
          setPermissionNeeded(false);
          applyDevices("entrada", message.devices);
          break;
        case "output:devices":
          applyDevices("salida", message.devices);
          break;
        case "mic:level": {
          const rmsDbfs = toDbfs(message.rms);
          const peakDbfs = toDbfs(message.peak);
          setLevel((prev) => ({
            rmsDbfs,
            peakHoldDbfs: decayPeak(
              Number.isFinite(prev.peakHoldDbfs)
                ? prev.peakHoldDbfs
                : SILENCE_DBFS,
              Number.isFinite(peakDbfs) ? peakDbfs : SILENCE_DBFS,
            ),
          }));
          const next = levelHint(
            trackerRef.current,
            { rmsDbfs, peakDbfs },
            Date.now(),
          );
          trackerRef.current = next.tracker;
          setHint(next.hint);
          break;
        }
        case "mic:error":
          setError(message.message);
          break;
        case "capture:status":
          setCapture({ state: message.state, message: message.message });
          break;
        case "studio:closed":
          studioState.setOpen(false);
          break;
      }
    }
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, [applyDevices]);

  function onHeadphonesChange(checked: boolean) {
    setHeadphones(checked);
    void chrome.storage.session.set({ [STORAGE.headphonesConfirmed]: checked });
  }

  // Las teclas pulsadas dentro del panel no llegan a los atajos de YouTube.
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    event.stopPropagation();
    if (event.key === "Escape" && !busy) close();
  }

  const meter = meterLevel(level.rmsDbfs);
  const peakMark = meterLevel(level.peakHoldDbfs);
  const findDevice = (state: DeviceState) =>
    state.devices?.find((device) => device.deviceId === state.selectedId) ??
    null;
  const bluetooth = isSameBluetoothDevice(
    findDevice(input),
    findDevice(output),
  );
  const captureOn = capture?.state === "habilitada";
  const canRecord = captureOn && headphones && input.selectedId !== null;
  const disabledReason = !captureOn
    ? "Conecta el karaoke para grabar (mira el aviso de arriba)."
    : !headphones
      ? "Marca que usas auriculares para grabar."
      : input.selectedId === null
        ? "Elige una entrada de audio."
        : null;

  // Que el panel no quede fuera de la ventana al cambiar de tamaño (vista reducida, ventana).
  const keepInside = useCallback(() => {
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition((current) =>
      current
        ? clampPosition(current, rect, {
            width: window.innerWidth,
            height: window.innerHeight,
          })
        : current,
    );
  }, []);
  useLayoutEffect(keepInside, [compact, keepInside]);
  useEffect(() => {
    window.addEventListener("resize", keepInside);
    return () => window.removeEventListener("resize", keepInside);
  }, [keepInside]);

  function onDragStart(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("button"))
      return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onDragMove(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    setPosition(
      clampPosition(
        { x: event.clientX - drag.dx, y: event.clientY - drag.dy },
        rect,
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }

  function onDragEnd() {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (position)
      void chrome.storage.local.set({ [STORAGE.studioPosition]: position });
  }

  // Doble clic en la cabecera: vuelve a la esquina de siempre.
  function resetPosition(event: MouseEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest("button"))
      return;
    setPosition(null);
    void chrome.storage.local.remove(STORAGE.studioPosition);
  }

  function toggleCompact() {
    const next = !compact;
    setCompact(next);
    void chrome.storage.local.set({ [STORAGE.studioCompact]: next });
  }

  return (
    <section
      ref={panelRef}
      className={compact ? "panel panel--compact" : "panel"}
      style={
        position
          ? { left: position.x, top: position.y, right: "auto" }
          : undefined
      }
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => event.stopPropagation()}
      onKeyPress={(event) => event.stopPropagation()}
    >
      <header
        className="panel-header drag-handle"
        title="Arrastra para mover el Estudio · doble clic para volver a la esquina"
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        onDoubleClick={resetPosition}
      >
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          Estudio
        </h2>
        <div className="header-actions">
          <button
            type="button"
            className="icon-button"
            aria-label={compact ? "Ampliar Estudio" : "Reducir Estudio"}
            title={compact ? "Ampliar" : "Reducir"}
            aria-pressed={compact}
            onClick={toggleCompact}
          >
            {compact ? (
              <Maximize2 aria-hidden size={18} strokeWidth={1.75} />
            ) : (
              <Minimize2 aria-hidden size={18} strokeWidth={1.75} />
            )}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar Estudio"
            title="Cerrar"
            onClick={close}
            disabled={busy}
          >
            <X aria-hidden size={20} strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {capture ? (
        <p
          className={
            captureOn ? "capture capture--ok full-only" : "capture capture--off"
          }
          role="status"
        >
          <PlugZap aria-hidden size={18} strokeWidth={1.75} />
          {captureOn
            ? "Karaoke conectado: lo oyes a través del Estudio."
            : capture.message}
        </p>
      ) : null}

      {permissionNeeded ? (
        <div className="stack">
          <p>Necesitamos acceso a tu micrófono para grabarte.</p>
          <button
            type="button"
            className="primary"
            onClick={() =>
              send({ target: "background", type: "permission:open" })
            }
          >
            <Mic aria-hidden size={18} strokeWidth={1.75} />
            Dar permiso
          </button>
          <p className="caption">
            Se abrirá una pestaña para concederlo. Después vuelve aquí.
          </p>
        </div>
      ) : input.devices === null ? (
        <p className="caption loading">
          <Loader2 aria-hidden size={16} strokeWidth={1.75} className="spin" />
          Buscando dispositivos de audio…
        </p>
      ) : (
        <div className="columns">
          <div className="col">
            <h3 className="group-title full-only">Grabar</h3>
            <div className="field full-only">
              <div className="check">
                <input
                  id={headphonesId}
                  type="checkbox"
                  checked={headphones}
                  disabled={busy}
                  aria-describedby={headphonesHelpId}
                  onChange={(event) => onHeadphonesChange(event.target.checked)}
                />
                <label htmlFor={headphonesId}>
                  <Headphones aria-hidden size={18} strokeWidth={1.75} />
                  Estoy usando auriculares
                </label>
              </div>
              <p id={headphonesHelpId} className="caption">
                Sin auriculares, el micrófono capta el karaoke que sale por los
                altavoces y se mezcla con tu voz.
              </p>
            </div>

            <TakeSection
              canRecord={canRecord}
              disabledReason={disabledReason}
              onBusyChange={setBusy}
            />
          </div>

          <div className="col col-config">
            <h3 className="group-title full-only">Configuración de audio</h3>

            <div className="full-only">
              <DeviceSelect
                label="Entrada de audio"
                devices={input.devices}
                selectedId={input.selectedId}
                notice={input.notice}
                disabled={busy}
                onSelect={(device) => {
                  setInput((prev) => ({ ...prev, notice: null }));
                  saveDevice(STORAGE.audioInput, device);
                  selectInput(device);
                }}
                onRefresh={() =>
                  send({ target: "offscreen", type: "mic:refresh" })
                }
              />
            </div>

            <div className="field">
              <span className="label" id={meterLabelId}>
                Nivel
              </span>
              <div
                className="meter"
                role="meter"
                aria-labelledby={meterLabelId}
                aria-valuemin={0}
                aria-valuemax={1}
                aria-valuenow={Number(meter.toFixed(2))}
                aria-valuetext={
                  Number.isFinite(level.rmsDbfs)
                    ? `${Math.round(level.rmsDbfs)} dBFS`
                    : "Sin señal"
                }
              >
                <div
                  className="meter-fill"
                  style={{ transform: `scaleX(${meter})` }}
                />
                <div
                  className="meter-peak"
                  style={{ left: `${peakMark * 100}%` }}
                />
              </div>
              <p className="caption hint full-only" aria-live="polite">
                {hint ? HINTS[hint] : ""}
              </p>
            </div>

            {output.devices ? (
              <div className="full-only">
                <DeviceSelect
                  label="Salida de audio"
                  devices={output.devices}
                  selectedId={output.selectedId}
                  notice={output.notice}
                  help={OUTPUT_HELP}
                  disabled={busy}
                  onSelect={(device) => {
                    setOutput((prev) => ({ ...prev, notice: null }));
                    saveDevice(STORAGE.audioOutput, device);
                    selectOutput(device);
                  }}
                  onRefresh={() =>
                    send({ target: "offscreen", type: "mic:refresh" })
                  }
                />
              </div>
            ) : null}

            {bluetooth ? (
              <p className="caption notice full-only" role="status">
                {BLUETOOTH_NOTICE}
              </p>
            ) : null}

            {!busy ? (
              <div className="full-only">
                <MicTest
                  enabled={headphones && input.selectedId !== null}
                  headphones={headphones}
                />
              </div>
            ) : null}

            {/* SPEC-04 Paso 1 (temporal): prueba de descarga desde una pestaña en segundo plano. */}
            <button
              type="button"
              className="secondary full-only"
              onClick={() => send({ target: "background", type: "download:test" })}
            >
              Probar descarga (temporal)
            </button>
          </div>
        </div>
      )}

      {error ? (
        <p role="alert" className="caption error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
