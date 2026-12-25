// Página de descarga de tomas (SPEC-04 §5.5). Se abre en una pestaña de la extensión,
// prepara el archivo, lo descarga y se cierra sola. Paso 1: prueba de concepto con un tono.
import { AudioBufferSource, BufferTarget, Output, Quality, WebMOutputFormat } from "mediabunny";

const status = document.getElementById("status");
const retry = document.getElementById("retry");

function show(text: string): void {
  if (status) status.textContent = text;
}

/** Tono de prueba: 3 s, estéreo, 48 kHz (la izquierda 440 Hz, la derecha 660 Hz). */
function testTone(): AudioBuffer {
  const sampleRate = 48_000;
  const buffer = new AudioBuffer({ length: sampleRate * 3, sampleRate, numberOfChannels: 2 });
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  for (let i = 0; i < buffer.length; i++) {
    left[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    right[i] = 0.2 * Math.sin((2 * Math.PI * 660 * i) / sampleRate);
  }
  return buffer;
}

/** Codifica en Opus dentro de un .webm. */
async function encodeWebm(buffer: AudioBuffer): Promise<Blob> {
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const source = new AudioBufferSource({ codec: "opus", quality: new Quality({ bitrate: 128_000 }) });
  output.addAudioTrack(source);
  await output.start();
  await source.add(buffer);
  await output.finalize();
  const bytes = output.target.buffer;
  if (!bytes) throw new Error("La codificación no produjo datos.");
  return new Blob([bytes], { type: "audio/webm" });
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Dar tiempo a Chrome a empezar la descarga antes de liberar el archivo.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function run(): Promise<void> {
  try {
    const blob = await encodeWebm(testTone());
    const fileName = "Prueba Repertorio Vocal - tono 3 s.webm";
    triggerDownload(blob, fileName);
    show(`Descarga lanzada: ${fileName} (${Math.round(blob.size / 1024)} KB). Esta pestaña se cerrará sola.`);
    // Si se cierra, Chrome la descargó en segundo plano; si sigue abierta, el usuario lo verá.
    setTimeout(() => window.close(), 1500);
    if (retry) {
      retry.hidden = false;
      retry.onclick = () => triggerDownload(blob, fileName);
    }
  } catch (error) {
    show(`No se pudo preparar la descarga: ${error instanceof Error ? error.message : String(error)}`);
  }
}

void run();
