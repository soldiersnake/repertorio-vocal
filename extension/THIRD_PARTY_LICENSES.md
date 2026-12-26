# Licencias de terceros — Repertorio Vocal: Estudio

La extensión incluye estas bibliotecas de código abierto. Sus licencias permiten distribuirlas dentro de la extensión sin cambiar la licencia del resto del código.

| Biblioteca | Versión | Licencia | Para qué | Código fuente |
|---|---|---|---|---|
| Mediabunny | 1.66.8 | MPL-2.0 | Codificar la mezcla (Opus en .webm y MP3) en la página de descarga | https://github.com/Vanilagy/mediabunny |
| @mediabunny/mp3-encoder | 1.66.8 | MPL-2.0 | Codificador MP3 para Mediabunny (WebAssembly) | https://github.com/Vanilagy/mediabunny/tree/main/packages/mp3-encoder |
| LAME MP3 Encoder | 3.100 | LGPL-2.0 | Motor del codificador MP3, compilado a WebAssembly dentro de `@mediabunny/mp3-encoder` | https://lame.sourceforge.io/ · https://sourceforge.net/projects/lame/files/lame/ |
| fflate | 0.8.4 | MIT | Crear el .zip de pistas separadas | https://github.com/101arrowz/fflate |
| React / React DOM | 19.1.0 | MIT | Interfaz del panel | https://github.com/facebook/react |
| Lucide (lucide-react) | 1.92.0 | ISC | Iconos | https://github.com/lucide-icons/lucide |

## Notas

- **MPL-2.0** (Mediabunny): los archivos de Mediabunny se distribuyen sin modificar; su código fuente está en los enlaces de arriba.
- **LGPL** (LAME): se usa LAME sin modificar, como módulo WebAssembly separado que se carga solo al descargar en MP3. Gracias al proyecto LAME — https://lame.sourceforge.io/ —, como pide su [página de licencia](https://lame.sourceforge.io/license.txt).
- Los textos completos de cada licencia están en el paquete de cada biblioteca (`node_modules/<paquete>/LICENSE`) y en los enlaces de su código fuente.
