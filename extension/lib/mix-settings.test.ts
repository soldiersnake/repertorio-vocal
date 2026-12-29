import { describe, expect, it } from "vitest";
import {
  clampGain,
  clampLatency,
  delaysWithLatency,
  gainLabel,
  latencyLabel,
  measuredLatencyMs,
  withMixDefaults,
} from "./mix-settings";

describe("límites y pasos", () => {
  it("volumen entre 0 y 1,5, en pasos de 0,05", () => {
    expect(clampGain(1.23)).toBe(1.25);
    expect(clampGain(2)).toBe(1.5);
    expect(clampGain(-1)).toBe(0);
    expect(clampGain(0.05 * 21)).toBe(1.05);
    expect(clampGain(Number.NaN)).toBe(1);
  });

  it("sincronía entre −500 y 500 ms, en pasos de 5", () => {
    expect(clampLatency(12)).toBe(10);
    expect(clampLatency(13)).toBe(15);
    expect(clampLatency(-999)).toBe(-500);
    expect(clampLatency(Number.NaN)).toBe(0);
  });
});

describe("withMixDefaults", () => {
  it("las tomas de versiones anteriores se abren al 100 % y 0 ms", () => {
    expect(withMixDefaults({ id: "t1" })).toEqual({ id: "t1", voiceGain: 1, trackGain: 1, latencyMs: 0 });
  });

  it("respeta (y corrige) los valores guardados", () => {
    expect(withMixDefaults({ voiceGain: 1.2, trackGain: 9, latencyMs: 22 })).toEqual({
      voiceGain: 1.2,
      trackGain: 1.5,
      latencyMs: 20,
    });
  });
});

describe("etiquetas", () => {
  it("volumen en porcentaje o «Silencio»", () => {
    expect(gainLabel(1.2)).toBe("120 %");
    expect(gainLabel(0)).toBe("Silencio");
  });

  it("sincronía con sentido", () => {
    expect(latencyLabel(25)).toBe("+25 ms · más tarde");
    expect(latencyLabel(-10)).toBe("−10 ms · antes");
    expect(latencyLabel(0)).toBe("0 ms");
  });
});

describe("delaysWithLatency", () => {
  it("sin sincronía deja los retardos de la grabación", () => {
    expect(delaysWithLatency(0, 0.012, 0)).toEqual({ voice: 0, track: 0.012 });
  });

  it("positiva: la voz arranca más tarde", () => {
    const d = delaysWithLatency(0, 0.012, 30);
    expect(d.voice).toBeCloseTo(0.018);
    expect(d.track).toBe(0);
  });

  it("negativa: se retrasa el karaoke en vez de adelantar la voz", () => {
    const d = delaysWithLatency(0, 0.012, -20);
    expect(d.voice).toBe(0);
    expect(d.track).toBeCloseTo(0.032);
  });

  it("nunca hay retardos negativos", () => {
    const d = delaysWithLatency(0.05, 0, -300);
    expect(d.voice).toBeGreaterThanOrEqual(0);
    expect(d.track).toBeGreaterThanOrEqual(0);
    expect(d.track - d.voice).toBeCloseTo(0.25);
  });
});

describe("retraso medido (SPEC-05.1)", () => {
  it("suma salida, base y entrada y lo da como adelanto de la voz", () => {
    expect(measuredLatencyMs(0.04, 0.01, 0.012)).toBe(-60);
  });
  it("ignora valores que el navegador no da", () => {
    expect(measuredLatencyMs(Number.NaN, 0.01, -1)).toBe(-10);
    expect(measuredLatencyMs(0, 0, 0)).toBe(0);
  });
  it("no pasa del límite", () => {
    expect(measuredLatencyMs(2, 0, 0)).toBe(-500);
  });
});
