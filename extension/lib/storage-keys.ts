/** Claves de `chrome.storage`. */
export const STORAGE = {
  /** `storage.local`: entrada de audio elegida `{ deviceId, label }`. */
  audioInput: "audioInput",
  /** `storage.session`: el usuario confirmó que usa auriculares. */
  headphonesConfirmed: "headphonesConfirmed",
  /** `storage.session`: pestaña con el Estudio abierto. */
  studioTabId: "studioTabId",
  /** `storage.session`: pestaña cuyo audio (karaoke) está capturando el offscreen. */
  captureTabId: "captureTabId",
} as const;
