const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/** ¿Es una página de video de YouTube (`/watch?v=<id>`)? Los Shorts no cuentan. */
export function isWatchPage(url: URL): boolean {
  return url.hostname === "www.youtube.com" && url.pathname === "/watch" && videoIdFromUrl(url) !== null;
}

/** ID del video de una URL `/watch`, o `null`. */
export function videoIdFromUrl(url: URL): string | null {
  const id = url.searchParams.get("v");
  return id && VIDEO_ID_PATTERN.test(id) ? id : null;
}
