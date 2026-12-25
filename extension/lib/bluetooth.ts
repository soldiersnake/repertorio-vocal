import type { AudioDevice } from "./devices";

const BLUETOOTH_HINT = /bluetooth|hands-free|manos libres|headset|airpods|buds/i;

/**
 * ¿La entrada y la salida son los mismos auriculares Bluetooth? (SPEC-03 §5.4)
 * Mismo `groupId` = mismo aparato físico; la etiqueta indica que es Bluetooth.
 * En ese caso, al abrir su micrófono el sonido pasa a calidad de llamada.
 */
export function isSameBluetoothDevice(input: AudioDevice | null, output: AudioDevice | null): boolean {
  if (!input || !output) return false;
  if (!input.groupId || input.groupId !== output.groupId) return false;
  return BLUETOOTH_HINT.test(input.label) || BLUETOOTH_HINT.test(output.label);
}
