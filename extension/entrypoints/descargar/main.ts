// Página de descarga de tomas (SPEC-04 §5.5, G9). La abre el background en segundo plano:
// lee la toma de IndexedDB, prepara el archivo, lo descarga y se cierra sola.
// El audio no pasa por el panel ni por YouTube (D-53).
import { zipSync } from "fflate";
import { AudioBufferSource, BufferTarget, Output, Quality, WebMOutputFormat } from "mediabunny";
import type { BackgroundMessage } from "@/lib/messages";
import { delayInSamples, mixLength, mixRange, type MixInput } from "@/lib/mixdown";
import { fileNameFor, type DownloadFormat, type StoredTake } from "@/lib/takes";
import { getAudio, getTake, markDownloaded, openTakesDb } from "@/lib/takes-db";

const SAMPLE_RATE = 48_000;
/** Tramos de 10 s: la mezcla de una toma larga no se tiene entera en memoria. */
const CHUNK_SECONDS = 10;
const MIX_BITRATE = 128_000;
const CLOSE_DELAY_MS = 1500;

const status = document.getElementById("status");
const retry = document.getElementById("retry");

function show(text: string): void {
  if (status) status.textContent = text;
}

function isFormat(value: string | null): value is DownloadFormat {
  return value === "mezcla" || value === "voz" || value === "pistas";
}

const FORMAT_LABEL: Record<DownloadFormat, string> = {
  mezcla: "la mezcla (voz + karaoke)",
  voz: "solo tu voz",
  pistas: "las pistas separadas",
};

async function decode(blob: Blob): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return context.decodeAudioData(await blob.arrayBuffer());
}

function channels(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
}

/** Voz + karaoke alineados como en el reproductor, en Opus dentro de un .webm. */
async function renderMix(take: StoredTake, voiceBlob: Blob, trackBlob: Blob): Promise<Blob> {
  const [voice, track] = await Promise.all([decode(voiceBlob), decode(trackBlob)]);
  const input: MixInput = {
    voice: channels(voice),
    track: channels(track),
    voiceDelay: delayInSamples(take.voiceDelayMs + take.latencyMs, SAMPLE_RATE),
    trackDelay: delayInSamples(take.trackDelayMs, SAMPLE_RATE),
  };
  const total = mixLength(input);
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const source = new AudioBufferSource({ codec: "opus", quality: new Quality({ bitrate: MIX_BITRATE }) });
  output.addAudioTrack(source);
  await output.start();
  const chunk = CHUNK_SECONDS * SAMPLE_RATE;
  for (let start = 0; start < total; start += chunk) {
    const length = Math.min(chunk, total - start);
    const [left, right] = mixRange(input, start, length);
    const buffer = new AudioBuffer({ length, sampleRate: SAMPLE_RATE, numberOfChannels: 2 });
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    await source.add(buffer);
    show(`Preparando la mezcla… ${Math.round((Math.min(start + length, total) / total) * 100)} %`);
  }
  await output.finalize();
  const bytes = output.target.buffer;
  if (!bytes) throw new Error("La codificación no produjo datos.");
  return new Blob([bytes], { type: "audio/webm" });
}

/** Voz, karaoke y metadatos tal cual, en un .zip (la carpeta de la toma, D3). */
async function zipTracks(take: StoredTake, voiceBlob: Blob, trackBlob: Blob): Promise<Blob> {
  const [voice, track] = await Promise.all([voiceBlob.arrayBuffer(), trackBlob.arrayBuffer()]);
  const zip = zipSync(
    {
      "voz.webm": [new Uint8Array(voice), { level: 0 }],
      "pista.webm": [new Uint8Array(track), { level: 0 }],
      "toma.json": new TextEncoder().encode(JSON.stringify(take, null, 2)),
    },
    { level: 6 },
  );
  return new Blob([zip], { type: "application/zip" });
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function notifyBackground(message: BackgroundMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => undefined);
}

async function run(): Promise<void> {
  if (retry) retry.hidden = true;
  const params = new URLSearchParams(location.search);
  const id = params.get("toma");
  const format = params.get("formato");
  if (!id || !isFormat(format)) {
    show("Falta la toma o el formato de la descarga.");
    return;
  }
  try {
    const db = await openTakesDb();
    const take = await getTake(db, id);
    const [voiceBlob, trackBlob] = await Promise.all([getAudio(db, id, "voz"), getAudio(db, id, "pista")]);
    if (!take || !voiceBlob || !trackBlob) {
      show("Esa toma ya no está guardada en el Estudio.");
      return;
    }
    document.title = `Descargar «${take.name}» · Repertorio Vocal`;
    show(`Preparando ${FORMAT_LABEL[format]} de «${take.name}»…`);

    const blob =
      format === "voz"
        ? voiceBlob
        : format === "pistas"
          ? await zipTracks(take, voiceBlob, trackBlob)
          : await renderMix(take, voiceBlob, trackBlob);
    const fileName = fileNameFor(take.name, format);
    triggerDownload(blob, fileName);
    await markDownloaded(db, id, Date.now());
    notifyBackground({ target: "background", type: "download:done" });
    show(`Descargado: ${fileName}. Esta pestaña se cierra sola.`);
    setTimeout(() => window.close(), CLOSE_DELAY_MS);
  } catch (error) {
    show(`No se pudo preparar la descarga: ${error instanceof Error ? error.message : String(error)}`);
    if (retry) {
      retry.textContent = "Reintentar";
      retry.hidden = false;
    }
  }
}

retry?.addEventListener("click", () => void run());
void run();
