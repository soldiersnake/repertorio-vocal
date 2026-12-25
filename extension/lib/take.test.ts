import { describe, expect, it } from "vitest";
import { alignmentDelays, formatDuration, takeElapsedMs, takeReducer, type TakePhase } from "./take";

describe("formatDuration", () => {
  it("formatea minutos y segundos", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(4_999)).toBe("0:04");
    expect(formatDuration(222_000)).toBe("3:42");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(-10)).toBe("0:00");
  });
});

describe("alignmentDelays", () => {
  it("retrasa la pista que empezó a grabar después", () => {
    expect(alignmentDelays(1000, 1012)).toEqual({ voice: 0, track: 0.012 });
    expect(alignmentDelays(1030, 1000)).toEqual({ voice: 0.03, track: 0 });
    expect(alignmentDelays(500, 500)).toEqual({ voice: 0, track: 0 });
  });
});

describe("takeReducer", () => {
  const idle: TakePhase = { name: "idle" };

  it("recorre el ciclo completo", () => {
    let s = takeReducer(idle, { type: "arm", seconds: 3 });
    expect(s).toEqual({ name: "counting", secondsLeft: 3 });
    s = takeReducer(s, { type: "tick" });
    s = takeReducer(s, { type: "tick" });
    expect(s).toEqual({ name: "counting", secondsLeft: 1 });
    s = takeReducer(s, { type: "tick" });
    expect(s).toEqual({ name: "counting", secondsLeft: 1 });
    s = takeReducer(s, { type: "start", now: 42 });
    expect(s).toEqual({ name: "recording", startedAt: 42, elapsedMs: 0 });
    s = takeReducer(s, { type: "stop" });
    expect(s).toEqual({ name: "processing" });
    expect(takeReducer(s, { type: "recorded" })).toEqual(idle);
  });

  it("permite cancelar la cuenta atrás", () => {
    expect(takeReducer({ name: "counting", secondsLeft: 2 }, { type: "cancel" })).toEqual(idle);
  });

  it("ignora eventos que no tocan", () => {
    expect(takeReducer(idle, { type: "stop" })).toEqual(idle);
    expect(takeReducer({ name: "recording", startedAt: 1, elapsedMs: 0 }, { type: "arm", seconds: 3 })).toEqual({
      name: "recording",
      startedAt: 1,
      elapsedMs: 0,
    });
  });

  it("vuelve a la espera si falla", () => {
    expect(takeReducer({ name: "recording", startedAt: 1, elapsedMs: 0 }, { type: "failed" })).toEqual(idle);
    expect(takeReducer({ name: "processing" }, { type: "failed" })).toEqual(idle);
  });
});

describe("pausa de la toma", () => {
  it("acumula solo el tiempo grabado, sin las pausas", () => {
    let s: TakePhase = { name: "recording", startedAt: 1000, elapsedMs: 0 };
    s = takeReducer(s, { type: "pause", now: 4000 });
    expect(s).toEqual({ name: "paused", elapsedMs: 3000 });
    expect(takeElapsedMs(s, 99_000)).toBe(3000);
    s = takeReducer(s, { type: "resume", now: 10_000 });
    expect(s).toEqual({ name: "recording", startedAt: 10_000, elapsedMs: 3000 });
    expect(takeElapsedMs(s, 12_500)).toBe(5500);
  });

  it("se puede detener o fallar estando en pausa", () => {
    const paused: TakePhase = { name: "paused", elapsedMs: 2000 };
    expect(takeReducer(paused, { type: "stop" })).toEqual({ name: "processing" });
    expect(takeReducer(paused, { type: "failed" })).toEqual({ name: "idle" });
  });

  it("ignora pausar fuera de la grabación y reanudar si no está en pausa", () => {
    expect(takeReducer({ name: "idle" }, { type: "pause", now: 1 })).toEqual({ name: "idle" });
    const rec: TakePhase = { name: "recording", startedAt: 1, elapsedMs: 0 };
    expect(takeReducer(rec, { type: "resume", now: 5 })).toBe(rec);
  });
});
