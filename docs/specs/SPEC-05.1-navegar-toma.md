# SPEC-05.1 — Moverse por la toma, pausa y sincronía ampliada

> Fase **F1** del [plan de grabación](../PLAN_GRABACION_KARAOKE.md) · Estado: **aprobado (29-12-2026)** · Rama: `feat/spec-05-1-navegar-toma` · Tarea del orquestador: **T8** · Versión de la extensión: **0.4.1**

## Por qué

Al escuchar una toma, para repetir una frase había que volver a empezar desde 0:00. En las primeras pruebas reales con la Focusrite, la voz quedaba siempre unos **−280 ms** corrida, muy cerca del límite de ±300 ms.

## Requisitos

| # | Requisito |
|---|---|
| N1 | **Barra de progreso arrastrable** (deslizador accesible): hacer clic o arrastrar salta a ese punto, con la toma sonando o parada. |
| N2 | Botones **−5 s / +5 s** junto al reproductor (solo en la vista ampliada). |
| N3 | **Pausa real**: el botón principal alterna ▶ / ⏸ y reanuda desde donde quedó. La posición vuelve a 0 al terminar la toma o al abrir otra. |
| N4 | **Teclado** con el foco en la barra: ← / → mueven 5 s e Inicio / Fin van a los extremos. Solo dentro del panel. |
| N5 | En la vista reducida quedan la barra y la pausa. |
| N6 | La prueba de micrófono conserva su reproductor simple (▶ / ⏹). |
| L1 | **Sincronía de ±500 ms** (antes ±300). |
| L2 | **Retraso medido**: al grabar se mide lo que Chrome sabe del equipo (latencia de salida del Estudio y de entrada del micrófono) y se guarda en la toma (`measuredLatencyMs`). |
| L3 | Cada toma nueva empieza con la sincronía por defecto del usuario si la guardó («Usar en las próximas tomas»). Si no, empieza con el retraso medido. |
| L4 | Bajo la sincronía se ve «Retraso medido de tu equipo: N ms», con un botón **«Usar el medido»**. |

## Fuera de alcance

Calibración con un clic de prueba (F3) y velocidad de reproducción.
