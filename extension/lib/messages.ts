import type { AudioInput } from "./devices";

export type Target = "background" | "offscreen" | "content";

type Base<T extends Target> = { target: T };

/** Mensajes que reciben el background. */
export type BackgroundMessage = Base<"background"> &
  (
    | { type: "studio:open" }
    | { type: "studio:close" }
    | { type: "permission:open" }
    | { type: "permission:granted" }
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
  );

/** Mensajes que recibe el panel (content script). */
export type ContentMessage = Base<"content"> &
  (
    | { type: "mic:devices"; devices: AudioInput[] }
    | { type: "mic:level"; rms: number; peak: number }
    | { type: "mic:test:result"; base64: string; mimeType: string }
    | { type: "mic:error"; message: string }
    | { type: "mic:permission-needed" }
    | { type: "studio:closed" }
    | { type: "action:toggle" }
    | { type: "capture:status"; state: CaptureState; message: string | null }
  );

/** Estado de la captura del audio de la pestaña (karaoke). */
export type CaptureState = "habilitada" | "no-habilitada" | "error";

export type StudioMessage = BackgroundMessage | OffscreenMessage | ContentMessage;

const TYPES: Record<Target, readonly string[]> = {
  background: ["studio:open", "studio:close", "permission:open", "permission:granted"],
  offscreen: [
    "mic:start",
    "mic:refresh",
    "mic:select",
    "mic:test:start",
    "capture:start",
    "capture:stop",
  ],
  content: [
    "mic:devices",
    "mic:level",
    "mic:test:result",
    "mic:error",
    "mic:permission-needed",
    "studio:closed",
    "action:toggle",
    "capture:status",
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
      return typeof value.deviceId === "string";
    case "mic:level":
      return typeof value.rms === "number" && typeof value.peak === "number";
    case "mic:test:result":
      return typeof value.base64 === "string" && typeof value.mimeType === "string";
    case "mic:error":
      return typeof value.message === "string";
    case "capture:start":
      return typeof value.streamId === "string" && value.streamId.length > 0;
    case "capture:status":
      return (
        (value.state === "habilitada" || value.state === "no-habilitada" || value.state === "error") &&
        (value.message === null || typeof value.message === "string")
      );
    case "mic:devices":
      return (
        Array.isArray(value.devices) &&
        value.devices.every(
          (d) => isRecord(d) && typeof d.deviceId === "string" && typeof d.label === "string",
        )
      );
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
