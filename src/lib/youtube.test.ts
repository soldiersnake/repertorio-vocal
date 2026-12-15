import { describe, expect, it } from "vitest";
import { parseYouTubeVideoId, youTubeWatchUrl } from "./youtube";

const ID = "dQw4w9WgXcQ";

describe("parseYouTubeVideoId", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`, ID],
    [`https://www.youtube.com/watch?list=PLx123&v=${ID}&t=42s`, ID],
    [`https://youtu.be/${ID}?si=abc`, ID],
    [`https://www.youtube.com/shorts/${ID}`, ID],
    [`https://www.youtube.com/embed/${ID}`, ID],
    [`https://www.youtube.com/live/${ID}`, ID],
    [`https://m.youtube.com/watch?v=${ID}`, ID],
    [`https://music.youtube.com/watch?v=${ID}`, ID],
    [`youtube.com/watch?v=${ID}`, ID],
    [`YOUTUBE.COM/watch?v=${ID}`, ID],
    [` https://youtu.be/${ID} `, ID],
    [ID, ID],
  ])("acepta %s", (input, expected) => {
    expect(parseYouTubeVideoId(input)).toBe(expected);
  });

  it.each([
    "https://www.youtube.com/playlist?list=PLx123",
    "https://www.youtube.com/@canal",
    "https://vimeo.com/123456",
    `https://evil.com/watch?v=${ID}`,
    "https://www.youtube.com/watch?v=corto",
    "javascript:alert(1)",
    "",
    "   ",
  ])("rechaza %j", (input) => {
    expect(parseYouTubeVideoId(input)).toBeNull();
  });
});

describe("youTubeWatchUrl", () => {
  it("construye el enlace canónico", () => {
    expect(youTubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
  });
});
