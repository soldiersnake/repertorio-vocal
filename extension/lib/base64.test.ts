import { describe, expect, it } from "vitest";
import { arrayBufferToBase64, base64ToBlob, base64ToBytes } from "./base64";

describe("base64", () => {
  it("ida y vuelta sin perder bytes", () => {
    const bytes = new Uint8Array(100_000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) % 256;
    const encoded = arrayBufferToBase64(bytes.buffer);
    expect(Array.from(base64ToBytes(encoded))).toEqual(Array.from(bytes));
  });

  it("crea un Blob con su tipo", async () => {
    const blob = base64ToBlob(arrayBufferToBase64(new Uint8Array([1, 2, 3]).buffer), "audio/webm");
    expect(blob.type).toBe("audio/webm");
    expect(blob.size).toBe(3);
  });
});
