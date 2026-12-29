import type { AudioInput, AudioOutput } from "./devices";
import type { MixSettings } from "./mix-settings";
import { isDownloadFormat, type DownloadFormat, type TakeSummary } from "./takes";

export type Target = "background" | "offscreen" | "content";

type Base<T extends Target> = { target: T };

/** Estado de la captura del audio de la pestaña (karaoke). */
export type CaptureState = "habilitada" | "no-habilitada" | "error";

/** Qué se reproduce: la prueba de micrófono o la última toma. */
export type PlaybackSource = "test" | "take";

/** La toma que está lista en el reproductor. `id` null = no se pudo guardar (solo en memoria). */
export type ReadyTake = {
  id: string | null;
  name: string;
  durationMs: number;
  /** Retraso del equipo medido al grabar (SPEC-05.1 L2); 0 si no se pudo medir. */
  measuredLatencyMs: number;
} & MixSettings;

/** Totales de todas las tomas guardadas (SPEC-04 §5.7). */
export type TakesUsageInfo = { takesCount: number; bytes: number; freeBytes: number | null; expiringSoon: number };

/** Mensajes que recibe el background. */
export type BackgroundMessage = Base<"background"> &
  (
    | { type: "studio:open" }
    | { type: "studio:close" }
    | { type: "permission:open" }
    | { type: "permission:granted" }
    | { type: "take:download"; id: string; format: DownloadFormat }
    | { type: "download:done" }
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
    | {
        type: "take:start";
        videoId: string | null;
        videoTitle: string;
        startSecond: number;
        /** Sincronía por defecto guardada por el usuario; null: usar el retraso medido (L3). */
        latencyMs: number | null;
      }
    | { type: "take:pause" }
    | { type: "take:resume" }
    | { type: "take:stop" }
    | { type: "playback:play"; source: PlaybackSource; fromMs?: number }
    | { type: "playback:seek"; positionMs: number }
    | { type: "playback:pause" }
    | { type: "playback:mix"; mix: MixSettings }
    | { type: "take:mix"; id: string; mix: MixSettings }
    | { type: "playback:stop" }
    | { type: "takes:list"; videoId: string | null }
    | { type: "take:load"; id: string }
    | { type: "take:rename"; id: string; name: string }
    | { type: "take:keep"; id: string; keep: boolean }
    | { type: "take:delete"; id: string }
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
    | { type: "take:ready"; take: ReadyTake }
    | { type: "take:save-error"; message: string }
    | { type: "takes:list:result"; videoId: string | null; takes: TakeSummary[]; usage: TakesUsageInfo }
    | { type: "takes:changed" }
    | { type: "take:error"; message: string }
    | { type: "playback:progress"; source: PlaybackSource; positionMs: number; durationMs: number }
    | { type: "playback:ended"; source: PlaybackSource }
    | { type: "playback:paused"; source: PlaybackSource; positionMs: number }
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
  background: ["studio:open", "studio:close", "permission:open", "permission:granted", "take:download", "download:done"],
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
    "playback:mix",
    "take:mix",
    "playback:stop",
    "playback:seek",
    "playback:pause",
    "takes:list",
    "take:load",
    "take:rename",
    "take:keep",
    "take:delete",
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
    "take:ready",
    "take:save-error",
    "takes:list:result",
    "takes:changed",
    "take:error",
    "playback:progress",
    "playback:ended",
    "playback:paused",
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
const isVideoId = (value: unknown): boolean => value === null || typeof value === "string";
const isId = (value: unknown): boolean => typeof value === "string" && value.length > 0;

function isMix(value: unknown): boolean {
  return isRecord(value) && isNumber(value.voiceGain) && isNumber(value.trackGain) && isNumber(value.latencyMs);
}

function isTakeSummary(value: unknown): boolean {
  return (
    isRecord(value) &&
    isId(value.id) &&
    typeof value.name === "string" &&
    isNumber(value.number) &&
    isNumber(value.createdAt) &&
    typeof value.keep === "boolean" &&
    (value.downloadedAt === null || isNumber(value.downloadedAt)) &&
    isNumber(value.durationMs) &&
    isNumber(value.bytes)
  );
}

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
      return (
        isVideoId(value.videoId) &&
        typeof value.videoTitle === "string" &&
        isNumber(value.startSecond) &&
        (value.latencyMs === null || isNumber(value.latencyMs))
      );
    case "take:ready":
      return (
        isRecord(value.take) &&
        (value.take.id === null || typeof value.take.id === "string") &&
        typeof value.take.name === "string" &&
        isNumber(value.take.durationMs) &&
        isNumber(value.take.measuredLatencyMs) &&
        isMix(value.take)
      );
    case "take:save-error":
      return typeof value.message === "string";
    case "takes:list":
      return isVideoId(value.videoId);
    case "takes:list:result":
      return (
        isVideoId(value.videoId) &&
        Array.isArray(value.takes) &&
        value.takes.every(isTakeSummary) &&
        isRecord(value.usage) &&
        isNumber(value.usage.takesCount) &&
        isNumber(value.usage.bytes) &&
        (value.usage.freeBytes === null || isNumber(value.usage.freeBytes)) &&
        isNumber(value.usage.expiringSoon)
      );
    case "take:load":
    case "take:delete":
      return isId(value.id);
    case "take:rename":
      return isId(value.id) && typeof value.name === "string";
    case "take:keep":
      return isId(value.id) && typeof value.keep === "boolean";
    case "take:download":
      return isId(value.id) && isDownloadFormat(value.format);
    case "playback:play":
      return isSource(value.source) && (value.fromMs === undefined || isNumber(value.fromMs));
    case "playback:seek":
      return isNumber(value.positionMs);
    case "playback:paused":
      return isSource(value.source) && isNumber(value.positionMs);
    case "playback:mix":
      return isMix(value.mix);
    case "take:mix":
      return isId(value.id) && isMix(value.mix);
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
