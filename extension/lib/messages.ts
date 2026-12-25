import type { AudioInput, AudioOutput } from "./devices";

export type Target = "background" | "offscreen" | "content";

type Base<T extends Target> = { target: T };

/** Estado de la captura del audio de la pestaña (karaoke). */
export type CaptureState = "habilitada" | "no-habilitada" | "error";

/** Qué se reproduce: la prueba de micrófono o la última toma. */
export type PlaybackSource = "test" | "take";

/** Datos de una toma grabada; el audio se queda en el offscreen. */
export type TakeInfo = { durationMs: number; videoId: string | null; startSecond: number };

/** Mensajes que recibe el background. */
export type BackgroundMessage = Base<"background"> &
  (
    | { type: "studio:open" }
    | { type: "studio:close" }
    | { type: "permission:open" }
    | { type: "permission:granted" }
    | { type: "download:test" }
  );

/** Mensajes que recibe el documento offscreen. */
export type OffscreenMessage = Base<"offscreen"> &
  (
    | { type: "mic:start" }
    | { type: "mic:refresh" }
    | { type: "mic:select"; deviceId: string }
    | { type: "mic:test:start" }
    | { type: "capture:start"; streamId: string }
    | { type: "capture:stop" }
    | { type: "output:select"; deviceId: string }
    | { type: "take:start"; videoId: string | null; startSecond: number }
    | { type: "take:pause" }
    | { type: "take:resume" }
    | { type: "take:stop" }
    | { type: "playback:play"; source: PlaybackSource; voiceOnly: boolean }
    | { type: "playback:voice-only"; voiceOnly: boolean }
    | { type: "playback:stop" }
  );

/** Mensajes que recibe el panel (content script). */
export type ContentMessage = Base<"content"> &
  (
    | { type: "mic:devices"; devices: AudioInput[] }
    | { type: "output:devices"; devices: AudioOutput[] }
    | { type: "mic:level"; rms: number; peak: number }
    | { type: "mic:test:result"; durationMs: number }
    | { type: "mic:error"; message: string }
    | { type: "mic:permission-needed" }
    | { type: "studio:closed" }
    | { type: "action:toggle" }
    | { type: "take:shortcut"; action: ShortcutAction }
    | { type: "capture:status"; state: CaptureState; message: string | null }
    | { type: "take:recorded"; take: TakeInfo }
    | { type: "take:error"; message: string }
    | { type: "playback:progress"; source: PlaybackSource; positionMs: number; durationMs: number }
    | { type: "playback:ended"; source: PlaybackSource }
  );

export type StudioMessage = BackgroundMessage | OffscreenMessage | ContentMessage;

/** Atajos de teclado de la toma (`chrome.commands`): grabar/detener y pausar/reanudar. */
export type ShortcutAction = "record" | "pause";

/** Nombre del comando en el manifest → acción de la toma. */
export const SHORTCUT_COMMANDS: Readonly<Record<string, ShortcutAction>> = {
  "take-record": "record",
  "take-pause": "pause",
};

const TYPES: Record<Target, readonly string[]> = {
  background: ["studio:open", "studio:close", "permission:open", "permission:granted", "download:test"],
  offscreen: [
    "mic:start",
    "mic:refresh",
    "mic:select",
    "mic:test:start",
    "capture:start",
    "capture:stop",
    "output:select",
    "take:start",
    "take:pause",
    "take:resume",
    "take:stop",
    "playback:play",
    "playback:voice-only",
    "playback:stop",
  ],
  content: [
    "mic:devices",
    "output:devices",
    "mic:level",
    "mic:test:result",
    "mic:error",
    "mic:permission-needed",
    "studio:closed",
    "action:toggle",
    "take:shortcut",
    "capture:status",
    "take:recorded",
    "take:error",
    "playback:progress",
    "playback:ended",
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDeviceList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (d) =>
        isRecord(d) &&
        typeof d.deviceId === "string" &&
        typeof d.label === "string" &&
        typeof d.groupId === "string",
    )
  );
}

const isSource = (value: unknown): boolean => value === "test" || value === "take";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** ¿Es un mensaje de la extensión dirigido a `target`? Comprueba también los campos de cada tipo. */
export function isMessageFor<T extends Target>(
  value: unknown,
  target: T,
): value is Extract<StudioMessage, { target: T }> {
  if (!isRecord(value) || value.target !== target || typeof value.type !== "string") return false;
  if (!TYPES[target].includes(value.type)) return false;
  switch (value.type) {
    case "mic:select":
    case "output:select":
      return typeof value.deviceId === "string";
    case "mic:level":
      return isNumber(value.rms) && isNumber(value.peak);
    case "mic:test:result":
      return isNumber(value.durationMs);
    case "mic:error":
    case "take:error":
      return typeof value.message === "string";
    case "mic:devices":
    case "output:devices":
      return isDeviceList(value.devices);
    case "capture:start":
      return typeof value.streamId === "string" && value.streamId.length > 0;
    case "capture:status":
      return (
        (value.state === "habilitada" || value.state === "no-habilitada" || value.state === "error") &&
        (value.message === null || typeof value.message === "string")
      );
    case "take:start":
      return (value.videoId === null || typeof value.videoId === "string") && isNumber(value.startSecond);
    case "take:recorded":
      return (
        isRecord(value.take) &&
        isNumber(value.take.durationMs) &&
        (value.take.videoId === null || typeof value.take.videoId === "string") &&
        isNumber(value.take.startSecond)
      );
    case "playback:play":
      return isSource(value.source) && typeof value.voiceOnly === "boolean";
    case "playback:voice-only":
      return typeof value.voiceOnly === "boolean";
    case "playback:progress":
      return isSource(value.source) && isNumber(value.positionMs) && isNumber(value.durationMs);
    case "playback:ended":
      return isSource(value.source);
    case "take:shortcut":
      return value.action === "record" || value.action === "pause";
    default:
      return true;
  }
}

/** Traduce el nombre de un error de `getUserMedia` a un texto legible. */
export function micErrorMessage(name: string): string {
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "No tenemos permiso para usar el micrófono. Pulsa «Dar permiso» y acéptalo.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No encontramos esa entrada de audio. Puede que se haya desconectado: pulsa «Actualizar».";
    case "NotReadableError":
    case "AbortError":
      return "Otra aplicación está usando el micrófono. Ciérrala o elige otra entrada.";
    default:
      return "No se pudo abrir la entrada de audio. Inténtalo de nuevo.";
  }
}
