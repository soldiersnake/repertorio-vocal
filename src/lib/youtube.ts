/** Formato de un ID de video de YouTube. */
export const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const WATCH_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const SHORT_HOST = "youtu.be";
/** Rutas de youtube.com cuyo segundo segmento es el ID: /shorts/<id>, /embed/<id>, /live/<id>. */
const PATH_PREFIXES = new Set(["shorts", "embed", "live"]);

const asVideoId = (value: string | null | undefined): string | null =>
  value && YOUTUBE_VIDEO_ID_PATTERN.test(value) ? value : null;

/** Extrae el ID de 11 caracteres de un enlace de YouTube (o de un ID suelto). `null` si no es un video. */
export function parseYouTubeVideoId(input: string): string | null {
  const text = input.trim();
  if (text === "") return null;
  if (YOUTUBE_VIDEO_ID_PATTERN.test(text)) return text;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === SHORT_HOST) return asVideoId(segments[0]);
  if (!WATCH_HOSTS.has(host)) return null;
  if (segments[0] === "watch") return asVideoId(url.searchParams.get("v"));
  if (segments[0] && PATH_PREFIXES.has(segments[0])) return asVideoId(segments[1]);
  return null;
}

/** Enlace canónico para abrir el video. */
export function youTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}
