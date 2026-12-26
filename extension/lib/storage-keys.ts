/** Claves de `chrome.storage`. */
export const STORAGE = {
  /** `storage.local`: entrada de audio elegida `{ deviceId, label }`. */
  audioInput: "audioInput",
  /** `storage.local`: salida de audio elegida `{ deviceId, label }` (D12). */
  audioOutput: "audioOutput",
  /** `storage.local`: el Estudio se muestra en vista reducida. */
  studioCompact: "studioCompact",
  /** `storage.local`: posición `{ x, y }` del panel si el usuario lo arrastró. */
  studioPosition: "studioPosition",
  /** `storage.local`: ya se mostró el aviso de que las tomas se borran al desinstalar (SPEC-04 G10). */
  uninstallNoticeSeen: "uninstallNoticeSeen",
  /** `storage.local`: sincronía (ms) con que empiezan las tomas nuevas (SPEC-05 M5). */
  defaultLatencyMs: "defaultLatencyMs",
  /** `storage.session`: el usuario confirmó que usa auriculares. */
  headphonesConfirmed: "headphonesConfirmed",
  /** `storage.session`: pestaña con el Estudio abierto. */
  studioTabId: "studioTabId",
  /** `storage.session`: pestaña cuyo audio (karaoke) está capturando el offscreen. */
  captureTabId: "captureTabId",
} as const;
