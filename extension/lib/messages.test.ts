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
    expect(isMessageFor({ target: "offscreen", type: "take:start", videoId: "abc", startSecond: 0 }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "take:start", videoId: 3, startSecond: 0 }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "offscreen", type: "playback:play", source: "take", voiceOnly: true }, "offscreen")).toBe(true);
    expect(isMessageFor({ target: "offscreen", type: "playback:play", source: "otra", voiceOnly: true }, "offscreen")).toBe(false);
    expect(isMessageFor({ target: "offscreen", type: "output:select", deviceId: "x" }, "offscreen")).toBe(true);
    expect(
      isMessageFor(
        { target: "content", type: "take:recorded", take: { durationMs: 1000, videoId: null, startSecond: 0 } },
        "content",
      ),
    ).toBe(true);
    expect(isMessageFor({ target: "content", type: "take:recorded", take: { durationMs: "1" } }, "content")).toBe(false);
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
