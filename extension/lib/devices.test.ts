import { describe, expect, it } from "vitest";
import { inputLabel, pickDevice, type AudioInput } from "./devices";

const DEFAULT: AudioInput = { deviceId: "default", label: "Predeterminado - Micrófono del portátil" };
const LAPTOP: AudioInput = { deviceId: "a1", label: "Micrófono del portátil" };
const FOCUSRITE: AudioInput = { deviceId: "b2", label: "Focusrite USB Audio" };

describe("pickDevice", () => {
  it("sin nada guardado usa la predeterminada", () => {
    const choice = pickDevice(null, [LAPTOP, DEFAULT, FOCUSRITE]);
    expect(choice.device).toEqual(DEFAULT);
    expect(choice.notice).toBeNull();
  });

  it("usa la guardada si sigue con el mismo ID", () => {
    const choice = pickDevice(FOCUSRITE, [DEFAULT, LAPTOP, FOCUSRITE]);
    expect(choice.device).toEqual(FOCUSRITE);
    expect(choice.save).toBeNull();
  });

  it("si cambió el ID pero la etiqueta es la misma, la usa y la vuelve a guardar", () => {
    const moved = { ...FOCUSRITE, deviceId: "c3" };
    const choice = pickDevice(FOCUSRITE, [DEFAULT, moved]);
    expect(choice.device).toEqual(moved);
    expect(choice.save).toEqual(moved);
    expect(choice.notice).toBeNull();
  });

  it("si está desconectada vuelve a la predeterminada y avisa", () => {
    const choice = pickDevice(FOCUSRITE, [LAPTOP, DEFAULT]);
    expect(choice.device).toEqual(DEFAULT);
    expect(choice.notice).toBe("No encontramos «Focusrite USB Audio». Usamos la entrada predeterminada.");
  });

  it("sin predeterminada usa la primera de la lista", () => {
    expect(pickDevice(null, [LAPTOP, FOCUSRITE]).device).toEqual(LAPTOP);
  });

  it("sin entradas no elige ninguna y lo explica", () => {
    const choice = pickDevice(FOCUSRITE, []);
    expect(choice.device).toBeNull();
    expect(choice.notice).toMatch(/Conecta un micrófono/);
  });
});

describe("inputLabel", () => {
  it("da un nombre a las entradas sin etiqueta", () => {
    expect(inputLabel({ deviceId: "x", label: "" })).toBe("Entrada sin nombre");
    expect(inputLabel(FOCUSRITE)).toBe("Focusrite USB Audio");
  });
});
