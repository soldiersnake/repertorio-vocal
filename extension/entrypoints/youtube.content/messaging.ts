import type { BackgroundMessage, OffscreenMessage } from "@/lib/messages";

/** Envía un mensaje al background o al offscreen; si nadie escucha, se ignora. */
export function send(message: BackgroundMessage | OffscreenMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => {
    // Extensión recargada o sin receptor.
  });
}
