// Chrome ≥110 permite crear un AudioContext sin dispositivo de salida.
// lib.dom de TypeScript aún no lo incluye.
interface AudioSinkOptions {
  type: "none";
}

interface AudioContextOptions {
  sinkId?: string | AudioSinkOptions;
}
