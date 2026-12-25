// Acceso mínimo al <video> de YouTube para la toma (SPEC-03 §4): leer el video y el segundo,
// ponerlo al principio, darle a play o pausa y saber cuándo termina o se pausa. Nada más de la página.
import { videoIdFromUrl } from "@/lib/youtube-page";

export function findVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>("#movie_player video");
}

export function currentVideoId(): string | null {
  return videoIdFromUrl(new URL(location.href));
}

/** Deja el video listo para la cuenta atrás: en pausa y, si se pide, al principio. */
export function prepareVideo(fromStart: boolean): number {
  const video = findVideo();
  if (!video) return 0;
  video.pause();
  if (fromStart) video.currentTime = 0;
  return video.currentTime;
}

export function playVideo(): void {
  void findVideo()?.play().catch(() => {
    // YouTube puede bloquear el play (anuncio en curso): el usuario lo inicia a mano.
  });
}

export function pauseVideo(): void {
  findVideo()?.pause();
}

/**
 * Avisa cuando alguien pausa o reanuda el video desde YouTube (clic en el video, barra espaciadora).
 * Devuelve la función para dejar de escuchar.
 */
export function onVideoPlayPause(onPause: () => void, onPlay: () => void): () => void {
  const video = findVideo();
  if (!video) return () => undefined;
  const pause = () => {
    // Al terminar, el video también emite «pause»: de eso se encarga onVideoEnded.
    if (!video.ended) onPause();
  };
  video.addEventListener("pause", pause);
  video.addEventListener("play", onPlay);
  return () => {
    video.removeEventListener("pause", pause);
    video.removeEventListener("play", onPlay);
  };
}

/** Avisa cuando el video termina; devuelve la función para dejar de escuchar. */
export function onVideoEnded(callback: () => void): () => void {
  const video = findVideo();
  if (!video) return () => undefined;
  video.addEventListener("ended", callback);
  return () => video.removeEventListener("ended", callback);
}
