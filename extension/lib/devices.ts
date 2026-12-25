/** Dispositivo de audio tal como lo enumera el navegador. */
export type AudioDevice = { deviceId: string; label: string; groupId: string };
/** Entrada de audio (micrófono, interfaz…). */
export type AudioInput = AudioDevice;
/** Salida de audio (auriculares, altavoces, interfaz…). */
export type AudioOutput = AudioDevice;

export type SavedDevice = { deviceId: string; label: string } | null;

export type DeviceKind = "entrada" | "salida";

export type DeviceChoice<T extends { deviceId: string; label: string }> = {
  /** Dispositivo a usar; `null` si no hay ninguno conectado. */
  device: T | null;
  /** Aviso para el usuario cuando no se pudo usar el guardado. */
  notice: string | null;
  /** Lo que hay que guardar tras la elección (o `null` para no tocarlo). */
  save: T | null;
};

const DEFAULT_ID = "default";

/** El dispositivo que el sistema marca como predeterminado, o el primero de la lista. */
function defaultDevice<T extends { deviceId: string }>(available: T[]): T | null {
  return available.find((device) => device.deviceId === DEFAULT_ID) ?? available[0] ?? null;
}

/**
 * Elige el dispositivo a usar a partir del guardado (SPEC-02 §4.6, también salidas en SPEC-03):
 * 1. mismo `deviceId`; 2. misma etiqueta (Chrome a veces cambia los ID);
 * 3. el predeterminado, avisando de que el guardado no está.
 */
export function pickDevice<T extends { deviceId: string; label: string }>(
  saved: SavedDevice,
  available: T[],
  kind: DeviceKind = "entrada",
): DeviceChoice<T> {
  if (available.length === 0) {
    return {
      device: null,
      notice:
        kind === "entrada"
          ? "No encontramos ninguna entrada de audio. Conecta un micrófono y pulsa «Actualizar»."
          : "No encontramos ninguna salida de audio. Conecta unos auriculares y pulsa «Actualizar».",
      save: null,
    };
  }
  if (!saved) return { device: defaultDevice(available), notice: null, save: null };

  const byId = available.find((device) => device.deviceId === saved.deviceId);
  if (byId) return { device: byId, notice: null, save: null };

  const byLabel = saved.label ? available.find((device) => device.label === saved.label) : undefined;
  if (byLabel) return { device: byLabel, notice: null, save: byLabel };

  const name = saved.label || (kind === "entrada" ? "la entrada que elegiste" : "la salida que elegiste");
  return {
    device: defaultDevice(available),
    notice: `No encontramos «${name}». Usamos la ${kind} predeterminada.`,
    save: null,
  };
}

/** Nombre visible de un dispositivo; sin permiso Chrome entrega etiquetas vacías. */
export function deviceLabel(device: { label: string }): string {
  return device.label || "Dispositivo sin nombre";
}
