export type AudioInput = { deviceId: string; label: string };

export type SavedInput = { deviceId: string; label: string } | null;

export type DeviceChoice = {
  /** Entrada a usar; `null` si no hay ninguna conectada. */
  device: AudioInput | null;
  /** Aviso para el usuario cuando no se pudo usar la guardada. */
  notice: string | null;
  /** Lo que hay que guardar tras la elección (o `null` para no tocarlo). */
  save: SavedInput;
};

const DEFAULT_ID = "default";

/** La entrada que el sistema marca como predeterminada, o la primera de la lista. */
function defaultInput(available: AudioInput[]): AudioInput | null {
  return available.find((input) => input.deviceId === DEFAULT_ID) ?? available[0] ?? null;
}

/**
 * Elige la entrada de audio a usar a partir de la guardada (SPEC-02 §4.6):
 * 1. mismo `deviceId`; 2. misma etiqueta (Chrome a veces cambia los ID);
 * 3. la predeterminada, avisando de que la guardada no está.
 */
export function pickDevice(saved: SavedInput, available: AudioInput[]): DeviceChoice {
  if (available.length === 0) {
    return {
      device: null,
      notice: "No encontramos ninguna entrada de audio. Conecta un micrófono y pulsa «Actualizar».",
      save: null,
    };
  }
  if (!saved) return { device: defaultInput(available), notice: null, save: null };

  const byId = available.find((input) => input.deviceId === saved.deviceId);
  if (byId) return { device: byId, notice: null, save: null };

  const byLabel = saved.label ? available.find((input) => input.label === saved.label) : undefined;
  if (byLabel) return { device: byLabel, notice: null, save: byLabel };

  const fallback = defaultInput(available);
  const name = saved.label || "la entrada que elegiste";
  return {
    device: fallback,
    notice: `No encontramos «${name}». Usamos la entrada predeterminada.`,
    save: null,
  };
}

/** Nombre visible de una entrada; sin permiso Chrome entrega etiquetas vacías. */
export function inputLabel(input: AudioInput): string {
  if (!input.label) return "Entrada sin nombre";
  return input.label;
}
