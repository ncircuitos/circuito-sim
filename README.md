# Ω Ncircuitos — Simulador de Circuitos Electrónicos en Tiempo Real

Simulador interactivo de circuitos electrónicos en tiempo real que se ejecuta directamente en el navegador sin dependencias externas, estructurado en bloques modulares desacoplados (**Modalidad B1**).

---

## Estructura del Repositorio

| Ruta | Descripción |
| :--- | :--- |
| `index.html` | Punto de entrada liviano (~470 líneas) con la estructura DOM del HUD y carga modular desde `bloques/`. |
| `bloques/` | Código fuente particionado en **16 bloques de acción** (`.css`, `.html`, `.js`) y manifiesto de integridad (`manifest.json`). |
| `ARCH.md` | Especificación técnica de la arquitectura de bloques, botones de acción del HUD y ciclo de ejecución. |
| `math.py` | Módulo en Python con las acciones matemáticas del simulador (álgebra compleja, Gauss-Jordan real/complejo, modelos Newton-Raphson y métricas RC/RLC). |
| `build_and_verify.py` | Script de auditoría SHA-256, validación de suite matemática y empaquetado (`--verify`, `--apply-b1`, `--bundle`). |
| `NOVEDADES.txt` | Registro detallado de cambios, nuevos componentes, modelos comerciales y optimizaciones de rendimiento. |

---

## Características Principales

- **Motor Físico MNA en Tiempo Real**: Análisis Nodal Modificado con integración trapezoidal y Newton-Raphson para 44 tipos de componentes (pasivos, fuentes, semiconductores con hojas de datos comerciales, lógica digital y transformadores).
- **Instrumentación Integrada**: Osciloscopio multicanal con disparo (*Trigger*) y cursores $\Delta t / \Delta V / 1\tau$, Diagrama de Bode interactivo (barrido AC complejo) y tabla de Punto de Operación DC (`.op`).
- **Portabilidad y Exportación**: Guardado/carga en `.JSON`, enlaces comprimidos en URL (`#c=z...`), exportación de curvas a `.CSV` y captura de esquemático en `.PNG`.

---

## Atajos de Teclado

| Tecla | Acción |
| :--- | :--- |
| `Espacio` / `Shift + R` | Pausar o reanudar simulación / Reiniciar desde `t = 0` |
| `W` / `P` | Modo Trazar Cable / Sonda interactiva (`Alt + Clic` para corriente) |
| `R` / `V` / `C` | Rotar componente 90° / Mostrar voltajes nodales / Centrar cámara |
| `G` / `Shift + P` | Anclar gráfico en osciloscopio / Tabla de Punto de Operación DC (`.op`) |
| `B` / `Tab` | Mostrar u ocultar catálogo izquierdo / Alternar ancho del panel derecho |
| `/` o `Ctrl + F` | Abrir buscador rápido (*Command Palette*) |
| `Ctrl + D` / `Supr` | Duplicar selección / Eliminar elementos seleccionados |
| `Ctrl + Z` / `Ctrl + Y` | Deshacer (*Undo*) / Rehacer (*Redo*) |
| `1` – `9`, `0`, `M` | Inserción directa de componentes frecuentes |
