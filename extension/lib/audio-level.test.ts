import { describe, expect, it } from "vitest";
import { decayPeak, levelHint, meterLevel, peak, rms, toDbfs } from "./audio-level";

function sine(amplitude: number, length = 2048): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * i) / 64);
  return out;
}

describe("rms y peak", () => {
  it("el silencio vale 0", () => {
    expect(rms(new Float32Array(512))).toBe(0);
    expect(peak(new Float32Array(512))).toBe(0);
    expect(rms(new Float32Array(0))).toBe(0);
  });

  it("un seno a media escala tiene pico 0.5 y RMS 0.5/√2", () => {
    const wave = sine(0.5);
    expect(peak(wave)).toBeCloseTo(0.5, 3);
    expect(rms(wave)).toBeCloseTo(0.5 / Math.SQRT2, 3);
  });
});

describe("toDbfs", () => {
  it("convierte amplitudes a dBFS", () => {
    expect(toDbfs(1)).toBe(0);
    expect(toDbfs(0.5)).toBeCloseTo(-6.02, 2);
    expect(toDbfs(0)).toBe(-Infinity);
  });

  it("nunca pasa de 0 dBFS", () => {
    expect(toDbfs(1.4)).toBe(0);
  });
});

describe("meterLevel", () => {
  it("va de 0 en −60 dBFS a 1 en 0 dBFS", () => {
    expect(meterLevel(-Infinity)).toBe(0);
    expect(meterLevel(-80)).toBe(0);
    expect(meterLevel(-60)).toBe(0);
    expect(meterLevel(-30)).toBeCloseTo(0.5);
    expect(meterLevel(0)).toBe(1);
  });
});

describe("levelHint", () => {
  const quiet = { rmsDbfs: -70, peakDbfs: -65 };
  const voice = { rmsDbfs: -20, peakDbfs: -8 };

  it("no avisa con señal normal", () => {
    expect(levelHint({ silentSince: null }, voice, 0).hint).toBeNull();
  });

  it("avisa de falta de señal solo tras 3 s seguidos", () => {
    let state = levelHint({ silentSince: null }, quiet, 1000);
    expect(state.hint).toBeNull();
    state = levelHint(state.tracker, quiet, 3500);
    expect(state.hint).toBeNull();
    state = levelHint(state.tracker, quiet, 4000);
    expect(state.hint).toBe("sin-senal");
  });

  it("un momento con señal reinicia la cuenta de silencio", () => {
    let state = levelHint({ silentSince: null }, quiet, 0);
    state = levelHint(state.tracker, voice, 2000);
    state = levelHint(state.tracker, quiet, 2500);
    state = levelHint(state.tracker, quiet, 5000);
    expect(state.hint).toBeNull();
  });

  it("avisa de saturación con un pico de −1 dBFS o más", () => {
    expect(levelHint({ silentSince: null }, { rmsDbfs: -6, peakDbfs: -0.5 }, 0).hint).toBe(
      "saturando",
    );
  });
});

describe("decayPeak", () => {
  it("sube al instante y baja despacio", () => {
    expect(decayPeak(-20, -10)).toBe(-10);
    expect(decayPeak(-10, -40)).toBe(-11.5);
    expect(decayPeak(-10, -10.5)).toBe(-10.5);
  });
});
