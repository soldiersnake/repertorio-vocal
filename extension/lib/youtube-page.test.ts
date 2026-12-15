import { describe, expect, it } from "vitest";
import { isWatchPage, videoIdFromUrl } from "./youtube-page";

const ID = "dQw4w9WgXcQ";

describe("isWatchPage", () => {
  it("reconoce la página de un video", () => {
    expect(isWatchPage(new URL(`https://www.youtube.com/watch?v=${ID}`))).toBe(true);
    expect(isWatchPage(new URL(`https://www.youtube.com/watch?list=PL1&v=${ID}&t=30s`))).toBe(true);
  });

  it("descarta el resto de páginas", () => {
    expect(isWatchPage(new URL("https://www.youtube.com/"))).toBe(false);
    expect(isWatchPage(new URL("https://www.youtube.com/results?search_query=karaoke"))).toBe(false);
    expect(isWatchPage(new URL(`https://www.youtube.com/shorts/${ID}`))).toBe(false);
    expect(isWatchPage(new URL("https://www.youtube.com/watch?v=corto"))).toBe(false);
  });
});

describe("videoIdFromUrl", () => {
  it("extrae el ID", () => {
    expect(videoIdFromUrl(new URL(`https://www.youtube.com/watch?v=${ID}`))).toBe(ID);
    expect(videoIdFromUrl(new URL("https://www.youtube.com/watch"))).toBeNull();
  });
});
