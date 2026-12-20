import { describe, expect, it } from "vitest";
import { isSameBluetoothDevice } from "./bluetooth";

const focusIn = { deviceId: "i1", label: "Analogue 1 + 2 (Focusrite USB Audio)", groupId: "f" };
const focusOut = { deviceId: "o1", label: "Speakers (Focusrite USB Audio)", groupId: "f" };
const podsIn = { deviceId: "i2", label: "Micrófono (AirPods de Mariano) Hands-Free", groupId: "p" };
const podsOut = { deviceId: "o2", label: "Auriculares (AirPods de Mariano)", groupId: "p" };
const laptopIn = { deviceId: "i3", label: "Micrófono del portátil", groupId: "l" };

describe("isSameBluetoothDevice", () => {
  it("avisa con los mismos auriculares Bluetooth como entrada y salida", () => {
    expect(isSameBluetoothDevice(podsIn, podsOut)).toBe(true);
  });

  it("no avisa con una interfaz de audio aunque sea el mismo aparato", () => {
    expect(isSameBluetoothDevice(focusIn, focusOut)).toBe(false);
  });

  it("no avisa si el micrófono es otro aparato", () => {
    expect(isSameBluetoothDevice(laptopIn, podsOut)).toBe(false);
  });

  it("no avisa sin datos suficientes", () => {
    expect(isSameBluetoothDevice(null, podsOut)).toBe(false);
    expect(isSameBluetoothDevice({ ...podsIn, groupId: "" }, { ...podsOut, groupId: "" })).toBe(false);
  });
});
