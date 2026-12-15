/** Claves de `chrome.storage`. */
export const STORAGE = {
  /** `storage.local`: entrada de audio elegida `{ deviceId, label }`. */
  audioInput: "audioInput",
  /** `storage.session`: el usuario confirmó que usa auriculares. */
  headphonesConfirmed: "headphonesConfirmed",
  /** `storage.session`: pestaña con el Estudio abierto. */
  studioTabId: "studioTabId",
} as const;
