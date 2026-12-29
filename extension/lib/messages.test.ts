import { describe, expect, it } from "vitest";
import { isMessageFor, micErrorMessage, SHORTCUT_COMMANDS } from "./messages";

describe("isMessageFor", () => {
  it("acepta mensajes válidos para su destino", () => {
    expect(isMessageFor({ target: "background", type: "studio:open" }, "background")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "mic:select", deviceId: "b2" }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "content", type: "mic:level", rms: 0.1, peak: 0.3 }, "content")).toBe(true);
    expect(
      isMessageFor(
        {
          target: "content",
          type: "mic:devices",
          devices: [{ deviceId: "a", label: "Mic", groupId: "g" }],
        },
        "content",
      ),
    ).toBe(true);
  });

  it("valida los mensajes de captura de la pestaña", () => {
    expect(isMessageFor({ target: "offscreen", type: "capture:start", streamId: "abc" }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "capture:start", streamId: "" }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "offscreen", type: "capture:stop" }, "offscreen")).toBe(true);
    expect(
      isMessageFor({ target: "content", type: "capture:status", state: "habilitada", message: null }, "content"),
    ).toBe(true);
    expect(
      isMessageFor({ target: "content", type: "capture:status", state: "otra", message: null }, "content"),
    ).toBe(false);
    expect(isMessageFor({ target: "content", type: "action:toggle" }, "content")).toBe(true);
  });

  it("valida los mensajes de toma y reproducción", () => {
    expect(isMessageFor({ target: "offscreen", type: "take:start", videoId: "abc", videoTitle: "Soltar", startSecond: 0, latencyMs: 0 }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "take:start", videoId: 3, videoTitle: "x", startSecond: 0, latencyMs: 0 }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "offscreen", type: "playback:play", source: "take" }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "playback:play", source: "otra" }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "offscreen", type: "output:select", deviceId: "x" }, "offscreen")).toBe(true);
    expect(
      isMessageFor(
        { target: "content", type: "take:ready", take: { id: null, name: "Toma - 01 (25-12-26)", durationMs: 1000, measuredLatencyMs: -40, voiceGain: 1, trackGain: 1, latencyMs: 0 } },
        "content",
      ),
    ).toBe(true);
    expect(isMessageFor({ target: "content", type: "take:ready", take: { id: 3, name: "x", durationMs: 1 } }, "content")).toBe(false);
    expect(
      isMessageFor({ target: "content", type: "playback:progress", source: "test", positionMs: 10, durationMs: NaN }, "content"),
    ).toBe(false);
    expect(
      isMessageFor({ target: "content", type: "output:devices", devices: [{ deviceId: "o", label: "Altavoces", groupId: "g" }] }, "content"),
    ).toBe(true);
  });

  it("rechaza mensajes para otro destino", () => {
    expect(isMessageFor({ target: "offscreen", type: "studio:open" }, "background")).toBe(false);
    expect(isMessageFor({ target: "background", type: "studio:open" }, "content")).toBe(false);
  });

  it("rechaza tipos desconocidos y campos mal formados", () => {
    expect(isMessageFor(null, "content")).toBe(false);
    expect(isMessageFor("studio:open", "background")).toBe(false);
    expect(isMessageFor({ target: "background", type: "otro" }, "background")).toBe(false);
    expect(isMessageFor({ target: "offscreen", type: "mic:select" }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "content", type: "mic:level", rms: "alto", peak: 1 }, "content")).toBe(false);
    expect(
      isMessageFor(
        { target: "content", type: "mic:devices", devices: [{ id: 1 }] },
        "content",
      ),
    ).toBe(false);
  });
});

describe("micErrorMessage", () => {
  it("traduce los errores de getUserMedia", () => {
    expect(micErrorMessage("NotAllowedError")).toMatch(/permiso/);
    expect(micErrorMessage("NotFoundError")).toMatch(/desconectado/);
    expect(micErrorMessage("NotReadableError")).toMatch(/Otra aplicación/);
    expect(micErrorMessage("CualquierOtro")).toMatch(/Inténtalo de nuevo/);
  });
});

describe("atajos de la toma", () => {
  it("acepta grabar y pausar, rechaza otras acciones", () => {
    expect(isMessageFor({ target: "content", type: "take:shortcut", action: "record" }, "content")).toBe(true);
    expect(isMessageFor({ target: "content", type: "take:shortcut", action: "pause" }, "content")).toBe(true);
    expect(isMessageFor({ target: "content", type: "take:shortcut", action: "borrar" }, "content")).toBe(false);
  });

  it("cada comando del manifest tiene su acción", () => {
    expect(SHORTCUT_COMMANDS["take-record"]).toBe("record");
    expect(SHORTCUT_COMMANDS["take-pause"]).toBe("pause");
  });
});

describe("mensajes de tomas guardadas (SPEC-04)", () => {
  const summary = {
    id: "t1",
    name: "Soltar - 01 (25-12-26)",
    number: 1,
    createdAt: 1,
    keep: false,
    downloadedAt: null,
    durationMs: 1000,
    bytes: 10,
  };

  it("valida la lista con sus totales", () => {
    const usage = { takesCount: 1, bytes: 10, freeBytes: null, expiringSoon: 0 };
    expect(
      isMessageFor({ target: "content", type: "takes:list:result", videoId: "abc", takes: [summary], usage }, "content"),
    ).toBe(true);
    expect(
      isMessageFor(
        { target: "content", type: "takes:list:result", videoId: "abc", takes: [{ ...summary, keep: "no" }], usage },
        "content",
      ),
    ).toBe(false);
  });

  it("valida acciones sobre una toma y la descarga", () => {
    expect(isMessageFor({ target: "offscreen", type: "take:keep", id: "t1", keep: true }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "take:rename", id: "", name: "x" }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "background", type: "take:download", id: "t1", format: "pistas" }, "background")).toBe(
      true,
    );
    expect(isMessageFor({ target: "background", type: "take:download", id: "t1", format: "mp3" }, "background")).toBe(
      false,
    );
  });
});

describe("mezcla (SPEC-05)", () => {
  const mix = { voiceGain: 1.2, trackGain: 0, latencyMs: 25 };

  it("valida la mezcla en caliente y al guardar", () => {
    expect(isMessageFor({ target: "offscreen", type: "playback:mix", mix }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "take:mix", id: "t1", mix }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "take:mix", id: "t1", mix: { voiceGain: 1 } }, "offscreen")).toBe(
      false,
    );
  });

  it("acepta la descarga en MP3", () => {
    expect(isMessageFor({ target: "background", type: "take:download", id: "t1", format: "mezcla-mp3" }, "background")).toBe(
      true,
    );
  });
});

describe("moverse por la toma (SPEC-05.1)", () => {
  it("reproducir desde un punto, saltar y pausar", () => {
    expect(isMessageFor({ target: "offscreen", type: "playback:play", source: "take", fromMs: 3000 }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "playback:play", source: "take", fromMs: "3" }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "offscreen", type: "playback:seek", positionMs: 12_000 }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "playback:pause" }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "content", type: "playback:paused", source: "take", positionMs: 5000 }, "content")).toBe(true);
  });

  it("la toma nueva puede pedir el retraso medido", () => {
    const start = { target: "offscreen", type: "take:start", videoId: "abc", videoTitle: "Soltar", startSecond: 0 };
    expect(isMessageFor({ ...start, latencyMs: null }, "offscreen")).toBe(true);
    expect(isMessageFor({ ...start, latencyMs: -280 }, "offscreen")).toBe(true);
    expect(isMessageFor({ ...start, latencyMs: "x" }, "offscreen")).toBe(false);
  });
});
