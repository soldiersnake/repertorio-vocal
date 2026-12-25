// Mezcla voz + karaoke para descargar (SPEC-04 §5.5). Lógica pura sobre muestras, por tramos:
// así una toma larga no necesita tener la mezcla entera en memoria.

/** Pistas ya decodificadas a la misma frecuencia de muestreo. */
export type MixInput = {
  /** Canales de la voz (1 o 2). */
  voice: readonly Float32Array[];
  /** Canales del karaoke (1 o 2). */
  track: readonly Float32Array[];
  /** Retardo de cada pista en muestras (como en el reproductor). */
  voiceDelay: number;
  trackDelay: number;
};

/** Longitud total de la mezcla, en muestras. */
export function mixLength({ voice, track, voiceDelay, trackDelay }: MixInput): number {
  const voiceLength = voice[0]?.length ?? 0;
  const trackLength = track[0]?.length ?? 0;
  return Math.max(voiceLength + voiceDelay, trackLength + trackDelay);
}

/** Retardo de una pista en muestras, a partir de los milisegundos guardados en la toma. */
export function delayInSamples(delayMs: number, sampleRate: number): number {
  return Math.max(0, Math.round((delayMs / 1000) * sampleRate));
}

function addInto(out: Float32Array, channels: readonly Float32Array[], channel: number, delay: number, start: number) {
  // Mono: el mismo canal en izquierda y derecha.
  const source = channels[Math.min(channel, channels.length - 1)];
  if (!source) return;
  for (let i = 0; i < out.length; i++) {
    const j = start + i - delay;
    if (j >= 0 && j < source.length) out[i] = (out[i] ?? 0) + (source[j] ?? 0);
  }
}

/**
 * Un tramo estéreo de la mezcla: `[start, start + length)` en muestras. Voz y karaoke al 100 %
 * (los faders llegan en SPEC-05), con recorte a [-1, 1] para no saturar el codificador.
 */
export function mixRange(
  input: MixInput,
  start: number,
  length: number,
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const out: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [
    new Float32Array(length),
    new Float32Array(length),
  ];
  out.forEach((channel, c) => {
    addInto(channel, input.voice, c, input.voiceDelay, start);
    addInto(channel, input.track, c, input.trackDelay, start);
    for (let i = 0; i < channel.length; i++) {
      const v = channel[i] ?? 0;
      channel[i] = v > 1 ? 1 : v < -1 ? -1 : v;
    }
  });
  return out;
}
