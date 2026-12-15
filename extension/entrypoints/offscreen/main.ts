// Documento offscreen: único lugar donde se abre el micrófono (SPEC-02 §3).
// Aquí solo existe chrome.runtime: la elección y memoria de la entrada viven en el panel.
import { peak, rms } from "@/lib/audio-level";
import { arrayBufferToBase64 } from "@/lib/base64";
import type { AudioInput } from "@/lib/devices";
import { isMessageFor, micErrorMessage, type ContentMessage } from "@/lib/messages";

const LEVEL_INTERVAL_MS = 50;
const TEST_DURATION_MS = 5000;

let stream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let levelTimer: number | null = null;
let recorder: MediaRecorder | null = null;

function send(message: ContentMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => {
    // Nadie escucha (el panel se cerró): se ignora.
  });
}

function stopInput(): void {
  if (levelTimer !== null) window.clearInterval(levelTimer);
  levelTimer = null;
  if (recorder && recorder.state !== "inactive") recorder.stop();
  recorder = null;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  void audioContext?.close();
  audioContext = null;
}

async function listInputs(): Promise<void> {
  const all = await navigator.mediaDevices.enumerateDevices();
  const inputs: AudioInput[] = all
    .filter((device) => device.kind === "audioinput")
    .map((device) => ({ deviceId: device.deviceId, label: device.label }));
  // Sin permiso, Chrome devuelve las entradas sin nombre.
  if (inputs.length > 0 && inputs.every((input) => input.label === "")) {
    send({ target: "content", type: "mic:permission-needed" });
    return;
  }
  send({ target: "content", type: "mic:devices", devices: inputs });
}

async function selectInput(deviceId: string): Promise<void> {
  stopInput();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: deviceId },
        // D8: sin procesado de videollamada, para no estropear el timbre.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError") send({ target: "content", type: "mic:permission-needed" });
    else send({ target: "content", type: "mic:error", message: micErrorMessage(name) });
    return;
  }

  audioContext = new AudioContext();
  // El offscreen no recibe gestos del usuario: el contexto puede nacer suspendido
  // y el analizador solo vería silencio.
  if (audioContext.state === "suspended") await audioContext.resume();
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  // No se conecta a la salida: lo que entra no se reproduce.
  audioContext.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  levelTimer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    send({ target: "content", type: "mic:level", rms: rms(samples), peak: peak(samples) });
  }, LEVEL_INTERVAL_MS);
}

function preferredMimeType(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function startTest(): void {
  if (!stream || (recorder && recorder.state !== "inactive")) return;
  const mimeType = preferredMimeType();
  const current = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  current.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  current.onstop = () => {
    const blob = new Blob(chunks, { type: current.mimeType });
    void blob.arrayBuffer().then((buffer) => {
      send({
        target: "content",
        type: "mic:test:result",
        base64: arrayBufferToBase64(buffer),
        mimeType: current.mimeType,
      });
    });
  };
  recorder = current;
  current.start();
  window.setTimeout(() => {
    if (current.state !== "inactive") current.stop();
  }, TEST_DURATION_MS);
}

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (!isMessageFor(message, "offscreen")) return;
  switch (message.type) {
    case "mic:start":
    case "mic:refresh":
      void listInputs();
      break;
    case "mic:select":
      void selectInput(message.deviceId);
      break;
    case "mic:test:start":
      startTest();
      break;
  }
});

navigator.mediaDevices.addEventListener("devicechange", () => {
  void listInputs();
});

window.addEventListener("pagehide", stopInput);
