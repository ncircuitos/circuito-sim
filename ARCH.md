# ARQUITECTURA DE BLOQUES E INTERACCIONES DEL HUD (NCIRCUITOS)

## 1. Resumen General del Sistema
- **Repositorio de referencia:** `https://github.com/ncircuitos/circuito-sim`
- **Modo arquitectonico activo:** Modalidad B1 (Carga modular en vivo mediante `<link rel="stylesheet">` y `<script src="bloques/...">` con transferencia de descriptores de prototipo).
- **Archivo raiz `index.html`:** Reducido de 16.938 lineas a **471 lineas** (estructura DOM del HUD y enlaces a los bloques).
- **Hash SHA-256 de paridad funcional (reversibilidad al monolito original):** `c7abc462bc1ed503e489bb9f31ed183acc6fb618f2416d96ec547f0b607d85d0`
- **Espacio de nombres global:** `window.ProtoSim`

## 2. Mapa de Descomposicion en Bloques de Accion (`bloques/`)

| ID | Archivo de Bloque | Rango Orig. | Lineas Efectivas | Dominio y Responsabilidad |
| :--- | :--- | :--- | :--- | :--- |
| 01 | `01_styles_hud.css` | 9 - 2396 | 2112 | Variables CSS y hojas de estilo de paneles, HUD, lienzo y modales. |
| 02 | `02_layout_dom_hud.html` | 2399 - 2843 | 423 | Plantilla de referencia DOM del simulador, barras de accion del HUD y modales. |
| 03 | `03_math_si_and_shortcuts.js` | 2847 - 2911 | 58 | Escalado matematico de unidades del Sistema Internacional (`formatSI`) y mapa de teclas rapidas. |
| 04 | `04_catalog_components_and_pins.js` | 2912 - 3901 | 943 | Definicion parametrica de 44 componentes (`COMPONENT_LIBRARY`) y rotacion matricial de pines (`getPinWorldGrid`). |
| 05 | `05_math_complex.js` | 3902 - 4030 | 106 | Algebra de numeros complejos y fasores (`class Complex`) para analisis en frecuencia. |
| 06 | `06_engine_topology.js` | 4031 - 4488 | 417 | Declaracion base de `CircuitSolver`, resolucion de grafos y deteccion de nodos equipotenciales (`buildTopology`). |
| 07 | `07_engine_mna_physics.js` | 4489 - 5699 | 1106 | Mixin `_MixinSolver07`: Motor transitorio MNA (`stepPhysics`), Newton-Raphson (`computeDiodeCompanion`), LDR/NTC y sobrecarga termica. |
| 08 | `08_math_linear_solver.js` | 5700 - 5960 | 228 | Mixin `_MixinSolver08`: Solucionadores algebraicos Gauss-Jordan con pivoteo parcial real (`solveLinearSystem`) y complejo (`solveLinearSystemComplex`). |
| 09 | `09_engine_ac_sweep.js` | 5961 - 6410 | 400 | Mixin `_MixinSolver09`: Barrido logaritmico de frecuencia en pequena senal (`runACSweep`) sobre matriz de admitancia compleja $Y(j\omega)$. |
| 10 | `10_render_canvas.js` | 6411 - 9357 | 2638 | Renderizador vectorial Canvas 2D (`CircuitRenderer`), funciones de color/velocidad y sistema de particulas de corriente. |
| 11 | `11_instrument_oscilloscope.js` | 9358 - 11295 | 1722 | Osciloscopio multicanal (`Oscilloscope`), buffers circulares con Object Pooling, sincronizacion por Trigger y cursores. |
| 12 | `12_catalog_examples.js` | 11296 - 11588 | 279 | Topologias preconfiguradas de circuitos de ejemplo (`EXAMPLE_CIRCUITS`). |
| 13 | `13_hud_controller_and_palette.js` | 11589 - 13063 | 1342 | Declaracion base de `ProtoSimApp`, pila Undo/Redo, eventos de barra superior, catalogo lateral y Command Palette. |
| 14 | `14_hud_canvas_interactions.js` | 13064 - 14803 | 1581 | Mixin `_MixinApp14`: Maquina de estados de mouse/teclado en lienzo, ruteo ortogonal de cables, sondas y seleccion multiple. |
| 15 | `15_math_circuit_metrics.js` | 14804 - 15267 | 440 | Mixin `_MixinApp15`: Calculo simbolico/numerico de metricas de red (`computeDynamicCircuitMetrics`): filtros RC/RL/RLC, rectificadores y divisores. |
| 16 | `16_hud_inspector_bode_and_io.js` | 15268 - 16935 | 1514 | Mixin `_MixinApp16`: Inspector dinamico de propiedades, Punto de Operacion DC (`.op`), serializacion JSON/Base64, graficador de Bode y bucle `loop()`. |

## 3. Arquitectura del HUD y Botones de Accion

### 3.1 Barra Superior de Control (`header.topbar`)
1. `btnPlayPause`: Alterna el estado `this.isRunning` del bucle fisico (`toggleSimulation`). Actualiza el indicador `#simStatusDot` y `#btnPlayPauseText`. Atajo: `Espacio`.
2. `btnResetSim`: Invoca `this.solver.resetState(this.components, this.wires)` y `this.oscilloscope.clear()`, reiniciando $t = 0$, tensiones nodales e integradores reactivos. Atajo: `Shift + R`.
3. `simDeltaTSelect`: Selector de escala temporal (`timeRate`), configurable desde `0.001` (1 ms/s) hasta `5.0` (5 s/s) mediante `this.solver.setTimeRate(val)`.
4. `btnBodePlot`: Abre el modal de respuesta en frecuencia (`openBodeModal`) y dispara `runBodePlotSweep()`.
5. `btnToggleProMode`: Conmuta `this.renderer.proMode` (vista esquematica tecnica monocromatica estilo SPICE/KiCad sin animacion de particulas).
6. `btnOpPoint`: Abre el modal de Punto de Operacion DC (`toggleOperatingPoint`), evaluando `buildOperatingPointData()`. Atajo: `Shift + P`.
7. `btnShareLink`: Serializa la topologia actual, la comprime en `deflate-raw` codificado en Base64URL (`#c=z...`) y copia el hipervinculo al portapapeles.
8. `btnExportPng`: Captura el buffer del canvas esquematico (`exportCanvasPNG`) y descarga un archivo `.png`.
9. `btnOpenShortcuts`: Muestra el modal `#shortcutsModal` con la matriz de atajos de teclado. Atajo: `?`.
10. `btnExportJson` / `btnImportJson` (`fileImportInput`): Exporta e importa el estado completo del circuito en formato `.json` validado por `sanitizeCircuitData()`.

### 3.2 Barra Flotante Inferior de Herramientas (`div.floating-toolbar`)
1. `btnToolSelect`: Activa el modo de seleccion y arrastre (`setTool('select')`). Atajo: `Esc`.
2. `btnToolWire`: Activa el modo de trazado ortogonal de conductores (`setTool('wire')`). Atajo: `W`.
3. `btnToolProbe`: Activa la punta de prueba interactiva (`setTool('probe')`). Clic simple mide tension $V(t)$; `Alt + Clic` mide corriente de rama $I(t)$. Atajo: `P`.
4. `btnRotate`: Incrementa `comp.rotation = (comp.rotation + 90) % 360` sobre los componentes seleccionados (`rotateSelected`). Atajo: `R`.
5. `btnDuplicate`: Clona el subgrafo seleccionado desplazando sus coordenadas de grilla (`duplicateSelected`). Atajo: `Ctrl + D`.
6. `btnDelete`: Elimina componentes, cables o nodos activos registrando instantanea en `undoStack` (`deleteSelected`). Atajo: `Supr` / `Backspace`.
7. `btnToggleConnectorDots`: Alterna la visibilidad de los terminales de conexion (`this.renderer.showConnectorDots`).
8. `btnToggleVoltages`: Alterna las etiquetas flotantes de potencial nodal en el lienzo (`this.renderer.showNodeVoltages`). Atajo: `V`.
9. `btnToggleOverload`: Activa o desactiva la destruccion termica por exceso de disipacion (`this.solver.overloadProtection`).
10. `btnCenterCam`: Calcula la caja envolvente (*bounding box*) del circuito y ajusta `camera.x`, `camera.y` y `camera.zoom` (`centerCamera`). Atajo: `C`.
11. `btnClearAll`: Limpia componentes, conductores, monitores y pilas de estado tras confirmacion.

### 3.3 Catalogo Lateral Izquierdo y Command Palette (`aside#leftPaletteSidebar` y `div#catalogPopupModal`)
1. `btnExpandPalette` / `btnMinimizePalette`: Despliega o repliega el panel lateral izquierdo (`toggleLeftPalette`). Atajo: `B`.
2. `btnToggleCatalogView`: Conmuta la disposicion del catalogo entre grilla compacta y lista densa (`catalogViewMode`), persistiendo en `localStorage`.
3. `btnOpenCommandPalette`: Abre el selector modal rapido `#catalogPopupModal`. Atajos: `/`, `Ctrl + F`, `Cmd + K`.
4. `compSearch` / `btnClearSearch`: Filtrado en tiempo real por nombre, prefijo estandar (`R`, `C`, `L`, `Q`, `M`, `D`, `U`, `V`, `T`) y diccionario de sinonimos tecnicos.
5. `exampleSelect`: Carga un circuito predefinido de `EXAMPLE_CIRCUITS` mediante `loadExample(id)`.
6. `quickAccessSection` / `categoryTabs` / `componentList`: Tira de favoritos/recientes, pestañas de categorias y lista arrastrable (*Drag & Drop*) hacia `#circuitCanvas`.

### 3.4 HUD de Alerta Termica (`div#burnAlertBanner`)
1. `btnRepairBurned`: Ejecuta `this.solver.repairAll(this.components)`, restableciendo `burned = false` y `heat = 0` en todos los elementos dañados.

### 3.5 Panel Derecho: Osciloscopio e Inspector (`aside#rightSidebar`)
1. `graphSpeedSelect`: Ajusta la ventana temporal horizontal del osciloscopio (`setWindowSize`).
2. `btnCloseRightSidebar`: Limpia la seleccion actual y oculta el panel derecho (`clearSelection`).
3. `oscTriggerSource` / `oscTriggerEdge` / `oscTriggerLevel` / `btnOscTrig50` / `btnOscTrigZero`: Controles de sincronizacion de disparo por flanco ascendente/descendente y nivel en voltios.
4. `inspectorBody`: Contenedor dinamico renderizado por `updateInspector()`. Incluye selector de modelos comerciales reales (1N4148, 1N4007, 1N5819, 2N2222, BC547, TIP31, 2N3906, BC557, TIP32, 2N7000, IRFZ44N, BS250, IRF9540N, LM741, TL071), controles deslizantes de parametros, telemetria instantanea (`updateLiveTelemetryDOM`) y tarjetas de metricas dinamicas (`renderDynamicCircuitMetricsHTML`).

### 3.6 Analizador de Precision Superior (`section#topExpandedGraphDock`)
1. Se despliega al hacer doble clic sobre un monitor del panel derecho.
2. `expTriggerSource` / `expTriggerLevel` / `btnExpTrig50` / `expTriggerEdge`: Sincronizacion dedicada del analizador expandido.
3. `btnToggleGraphCursors` / `expandedCursorModeSelect`: Habilita cursores de medicion en modo acoplado a traza (`track`) o barras libres (`free`).
4. `btnAutoCursorsMinMax`: Posiciona automaticamente los cursores A y B en los extremos valle/pico de la ventana (`autoPlaceCursorsMinMax`).
5. `btnAutoCursorsTau`: Posiciona los cursores al inicio del transitorio y al $63.2\%$ de excursion para lectura directa de la constante de tiempo $1\tau$ (`autoPlaceCursorsTau`).
6. `btnCloseExpandedGraph`: Contrae el dock superior.

### 3.7 Modales Analiticos (`div#opModal` y `div#bodeModal`)
1. **Punto de Operacion DC (`#opModal`):**
   - `btnRefreshOp`: Recalcula la solucion estacionaria y actualiza la tabla de potenciales nodales y balance de potencia ($\sum P_{\text{fuentes}}$ vs $\sum P_{\text{disipada}}$).
   - `btnCopyOpCsv`: Exporta la tabla de nodos y ramas en formato CSV al portapapeles.
   - `btnCloseOpModal`: Cierra el modal `.op`.
2. **Diagrama de Bode (`#bodeModal`):**
   - `bodeYAxisMode`: Conmuta el eje vertical primario entre Magnitud logaritmica ($\text{dB} = 20\log_{10}|H(j\omega)|$) y Tension lineal ($\text{V}$).
   - `bodeFMin` / `bodeFMax` / `bodePtsDec`: Parametros del barrido logaritmico en frecuencia.
   - `btnRecalcBode`: Ejecuta `runBodePlotSweep()` y redibuja `renderBodePlot()`.
   - `btnExportBodeCsv`: Genera y descarga el archivo `.csv` con columnas de frecuencia (Hz), magnitud (dB), magnitud lineal (V) y fase (grados).
   - `btnCloseBodeModal`: Cierra el analizador AC.

## 4. Ciclo de Vida de Ejecucion Por Frame (`ProtoSimApp.loop`)
1. `requestAnimationFrame` invoca `ProtoSimApp.prototype.loop()`.
2. Si `this.isRunning === true`, invoca `this.solver.stepFrame(this.components, this.wires, callback)`.
3. `CircuitSolver.stepFrame` subdivide el intervalo temporal en `subSteps` y ejecuta `stepPhysics(components, wires, dt, topo)`:
   - Reutiliza la topologia cacheada (`getTopology`) si la clave estructural `_computeTopologyKey` no cambio.
   - Clona la matriz base de conductancias lineales pre-estampadas (`staticA` -> `baseA`).
   - Itera el lazo de Newton-Raphson (`maxIter = 18`) estampando exclusivamente dispositivos no lineales (diodos, LED, Zener, BJT, MOSFET) y resolviendo $A \cdot x = b$ mediante `solveLinearSystem`.
   - Actualiza variables de estado de elementos reactivos (integracion trapezoidal en capacitores e inductores) y logica secuencial (`counter_4bit`, `ne555`, `relay_spdt`).
   - Verifica limites termicos en `checkOverload(c, dt)`.
4. El callback de sub-paso registra muestras `{ t, v, i }` en el pool preasignado del osciloscopio (`this.oscilloscope.recordSample`).
5. `this.renderer.render(this)` actualiza el canvas esquematico.
6. `this.oscilloscope.render(this)` actualiza los monitores de señal y el dock superior.
7. Cada 120 ms se refresca el DOM del inspector (`updateLiveTelemetryDOM` y `updateDynamicMetricsDOM`) para evitar reflujos de layout a 60 FPS.
