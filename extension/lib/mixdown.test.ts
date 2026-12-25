import { describe, expect, it } from "vitest";
import { delayInSamples, mixLength, mixRange, type MixInput } from "./mixdown";

/** Silencio con un impulso en la muestra `at`. */
function impulse(length: number, at: number, value = 0.5): Float32Array {
  const data = new Float32Array(length);
  data[at] = value;
  return data;
}

describe("mixdown", () => {
  it("la longitud incluye el retardo de la pista que empieza más tarde", () => {
    const input: MixInput = { voice: [new Float32Array(100)], track: [new Float32Array(90)], voiceDelay: 0, trackDelay: 20 };
    expect(mixLength(input)).toBe(110);
  });

  it("convierte milisegundos de retardo a muestras", () => {
    expect(delayInSamples(12, 48_000)).toBe(576);
    expect(delayInSamples(-3, 48_000)).toBe(0);
  });

  it("alinea cada pista con su retardo y la voz mono suena en los dos canales", () => {
    const input: MixInput = {
      voice: [impulse(100, 10)],
      track: [impulse(100, 10, 0.25), impulse(100, 10, 0.25)],
      voiceDelay: 0,
      trackDelay: 30,
    };
    const [left, right] = mixRange(input, 0, mixLength(input));
    expect(left[10]).toBeCloseTo(0.5);
    expect(right[10]).toBeCloseTo(0.5);
    expect(left[40]).toBeCloseTo(0.25);
    expect(left[25]).toBe(0);
  });

  it("los tramos encadenados dan lo mismo que la mezcla entera", () => {
    const input: MixInput = {
      voice: [impulse(1000, 499)],
      track: [impulse(1000, 3)],
      voiceDelay: 7,
      trackDelay: 0,
    };
    const whole = mixRange(input, 0, mixLength(input))[0];
    const first = mixRange(input, 0, 500)[0];
    const second = mixRange(input, 500, mixLength(input) - 500)[0];
    expect([...first, ...second]).toEqual([...whole]);
    expect(whole[506]).toBeCloseTo(0.5);
  });

  it("recorta la suma a [-1, 1]", () => {
    const loud = new Float32Array([0.8, -0.9]);
    const [left] = mixRange({ voice: [loud], track: [loud], voiceDelay: 0, trackDelay: 0 }, 0, 2);
    expect([...left]).toEqual([1, -1]);
  });
});
