// === app.js ===
// ============================================================================
// PROTO-SIM: Controlador Principal de Interfaz, Secciones, Resizer y Atajos
// ============================================================================

window.ProtoSim = window.ProtoSim || {};

class ProtoSimApp {
  constructor() {
    this.components = [];
    this.wires = [];
    this.undoStack = [];
    this.redoStack = [];
    this.solver = new window.ProtoSim.CircuitSolver();
    this.isRunning = true;

    // Estado de herramientas e interacción
    this.activeCategory = 'all';
    this.searchQuery = '';
    this.circuitFilterQuery = '';
    this.catalogDenseView = false;
    this.isDraggingFromCatalog = false;
    this.catalogDragType = null;
    this._loadCatalogPrefs();
    this.activeTool = null;
    this.toolRotation = 0;

    this.selectedComponent = null;
    this.selectedWire = null;
    this.selectedNodeKey = null;
    this.selectedComponents = new Set();
    this.selectedWires = new Set();
    this.selectionBox = null;
    this.isBoxSelecting = false;
    this.boxStartScreen = { sx: 0, sy: 0 };
    this.boxSelectBaseComps = new Set();
    this.boxSelectBaseWires = new Set();
    this.probedComponents = new Map();
    this.pinnedMonitors = [];
    this.monitorModes = new Map();
    this.graphSizeClass = 'size-md';
    this.leftPanelWidth = 245;
    this.rightPanelWidth = 340;
    this.expandedMonitorId = null;
    this.expandedDockHeight = 350;

    this.hoverGrid = { gx: 0, gy: 0 };
    this.hoverWorld = { wx: 0, wy: 0 };
    this.hoveredPin = null;
    this.hoveredComponent = null;
    this.hoveredWire = null;
    this.altKeyPressed = false;
    this.wiringStart = null;

    this.isDraggingComp = false;
    this.draggedComp = null;
    this.dragStartGrid = null;
    this.dragLastGrid = null;
    this.hasMovedDuringDrag = false;

    this.isPanning = false;
    this.panStartMouse = { x: 0, y: 0 };
    this.panStartCam = { x: 0, y: 0 };

    this.idCounter = 100;

    this.initDOM();
    this.initSidebarResizer();
    this.initCanvasEvents();
    this.initKeyboardShortcuts();
    this.renderPalette();

    // Cargar circuito inicial
    this.loadExample('rectifier_filter');

    // Si la URL trae un circuito compartido (#c=...), reemplaza al ejemplo inicial
    this.loadCircuitFromHash();

    // Iniciar bucle de simulación a 60 FPS
    this.lastFrameTime = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  _captureSnapshot() {
    return {
      components: this.components.map((c) => ({
        id: c.id,
        type: c.type,
        name: c.name,
        gx: c.gx,
        gy: c.gy,
        rotation: c.rotation,
        props: JSON.parse(JSON.stringify(c.props || {})),
        pinVoltages: {}
      })),
      wires: this.wires.map((w) => ({
        gx1: w.gx1,
        gy1: w.gy1,
        gx2: w.gx2,
        gy2: w.gy2,
        current: 0,
        startAnchor: w.startAnchor,
        endAnchor: w.endAnchor
      })),
      pinnedMonitors: [...this.pinnedMonitors]
    };
  }

  saveUndoSnapshot(clearRedo = true) {
    this.undoStack.push(this._captureSnapshot());
    if (this.undoStack.length > 30) {
      this.undoStack.shift();
    }
    if (clearRedo) {
      this.redoStack = [];
    }
  }

  undo() {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(this._captureSnapshot());
    if (this.redoStack.length > 30) {
      this.redoStack.shift();
    }
    const prev = this.undoStack.pop();
    this.components = prev.components;
    this.wires = prev.wires;
    this.pinnedMonitors = prev.pinnedMonitors || [];
    this.selectedComponents.clear();
    this.selectedWires.clear();
    this.selectedComponent = this.components[0] || null;
    if (this.selectedComponent) this.selectedComponents.add(this.selectedComponent);
    this.selectedWire = null;
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  redo() {
    if (!this.redoStack || this.redoStack.length === 0) return;
    this.undoStack.push(this._captureSnapshot());
    if (this.undoStack.length > 30) {
      this.undoStack.shift();
    }
    const next = this.redoStack.pop();
    this.components = next.components;
    this.wires = next.wires;
    this.pinnedMonitors = next.pinnedMonitors || [];
    this.selectedComponents.clear();
    this.selectedWires.clear();
    this.selectedComponent = this.components[0] || null;
    if (this.selectedComponent) this.selectedComponents.add(this.selectedComponent);
    this.selectedWire = null;
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  initDOM() {
    this.canvas = document.getElementById('circuitCanvas');
    this.renderer = new window.ProtoSim.CircuitRenderer(this.canvas);
    this.renderer.resize();

    this.oscCanvas = document.getElementById('oscCanvas');
    this.oscChannelsEl = document.getElementById('oscChannels');
    this.oscilloscope = new window.ProtoSim.Oscilloscope(this.oscCanvas, this.oscChannelsEl);
    this.oscilloscope.resize();

    window.addEventListener('resize', () => {
      this.renderer.resize();
      this.oscilloscope.resize();
      if (document.getElementById('bodeModal')?.classList.contains('visible')) {
        this.renderBodePlot();
      }
    });

    // Pestañas de categorías
    const tabsContainer = document.getElementById('categoryTabs');
    tabsContainer.innerHTML = window.ProtoSim.CATEGORIES.map(
      (cat) => `<button class="cat-tab ${cat.id === 'all' ? 'active' : ''}" data-cat="${cat.id}">${cat.name}</button>`
    ).join('');

    tabsContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-tab');
      if (!btn) return;
      this.activeCategory = btn.dataset.cat;
      tabsContainer.querySelectorAll('.cat-tab').forEach((b) => b.classList.toggle('active', b === btn));
      this.renderPalette();
    });

    // Búsqueda de componentes en el catálogo izquierdo
    const searchInput = document.getElementById('compSearch');
    const clearSearchBtn = document.getElementById('btnClearSearch');
    const kbdHint = document.getElementById('searchKbdHint');

    const updateSearchUI = () => {
      this.searchQuery = searchInput.value.trim().toLowerCase();
      clearSearchBtn.classList.toggle('visible', this.searchQuery.length > 0);
      kbdHint.style.display = this.searchQuery.length > 0 ? 'none' : 'block';
      this.renderPalette();
    };

    searchInput.addEventListener('input', updateSearchUI);
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        this.openCatalogPopup(searchInput.value.trim());
      }
    });
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      updateSearchUI();
      searchInput.focus();
    });

    // Minimizar / Expandir panel izquierdo, vista densa y Command Palette
    document.getElementById('btnMinimizePalette')?.addEventListener('click', () => this.toggleLeftPalette(true));
    document.getElementById('btnExpandPalette')?.addEventListener('click', () => this.toggleLeftPalette(false));
    document.getElementById('btnOpenCommandPalette')?.addEventListener('click', () => {
      this.openCatalogPopup(searchInput?.value.trim() || '');
    });
    const viewBtn = document.getElementById('btnToggleCatalogView');
    if (viewBtn) {
      viewBtn.textContent = this.catalogDenseView ? 'Grilla' : 'Lista';
      viewBtn.addEventListener('click', () => {
        this.catalogDenseView = !this.catalogDenseView;
        viewBtn.textContent = this.catalogDenseView ? 'Grilla' : 'Lista';
        document.getElementById('componentList')?.classList.toggle('dense-list', this.catalogDenseView);
        this._saveCatalogPrefs();
      });
    }

    const minSearchInput = document.getElementById('minCatalogSearch');
    if (minSearchInput) {
      minSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          this.openCatalogPopup(minSearchInput.value.trim());
        }
      });
    }
    document.getElementById('btnOpenSearchPopup')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openCatalogPopup(minSearchInput?.value.trim() || '');
    });
    document.getElementById('btnCloseRightSidebar')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.pinnedMonitors = [];
      this.clearSelection();
    });

    // Inicializar eventos del Pop-up Selector de Componentes
    this.initCatalogPopupEvents();

    // Buscador de elementos colocados en el circuito actual (opcional si existiera)
    const circuitSearchInput = document.getElementById('circuitElementSearch');
    if (circuitSearchInput) {
      circuitSearchInput.addEventListener('input', (e) => {
        this.circuitFilterQuery = e.target.value.trim().toLowerCase();
        this.renderCircuitFinder();
      });
    }

    // Controles de simulación (Play/Pause, Reset, Selector de Δt y Velocidad de Gráfico)
    this.btnPlayPause = document.getElementById('btnPlayPause');
    this.btnPlayPauseText = document.getElementById('btnPlayPauseText');
    this.simStatusDot = document.getElementById('simStatusDot');
    this.simTimeLabel = document.getElementById('simTimeLabel');

    this.btnPlayPause.addEventListener('click', () => this.toggleSimulation());
    document.getElementById('btnStepSim')?.addEventListener('click', () => this.stepSimulationManual());
    document.getElementById('btnResetSim').addEventListener('click', () => this.resetSimulation());

    const deltaTSelect = document.getElementById('simDeltaTSelect');
    if (deltaTSelect) {
      deltaTSelect.addEventListener('change', (e) => {
        const rate = parseFloat(e.target.value);
        if (!isNaN(rate) && rate > 0) {
          this.solver.setTimeRate(rate);
        }
      });
    }

    const graphSpeedSelect = document.getElementById('graphSpeedSelect');
    if (graphSpeedSelect) {
      graphSpeedSelect.addEventListener('click', (e) => e.stopPropagation());
      graphSpeedSelect.addEventListener('change', (e) => {
        this.setGraphSweepSpeed(Number(e.target.value));
      });
    }

    // Selector de circuitos de ejemplo (opcional si existiera en el DOM)
    const exampleSelect = document.getElementById('exampleSelect');
    if (exampleSelect) {
      exampleSelect.innerHTML =
        `<option value="">Circuitos de Ejemplo...</option>` +
        Object.values(window.ProtoSim.EXAMPLE_CIRCUITS)
          .map((ex) => `<option value="${ex.id}">${ex.title}</option>`)
          .join('');

      exampleSelect.addEventListener('change', (e) => {
        if (e.target.value) {
          this.loadExample(e.target.value);
        }
        e.target.blur();
      });
    }

    // Selector rápido "+ Agregar gráfico..." en el panel derecho
    const addGraphSelect = document.getElementById('addGraphSelect');
    if (addGraphSelect) {
      addGraphSelect.addEventListener('click', (e) => e.stopPropagation());
      addGraphSelect.addEventListener('change', (e) => {
        const compId = e.target.value;
        if (compId) {
          this.addPinnedMonitor(compId);
          e.target.value = '';
        }
      });
    }

    // Secciones colapsables del panel derecho
    this.initRightPanelCollapsibleSections();

    // Botones de barra flotante inferior
    document.getElementById('btnToolSelect').addEventListener('click', () => this.setActiveTool(null));
    document.getElementById('btnToolWire').addEventListener('click', () => this.setActiveTool('wire'));
    document.getElementById('btnToolProbe')?.addEventListener('click', () => {
      this.setActiveTool(this.activeTool === 'probe' ? null : 'probe');
    });
    document.getElementById('btnToggleProMode')?.addEventListener('click', (e) => {
      this.renderer.proMode = !this.renderer.proMode;
      this.renderer.showCurrentDots = !this.renderer.proMode;
      e.currentTarget.classList.toggle('btn-active', this.renderer.proMode);
    });
    document.getElementById('btnBodePlot')?.addEventListener('click', () => {
      this.runBodePlotSweep();
    });
    document.getElementById('btnRotate').addEventListener('click', () => this.rotateSelectedOrTool());
    document.getElementById('btnDuplicate')?.addEventListener('click', () => this.duplicateSelected());
    document.getElementById('btnDelete').addEventListener('click', () => this.deleteSelected());
    document.getElementById('btnClearAll').addEventListener('click', () => {
      this.saveUndoSnapshot();
      this.components = [];
      this.wires = [];
      this.wiringStart = null;
      this.activeTool = null;
      this.probedComponents.clear();
      this.pinnedMonitors = [];
      this.selectedComponent = null;
      this.selectedWire = null;
      this.selectedNodeKey = null;
      this.selectedComponents.clear();
      this.selectedWires.clear();
      this.selectionBox = null;
      this.solver.resetState(this.components, this.wires);
      this.oscilloscope.clear();
      this.updateBurnBanner();
      this.renderPinnedMonitorsDOM();
      this.renderCircuitFinder();
      this.updateInspector();
    });

    document.getElementById('btnCenterCam').addEventListener('click', () => this.centerCamera());

    document.getElementById('btnToggleConnectorDots')?.addEventListener('click', (e) => {
      this.renderer.showConnectorDots = !this.renderer.showConnectorDots;
      e.currentTarget.classList.toggle('btn-active', this.renderer.showConnectorDots);
    });

    document.getElementById('btnToggleVoltages').addEventListener('click', () => this.toggleNodeVoltages());

    document.getElementById('btnToggleOverload').addEventListener('click', (e) => {
      this.solver.overloadEnabled = !this.solver.overloadEnabled;
      e.currentTarget.classList.toggle('btn-active', this.solver.overloadEnabled);
      e.currentTarget.dataset.tooltip = this.solver.overloadEnabled
        ? 'Quemar por exceso de potencia (Activo)'
        : 'Modo Indestructible (Sin sobrecargas)';
      if (!this.solver.overloadEnabled) {
        this.solver.repairAll(this.components);
        this.updateBurnBanner();
      }
    });

    document.getElementById('btnRepairBurned').addEventListener('click', () => {
      this.solver.repairAll(this.components);
      this.updateBurnBanner();
      this.updateInspector();
    });

    // Controles opcionales si existieran
    document.getElementById('oscToggleTitle')?.addEventListener('click', () => this.toggleOscilloscopeDrawer());
    document.getElementById('btnOscFollowSel')?.addEventListener('click', (e) => {
      this.oscilloscope.followSelection = !this.oscilloscope.followSelection;
      e.currentTarget.classList.toggle('btn-active', this.oscilloscope.followSelection);
    });
    document.getElementById('oscTimeZoom')?.addEventListener('change', (e) => {
      this.setGraphSweepSpeed(Number(e.target.value));
    });
    document.getElementById('btnOscCurrent')?.addEventListener('click', (e) => {
      this.oscilloscope.showCurrent = !this.oscilloscope.showCurrent;
      e.currentTarget.classList.toggle('btn-active', this.oscilloscope.showCurrent);
    });
    document.getElementById('btnOscClear')?.addEventListener('click', () => {
      this.oscilloscope.clear();
    });

    // Modal de Atajos de Teclado
    const shortcutsModal = document.getElementById('shortcutsModal');
    document.getElementById('btnOpenShortcuts')?.addEventListener('click', () => {
      shortcutsModal.classList.add('visible');
    });
    document.getElementById('btnCloseShortcuts')?.addEventListener('click', () => {
      shortcutsModal.classList.remove('visible');
    });
    shortcutsModal?.addEventListener('click', (e) => {
      if (e.target === shortcutsModal) shortcutsModal.classList.remove('visible');
    });

    // Exportar / Importar JSON y Captura PNG
    document.getElementById('btnExportJson').addEventListener('click', () => this.exportCircuitJSON());
    document.getElementById('btnExportPng')?.addEventListener('click', () => this.exportCanvasPNG());
    document.getElementById('btnImportJson').addEventListener('click', () => {
      document.getElementById('fileImportInput').click();
    });
    document.getElementById('fileImportInput').addEventListener('change', (e) => this.importCircuitJSON(e));

    // Compartir por link y Tabla de Punto de Operación (.op)
    document.getElementById('btnShareLink')?.addEventListener('click', () => this.shareCircuitLink());
    document.getElementById('btnOpPoint')?.addEventListener('click', () => this.toggleOperatingPoint());
    document.getElementById('btnCloseOpModal')?.addEventListener('click', () => this.closeOperatingPoint());
    document.getElementById('btnRefreshOp')?.addEventListener('click', () => this.renderOperatingPoint());
    document.getElementById('btnCopyOpCsv')?.addEventListener('click', () => this.copyOperatingPointCSV());
    const opModal = document.getElementById('opModal');
    opModal?.addEventListener('click', (e) => {
      if (e.target === opModal) this.closeOperatingPoint();
    });

    // Modal de Diagrama de Bode Interactivo (Análisis AC)
    this.initBodeModalEvents();
  }

  // Divisores arrastrables para la barra izquierda (Catálogo), barra derecha (Inspector) y gráfico expandido superior
  initSidebarResizer() {
    const resizer = document.getElementById('rightSidebarResizer');
    const rightSidebar = document.getElementById('rightSidebar');
    const leftResizer = document.getElementById('leftSidebarResizer');
    const leftSidebar = document.getElementById('leftPaletteSidebar');
    const topGraphResizer = document.getElementById('expandedGraphResizer');

    let isResizingRight = false;
    let isResizingLeft = false;
    let isResizingTopDock = false;

    if (resizer && rightSidebar) {
      resizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isResizingRight = true;
        resizer.classList.add('dragging');
        document.body.classList?.add('is-resizing-panel');
        document.body.style.cursor = 'ew-resize';
      });
    }

    if (leftResizer && leftSidebar) {
      leftResizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isResizingLeft = true;
        leftResizer.classList.add('dragging');
        document.body.classList?.add('is-resizing-panel');
        document.body.style.cursor = 'ew-resize';
      });
    }

    if (topGraphResizer) {
      topGraphResizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isResizingTopDock = true;
        topGraphResizer.classList.add('dragging');
        document.body.classList?.add('is-resizing-panel');
        document.body.style.cursor = 'ns-resize';
      });
    }

    window.addEventListener('mousemove', (e) => {
      if (isResizingRight) {
        const newWidth = Math.min(720, Math.max(240, window.innerWidth - e.clientX));
        this.setRightSidebarWidth(newWidth);
      } else if (isResizingLeft) {
        const newWidth = Math.min(440, Math.max(200, e.clientX));
        this.setLeftSidebarWidth(newWidth);
      } else if (isResizingTopDock) {
        const maxH = Math.max(300, (window.innerHeight || 800) - 240);
        const newHeight = Math.min(maxH, Math.max(230, e.clientY));
        this.setExpandedDockHeight(newHeight);
      }
    });

    window.addEventListener('mouseup', () => {
      if (isResizingRight || isResizingLeft || isResizingTopDock) {
        isResizingRight = false;
        isResizingLeft = false;
        isResizingTopDock = false;
        resizer?.classList.remove('dragging');
        leftResizer?.classList.remove('dragging');
        topGraphResizer?.classList.remove('dragging');
        document.body.classList?.remove('is-resizing-panel');
        document.body.style.cursor = '';
      }
    });

    // Controles del panel superior de gráfico expandido y cursores de medición (ΔV, Δt)
    document.getElementById('btnToggleGraphCursors')?.addEventListener('click', () => {
      this.oscilloscope.cursorsEnabled = !this.oscilloscope.cursorsEnabled;
      this.syncExpandedCursorControlsUI();
    });

    document.getElementById('expandedCursorModeSelect')?.addEventListener('change', (e) => {
      this.oscilloscope.cursorMode = e.target.value;
      this.syncExpandedCursorControlsUI();
    });

    document.getElementById('btnAutoCursorsMinMax')?.addEventListener('click', () => {
      if (!this.expandedMonitorId) return;
      this.oscilloscope.cursorsEnabled = true;
      this.oscilloscope.autoPlaceCursorsMinMax(this.expandedMonitorId);
      this.syncExpandedCursorControlsUI();
    });

    document.getElementById('btnAutoCursorsTau')?.addEventListener('click', () => {
      if (!this.expandedMonitorId) return;
      this.oscilloscope.cursorsEnabled = true;
      this.oscilloscope.autoPlaceCursorsTau(this.expandedMonitorId);
      this.syncExpandedCursorControlsUI();
    });

    document.getElementById('btnCloseExpandedGraph')?.addEventListener('click', () => {
      this.closeExpandedGraph();
    });

    // Botones de ancho predefinido (Chico, Normal, Grande, XL)
    document.querySelectorAll('[data-panel-width]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.panelWidth);
        this.setRightSidebarWidth(w);
      });
    });

    // Botones de altura de gráficos (S, M, L)
    document.querySelectorAll('[data-graph-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.graphSizeClass = btn.dataset.graphSize;
        document.querySelectorAll('[data-graph-size]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.inspector-scope-canvas-wrap').forEach((wrap) => {
          wrap.className = `inspector-scope-canvas-wrap ${this.graphSizeClass}`;
        });
      });
    });
  }

  setExpandedDockHeight(heightPx) {
    const maxH = Math.max(300, (window.innerHeight || 800) - 240);
    const clamped = Math.max(230, Math.min(maxH, heightPx));
    this.expandedDockHeight = clamped;
    const dock = document.getElementById('topExpandedGraphDock');
    if (dock && !dock.classList.contains('collapsed')) {
      dock.style.height = `${clamped}px`;
    }
    this.renderer.resize();
  }

  getMonitorDisplayLabel(mId) {
    if (!mId) return 'Señal';
    if (mId.startsWith('node_')) {
      return `Nodo (${mId.slice(5)})`;
    }
    if (mId.startsWith('wire_')) {
      return 'Cable Conductor';
    }
    const comp = this.components.find((c) => c.id === mId);
    if (!comp) return mId;
    const def = window.ProtoSim.COMPONENT_LIBRARY[comp.type];
    return `${comp.name} (${def?.name || comp.type})`;
  }

  syncExpandedCursorControlsUI() {
    const btnToggle = document.getElementById('btnToggleGraphCursors');
    const modeSel = document.getElementById('expandedCursorModeSelect');
    const deltaBar = document.getElementById('expandedDeltaBar');
    if (btnToggle) {
      btnToggle.classList.toggle('btn-active', Boolean(this.oscilloscope.cursorsEnabled));
    }
    if (modeSel) {
      modeSel.value = this.oscilloscope.cursorMode || 'track';
    }
    if (deltaBar) {
      deltaBar.style.display = this.oscilloscope.cursorsEnabled ? 'flex' : 'none';
    }
  }

  renderExpandedGraphHeader() {
    const titleEl = document.getElementById('expandedGraphTitle');
    const tabsEl = document.getElementById('expandedGraphTabs');
    if (titleEl && this.expandedMonitorId) {
      titleEl.textContent = this.getMonitorDisplayLabel(this.expandedMonitorId);
    }
    if (tabsEl) {
      const monitorIds = this.getDisplayedMonitorIds();
      if (this.expandedMonitorId && !monitorIds.includes(this.expandedMonitorId)) {
        monitorIds.unshift(this.expandedMonitorId);
      }
      tabsEl.innerHTML = monitorIds
        .map((mId) => {
          const active = mId === this.expandedMonitorId ? 'active' : '';
          let shortLabel = mId;
          if (mId.startsWith('node_')) shortLabel = `Nodo (${mId.slice(5)})`;
          else if (mId.startsWith('wire_')) shortLabel = 'Cable';
          else {
            const c = this.components.find((x) => x.id === mId);
            shortLabel = c ? `${c.name}` : mId;
          }
          return `<button class="expanded-signal-tab ${active}" data-switch-expanded="${mId}" title="Ver ${this.getMonitorDisplayLabel(mId)} en el osciloscopio superior">${shortLabel}</button>`;
        })
        .join('');

      tabsEl.querySelectorAll('[data-switch-expanded]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.openExpandedGraph(btn.dataset.switchExpanded);
        });
      });
    }
  }

  openExpandedGraph(monitorId) {
    if (!monitorId) return;
    this.expandedMonitorId = monitorId;
    const dock = document.getElementById('topExpandedGraphDock');
    if (dock) {
      dock.classList.remove('collapsed');
      dock.style.height = `${this.expandedDockHeight || 350}px`;
    }
    this.oscilloscope.cursorsEnabled = true;
    this.syncExpandedCursorControlsUI();
    this.renderExpandedGraphHeader();
    this.renderer.resize();
  }

  closeExpandedGraph() {
    this.expandedMonitorId = null;
    const dock = document.getElementById('topExpandedGraphDock');
    if (dock) {
      dock.classList.add('collapsed');
    }
    this.renderer.resize();
  }

  syncFloatingToolbarOffsets() {
    if (!document.body || !document.body.style || typeof document.body.style.setProperty !== 'function') return;
    const leftSidebar = document.getElementById('leftPaletteSidebar');
    const rightSidebar = document.getElementById('rightSidebar');
    const leftOpen = leftSidebar && !leftSidebar.classList.contains('minimized');
    const rightOpen = rightSidebar && !rightSidebar.classList.contains('hidden');
    const leftPx = leftOpen ? this.leftPanelWidth || 245 : 0;
    const rightPx = rightOpen ? this.rightPanelWidth || 335 : 0;
    document.body.style.setProperty('--left-panel-offset', `${leftPx}px`);
    document.body.style.setProperty('--right-panel-offset', `${rightPx}px`);
  }

  setLeftSidebarWidth(widthPx) {
    const rightSidebar = document.getElementById('rightSidebar');
    const rightOpen = rightSidebar && !rightSidebar.classList.contains('hidden');
    const rightPx = rightOpen ? this.rightPanelWidth || 335 : 0;
    const winW = window.innerWidth || 1280;
    // Garantizar que la barra de catálogo izquierda nunca solape los controles centrales ni la barra inferior
    const maxSafeWidth = Math.max(245, Math.min(390, winW - rightPx - 670));
    const clampedWidth = Math.max(200, Math.min(maxSafeWidth, widthPx));

    this.leftPanelWidth = clampedWidth;
    const leftSidebar = document.getElementById('leftPaletteSidebar');
    const leftResizer = document.getElementById('leftSidebarResizer');
    if (leftSidebar) {
      leftSidebar.style.width = `${clampedWidth}px`;
    }
    if (leftResizer) {
      leftResizer.style.left = `${clampedWidth}px`;
    }
    document.querySelectorAll('.comp-section-grid').forEach((grid) => {
      grid.classList.toggle('three-cols', clampedWidth >= 325);
    });
    this.syncFloatingToolbarOffsets();
  }

  setRightSidebarWidth(widthPx) {
    const leftSidebar = document.getElementById('leftPaletteSidebar');
    const leftPx = leftSidebar && !leftSidebar.classList.contains('minimized') ? this.leftPanelWidth || 245 : 0;
    const winW = window.innerWidth || 1280;
    // Garantizar que el panel derecho nunca invada el espacio mínimo requerido por la barra inferior de herramientas
    const maxSafeWidth = Math.max(280, Math.min(620, winW - leftPx - 670));
    const clampedWidth = Math.max(240, Math.min(maxSafeWidth, widthPx));

    this.rightPanelWidth = clampedWidth;
    const rightSidebar = document.getElementById('rightSidebar');
    const resizer = document.getElementById('rightSidebarResizer');
    const graphsList = document.getElementById('pinnedGraphsList');
    if (rightSidebar) {
      rightSidebar.style.width = `${clampedWidth}px`;
    }
    if (resizer) {
      resizer.style.right = `${clampedWidth}px`;
    }
    if (graphsList) {
      graphsList.classList.toggle('two-cols', clampedWidth >= 520 && this.pinnedMonitors.length >= 2);
    }
    document.querySelectorAll('[data-panel-width]').forEach((btn) => {
      btn.classList.toggle('active', Math.abs(Number(btn.dataset.panelWidth) - clampedWidth) < 25);
    });
    this.syncFloatingToolbarOffsets();
    this.oscilloscope.resize();
  }

  cycleRightSidebarWidth() {
    const presets = [270, 340, 480, 640];
    const curIdx = presets.findIndex((p) => Math.abs(p - this.rightPanelWidth) < 35);
    const nextWidth = presets[(curIdx + 1) % presets.length];
    this.setRightSidebarWidth(nextWidth);
  }

  initRightPanelCollapsibleSections() {
    const setupToggle = (headerId, bodyId, caretId) => {
      const header = document.getElementById(headerId);
      const body = document.getElementById(bodyId);
      const caret = document.getElementById(caretId);
      if (!header || !body) return;
      header.addEventListener('click', (e) => {
        if (e.target.tagName === 'SELECT' || e.target.tagName === 'OPTION' || e.target.tagName === 'BUTTON') return;
        const isHidden = body.style.display === 'none';
        body.style.display = isHidden ? '' : 'none';
        if (caret) caret.textContent = isHidden ? '▾' : '▸';
      });
    };

    setupToggle('secHeaderGraphs', 'pinnedGraphsList', 'caretGraphs');
    setupToggle('secHeaderProps', 'inspectorBody', 'caretProps');
    setupToggle('secHeaderFinder', 'circuitFinderBody', 'caretFinder');
  }

  getDisplayedMonitorIds() {
    const ids = [];
    if (this.selectedComponent && this.selectedComponent.type !== 'gnd') {
      ids.push(this.selectedComponent.id);
    } else if (this.selectedNodeKey) {
      ids.push(`node_${this.selectedNodeKey}`);
    } else if (this.selectedWire) {
      const wIdx = this.wires.indexOf(this.selectedWire);
      if (wIdx >= 0) ids.push(`wire_${wIdx}`);
    }

    for (const cid of this.pinnedMonitors) {
      const isValidComp = this.components.some((c) => c.id === cid);
      const isValidNode = typeof cid === 'string' && cid.startsWith('node_');
      const isValidWire =
        typeof cid === 'string' &&
        cid.startsWith('wire_') &&
        Number(cid.slice(5)) >= 0 &&
        Number(cid.slice(5)) < this.wires.length;
      if (!ids.includes(cid) && (isValidComp || isValidNode || isValidWire)) {
        ids.push(cid);
      }
    }
    return ids;
  }

  // Gestión de gráficos múltiples en el panel derecho (tanto componentes como nodos y cables)
  addPinnedMonitor(compId, exclusive = false, options = {}) {
    if (options && options.preferCurrent !== undefined) {
      this.monitorModes.set(compId, options.preferCurrent ? 'current' : 'default');
    }
    if (exclusive) {
      this.pinnedMonitors = [compId];
    } else if (!this.pinnedMonitors.includes(compId)) {
      this.pinnedMonitors.push(compId);
    }
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  removePinnedMonitor(compId) {
    this.pinnedMonitors = this.pinnedMonitors.filter((id) => id !== compId);
    this.monitorModes.delete(compId);
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  updateAddGraphDropdown() {
    const sel = document.getElementById('addGraphSelect');
    if (!sel) return;
    const validComps = this.components.filter((c) => c.type !== 'gnd');
    sel.innerHTML =
      `<option value="">+ Agregar gráfico...</option>` +
      validComps
        .map((c) => {
          const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
          const already = this.pinnedMonitors.includes(c.id) ? ' (Activo)' : '';
          return `<option value="${c.id}">${c.name} — ${def?.name || c.type}${already}</option>`;
        })
        .join('');
  }

  renderPinnedMonitorsDOM() {
    const listEl = document.getElementById('pinnedGraphsList');
    if (!listEl) return;

    this.pinnedMonitors = this.pinnedMonitors.filter(
      (id) =>
        (typeof id === 'string' && id.startsWith('node_')) ||
        (typeof id === 'string' && id.startsWith('wire_') && Number(id.slice(5)) < this.wires.length) ||
        this.components.some((c) => c.id === id)
    );
    const monitorIds = this.getDisplayedMonitorIds();
    listEl.classList.toggle('two-cols', this.rightPanelWidth >= 520 && monitorIds.length >= 2);
    this.updateAddGraphDropdown();

    if (this.expandedMonitorId) {
      const stillValid =
        this.expandedMonitorId.startsWith('node_') ||
        this.expandedMonitorId.startsWith('wire_') ||
        this.components.some((c) => c.id === this.expandedMonitorId);
      if (!stillValid) {
        this.closeExpandedGraph();
      } else {
        this.renderExpandedGraphHeader();
      }
    }

    if (monitorIds.length === 0) {
      listEl.innerHTML = `
        <div class="pinned-graphs-empty">
          Seleccioná un componente, cable o nodo para visualizar su señal en vivo.
        </div>
      `;
      return;
    }

    listEl.innerHTML = monitorIds
      .map((mId) => {
        if (mId.startsWith('node_')) {
          const nKey = mId.slice(5);
          const isPinned = this.pinnedMonitors.includes(mId);
          return `
            <div class="inspector-scope-card" data-monitor-id="${mId}" title="Doble clic para ampliar este gráfico arriba y medir ΔV / Δt con cursores">
              <div class="inspector-scope-header">
                <span style="cursor:pointer;" data-focus-node="${nKey}" title="Clic para inspeccionar el Nodo (${nKey})">
                  Nodo (${nKey})
                </span>
                <div style="display:flex;align-items:center;gap:5px;">
                  <span style="font-size:9.5px;color:#94a3b8;"><span style="color:#00ff9d">―V(t)</span></span>
                  <button class="pinned-graph-close" data-expand-monitor="${mId}" title="Ampliar gráfico en panel superior con cursores (Doble clic)">Ampliar</button>
                  ${isPinned ? `<button class="pinned-graph-close" data-close-monitor="${mId}" title="Quitar gráfico de nodo fijado">✕</button>` : ''}
                </div>
              </div>
              <div class="inspector-scope-canvas-wrap ${this.graphSizeClass}">
                <canvas class="inspector-scope-canvas" id="pinCanvas_${mId}"></canvas>
              </div>
              <div class="inspector-scope-stats">
                <div>V inst<strong id="pinStatV_${mId}">0 V</strong></div>
                <div>I inst<strong id="pinStatI_${mId}">0 A</strong></div>
                <div>Vpp<strong id="pinStatVpp_${mId}">0 V</strong></div>
                <div>Vrms<strong id="pinStatVrms_${mId}">0 V</strong></div>
              </div>
            </div>
          `;
        }

        if (mId.startsWith('wire_')) {
          const isPinned = this.pinnedMonitors.includes(mId);
          const preferI = this.monitorModes.get(mId) === 'current';
          const legendHtml = preferI
            ? `<span style="color:#facc15;font-weight:700;">―I(t)</span> <span style="color:#00ff9d;opacity:0.75;">--V</span>`
            : `<span style="color:#00ff9d">―V</span> <span style="color:#facc15">--I</span>`;
          return `
            <div class="inspector-scope-card" data-monitor-id="${mId}" title="Doble clic para ampliar este gráfico arriba y medir ΔV / Δt con cursores">
              <div class="inspector-scope-header">
                <span>Cable Conductor</span>
                <div style="display:flex;align-items:center;gap:5px;">
                  <span style="font-size:9.5px;color:#94a3b8;">${legendHtml}</span>
                  <button class="pinned-graph-close" data-expand-monitor="${mId}" title="Ampliar gráfico en panel superior con cursores (Doble clic)">Ampliar</button>
                  ${isPinned ? `<button class="pinned-graph-close" data-close-monitor="${mId}" title="Quitar gráfico de cable fijado">✕</button>` : ''}
                </div>
              </div>
              <div class="inspector-scope-canvas-wrap ${this.graphSizeClass}">
                <canvas class="inspector-scope-canvas" id="pinCanvas_${mId}"></canvas>
              </div>
              <div class="inspector-scope-stats">
                <div>V inst<strong id="pinStatV_${mId}">0 V</strong></div>
                <div>I inst<strong id="pinStatI_${mId}">0 A</strong></div>
                <div>Vpp<strong id="pinStatVpp_${mId}">0 V</strong></div>
                <div>Vrms<strong id="pinStatVrms_${mId}">0 V</strong></div>
              </div>
            </div>
          `;
        }

        const comp = this.components.find((c) => c.id === mId);
        if (!comp) return '';
        const def = window.ProtoSim.COMPONENT_LIBRARY[comp.type];
        const isPinned = this.pinnedMonitors.includes(comp.id);
        const preferI = this.monitorModes.get(comp.id) === 'current';
        const legendHtml = preferI
          ? `<span style="color:#facc15;font-weight:700;">―I(t)</span> <span style="color:#00ff9d;opacity:0.75;">--V</span>`
          : `<span style="color:#00ff9d">―V</span> <span style="color:#facc15">--I</span>`;
        return `
          <div class="inspector-scope-card" data-monitor-id="${comp.id}" title="Doble clic para ampliar este gráfico arriba y medir ΔV / Δt con cursores">
            <div class="inspector-scope-header">
              <span style="cursor:pointer;" data-focus-comp="${comp.id}" title="Clic para editar propiedades de ${comp.name}">
                ${comp.name} <span style="font-weight:400;color:#94a3b8;">(${def?.name || comp.type})</span>
              </span>
              <div style="display:flex;align-items:center;gap:5px;">
                <span style="font-size:9.5px;color:#94a3b8;">${legendHtml}</span>
                <button class="pinned-graph-close" data-expand-monitor="${comp.id}" title="Ampliar gráfico en panel superior con cursores (Doble clic)">Ampliar</button>
                ${isPinned ? `<button class="pinned-graph-close" data-close-monitor="${comp.id}" title="Quitar de comparativa">✕</button>` : ''}
              </div>
            </div>
            <div class="inspector-scope-canvas-wrap ${this.graphSizeClass}">
              <canvas class="inspector-scope-canvas" id="pinCanvas_${comp.id}"></canvas>
            </div>
            <div class="inspector-scope-stats">
              <div>V inst<strong id="pinStatV_${comp.id}">0 V</strong></div>
              <div>I inst<strong id="pinStatI_${comp.id}">0 A</strong></div>
              <div>Vpp<strong id="pinStatVpp_${comp.id}">0 V</strong></div>
              <div>Vrms<strong id="pinStatVrms_${comp.id}">0 V</strong></div>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.inspector-scope-card').forEach((card) => {
      card.addEventListener('dblclick', (e) => {
        if (e.target.closest('[data-close-monitor]')) return;
        const mId = card.dataset.monitorId;
        if (mId) this.openExpandedGraph(mId);
      });
    });

    listEl.querySelectorAll('[data-expand-monitor]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openExpandedGraph(btn.dataset.expandMonitor);
      });
    });

    listEl.querySelectorAll('[data-close-monitor]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.removePinnedMonitor(btn.dataset.closeMonitor);
      });
    });

    listEl.querySelectorAll('[data-focus-comp]').forEach((el) => {
      el.addEventListener('click', () => {
        const c = this.components.find((x) => x.id === el.dataset.focusComp);
        if (c) this.selectComponent(c);
      });
    });

    listEl.querySelectorAll('[data-focus-node]').forEach((el) => {
      el.addEventListener('click', () => {
        if (el.dataset.focusNode) this.selectNode(el.dataset.focusNode);
      });
    });
  }

  // Sección 3 Derecha: Buscador rápido de elementos puestos en el circuito
  renderCircuitFinder() {
    const listEl = document.getElementById('circuitElementsList');
    const countBadge = document.getElementById('circuitCompCount');
    if (!listEl) return;

    if (countBadge) countBadge.textContent = String(this.components.length);

    const filtered = this.components.filter((c) => {
      if (!this.circuitFilterQuery) return true;
      const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
      const hay = `${c.name} ${def?.name || ''} ${c.type}`.toLowerCase();
      return hay.includes(this.circuitFilterQuery);
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="color:var(--text-muted);font-size:11px;text-align:center;padding:6px;">Sin coincidencias en el circuito</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((c) => {
        const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
        const isSel =
          this.selectedComponent === c || Boolean(this.selectedComponents && this.selectedComponents.has(c));
        const isPinned = this.pinnedMonitors.includes(c.id);
        const canGraph = c.type !== 'gnd' && c.type !== 'osc_probe';
        return `
          <div class="circuit-el-row ${isSel ? 'selected' : ''}" data-select-cid="${c.id}" title="Clic para seleccionar • Ctrl+Clic para selección múltiple">
            <div>
              <strong style="color:#f8fafc;">${c.name}</strong>
              <span style="color:var(--text-muted);font-size:10.5px;margin-left:4px;">${def?.name || c.type}</span>
            </div>
            <div style="display:flex;align-items:center;gap:5px;">
              ${
                canGraph
                  ? `<button class="unit-btn" data-pin-cid="${c.id}" style="${isPinned ? 'border-color:#00ff9d;color:#00ff9d;' : ''}" title="Mostrar/Ocultar gráfico de ${c.name}">
                      ${isPinned ? 'Activo' : '+ Gráfico'}
                     </button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-select-cid]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-pin-cid]')) return;
        const comp = this.components.find((x) => x.id === row.dataset.selectCid);
        if (comp) {
          this.selectComponent(comp, e.ctrlKey || e.metaKey || e.shiftKey);
        }
      });
    });

    listEl.querySelectorAll('[data-pin-cid]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cid = btn.dataset.pinCid;
        if (this.pinnedMonitors.includes(cid)) {
          this.removePinnedMonitor(cid);
        } else {
          this.addPinnedMonitor(cid, false);
        }
      });
    });
  }

  // Preferencias del catálogo (Favoritos, Recientes, Secciones Colapsadas y Vista) en localStorage
  _loadCatalogPrefs() {
    let favs = ['resistor', 'capacitor', 'dc_voltage'];
    let recents = ['resistor', 'capacitor', 'led', 'dc_voltage', 'gnd', 'npn'];
    let collapsed = [];
    let dense = false;
    try {
      if (typeof localStorage !== 'undefined') {
        const rawFav = localStorage.getItem('ncircuitos_fav_comps');
        if (rawFav) favs = JSON.parse(rawFav);
        const rawRec = localStorage.getItem('ncircuitos_recent_comps');
        if (rawRec) recents = JSON.parse(rawRec);
        const rawCol = localStorage.getItem('ncircuitos_collapsed_cats');
        if (rawCol) collapsed = JSON.parse(rawCol);
        dense = localStorage.getItem('ncircuitos_dense_view') === '1';
      }
    } catch (_) {
      /* fallback seguro */
    }
    this.favoriteComps = new Set(Array.isArray(favs) ? favs : []);
    this.recentComps = Array.isArray(recents) ? recents : [];
    this.collapsedPaletteSections = new Set(Array.isArray(collapsed) ? collapsed : []);
    this.catalogDenseView = Boolean(dense);
  }

  _saveCatalogPrefs() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('ncircuitos_fav_comps', JSON.stringify(Array.from(this.favoriteComps)));
        localStorage.setItem('ncircuitos_recent_comps', JSON.stringify(this.recentComps.slice(0, 8)));
        localStorage.setItem('ncircuitos_collapsed_cats', JSON.stringify(Array.from(this.collapsedPaletteSections)));
        localStorage.setItem('ncircuitos_dense_view', this.catalogDenseView ? '1' : '0');
      }
    } catch (_) {
      /* ignorar si localStorage está restringido */
    }
  }

  toggleFavoriteComponent(type) {
    if (!type || !window.ProtoSim.COMPONENT_LIBRARY[type]) return;
    if (this.favoriteComps.has(type)) {
      this.favoriteComps.delete(type);
    } else {
      this.favoriteComps.add(type);
    }
    this._saveCatalogPrefs();
    this.renderPalette();
    const popupModal = document.getElementById('catalogPopupModal');
    if (popupModal && popupModal.classList.contains('visible')) {
      const input = document.getElementById('catalogPopupInput');
      this.renderCatalogPopupGrid(input?.value || '');
    }
  }

  recordRecentComponent(type) {
    if (!type || !window.ProtoSim.COMPONENT_LIBRARY[type]) return;
    this.recentComps = [type, ...(this.recentComps || []).filter((t) => t !== type)].slice(0, 8);
    this._saveCatalogPrefs();
    this.renderQuickAccessBar();
  }

  // Diccionario de sinónimos, prefijos y términos técnicos para búsqueda inteligente
  getComponentSynonyms(type) {
    const SYNONYMS = {
      gnd: 'tierra masa referencia 0v ground gnd comun',
      dc_voltage: 'pila bateria fuente continua vcc dc alimentacion tension v',
      ac_voltage: 'alterna senoidal generador funciones ac señal onda frecuencia',
      pulse_source: 'pwm pulso cuadrada escalon step clock reloj duty',
      current_source: 'corriente fuente amperios dc i',
      net_label: 'etiqueta red nodo puente conexion virtual vcc gnd net label',
      resistor: 'resistencia resistor ohm ohmios carga r',
      potentiometer: 'potenciometro trimmer variable cursor divisor vr preset',
      capacitor: 'condensador capacitor filtro faradio capacidad c',
      inductor: 'bobina inductancia solenoide choke coil henrio l',
      transformer: 'transformador trafo bobinado acoplado espiras aislamiento t',
      lamp: 'lampara bombilla foco luz filamento incandescente lp',
      ldr: 'fotorresistencia ldr sensor luz lux fotoresistor',
      thermistor: 'termistor ntc sensor temperatura calor termico grados',
      buzzer: 'zumbador buzzer sonido alarma parlante timbre acustico bz',
      diode: 'diodo rectificador silicio schottky 1n4007 1n4148 1n5819 d',
      zener: 'diodo zener regulador avalancha vz zd',
      led: 'led diodo luz emisor indicador brillo',
      npn: 'transistor bjt npn bipolar 2n2222 bc547 tip31 amplificador conmutador q',
      pnp: 'transistor bjt pnp bipolar 2n3906 bc557 tip32 q',
      nmos: 'transistor mosfet nmos canal n fet 2n7000 irfz44n m',
      pmos: 'transistor mosfet pmos canal p fet bs250 irf9540n m',
      opamp: 'operacional opamp amplificador lm741 tl071 comparador diferencial u',
      diode_bridge: 'puente diodos graetz rectificador onda completa br',
      voltage_regulator: 'regulador lineal tension 7805 lm7805 lm317 5v ldo reg',
      optocoupler: 'optoacoplador pc817 aislador opto acoplador',
      switch_spst: 'llave interruptor switch tecla corte abierto cerrado spst sw',
      push_button: 'pulsador boton timbre normalmente abierto na no push',
      switch_spdt: 'conmutador llave dos vias cambio selector spdt',
      relay_spdt: 'rele relay bobina electromagnetico contacto spdt rly',
      logic_in: 'entrada logica bit 0 1 digital switch nivel in',
      logic_probe: 'sonda logica salida indicador digital bit out',
      logic_clock: 'reloj digital clock oscilador cuadrado clk',
      gate_and: 'compuerta puerta and y logica multiplicador',
      gate_or: 'compuerta puerta or o logica sumador',
      gate_not: 'compuerta puerta not inversor negador',
      gate_nand: 'compuerta puerta nand no-y logica',
      gate_xor: 'compuerta puerta xor or exclusiva',
      ne555: 'timer temporizador 555 ne555 oscilador astable monoestable pwm ic',
      seven_seg: 'display 7 segmentos siete digito hex bcd numero led dsp',
      counter_4bit: 'contador binario 4 bits 4bit divisor frecuencia clk rst q0 q1 q2 q3 cnt',
      voltmeter: 'voltimetro tester multimetro medidor tension voltaje vm',
      ammeter: 'amperimetro tester multimetro medidor corriente intensidad am',
      osc_probe: 'sonda punta prueba osciloscopio canal grafico ch'
    };
    return SYNONYMS[type] || '';
  }

  matchesComponentQuery(def, rawQuery) {
    if (!rawQuery) return true;
    const q = rawQuery.trim().toLowerCase();
    if (!q) return true;
    const shortcuts = window.ProtoSim.COMPONENT_SHORTCUTS || {};
    const catObj = (window.ProtoSim.CATEGORIES || []).find((c) => c.id === def.category);
    const sc = shortcuts[def.type] || '';
    const prefix = (def.prefix || '').toLowerCase();

    // Si busca exactamente una letra de prefijo (ej: "r", "c", "l", "q", "m", "t", "d", "u", "v")
    if (q.length === 1 && prefix === q) return true;

    const hay = `${def.name} ${def.shortTag || ''} ${def.type} ${prefix} ${catObj?.name || ''} ${catObj?.fullTitle || ''} tecla ${sc} ${this.getComponentSynonyms(def.type)}`.toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    return tokens.every((tok) => hay.includes(tok));
  }

  getComponentPinSummary(def) {
    if (!def || !Array.isArray(def.pins) || def.pins.length === 0) return '';
    return def.pins.map((p) => p.name || p.id).join(' · ');
  }

  updatePaletteInfoFooter(type) {
    const descEl = document.getElementById('paletteInfoDesc');
    const pinsEl = document.getElementById('paletteInfoPins');
    if (!descEl || !pinsEl) return;
    const def = type ? window.ProtoSim.COMPONENT_LIBRARY[type] : null;
    if (!def) {
      descEl.textContent = 'Clic o arrastrá al lienzo para insertar';
      pinsEl.textContent = '';
      return;
    }
    descEl.textContent = `${def.name} — ${def.shortTag || def.prefix || ''}`;
    const pins = this.getComponentPinSummary(def);
    pinsEl.textContent = pins ? `Pines: ${pins}` : '';
  }

  renderQuickAccessBar() {
    const container = document.getElementById('quickAccessSection');
    if (!container) return;
    const lib = window.ProtoSim.COMPONENT_LIBRARY;
    const combined = [];
    const seen = new Set();

    // Prioridad 1: Favoritos fijados con estrella
    for (const t of this.favoriteComps || []) {
      if (lib[t] && !seen.has(t) && combined.length < 6) {
        seen.add(t);
        combined.push({ def: lib[t], isFav: true });
      }
    }
    // Prioridad 2: Recientes colocados en el lienzo
    for (const t of this.recentComps || []) {
      if (lib[t] && !seen.has(t) && combined.length < 6) {
        seen.add(t);
        combined.push({ def: lib[t], isFav: false });
      }
    }

    if (combined.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = `
      <div class="quick-access-header">
        <span>Recientes / Favoritos</span>
        <span>${this.favoriteComps.size > 0 ? `★ ${this.favoriteComps.size}` : 'Acceso rápido'}</span>
      </div>
      <div class="quick-access-strip">
        ${combined
          .map(
            ({ def, isFav }) => `
          <div class="quick-chip ${this.activeTool === def.type ? 'selected-tool' : ''}" draggable="true" data-quick-type="${def.type}" title="${def.name} (${this.getComponentPinSummary(def)}) — Clic o arrastrar">
            ${isFav ? '<span class="quick-chip-star">★</span>' : `<span class="quick-chip-prefix">${def.prefix}</span>`}
            <span class="quick-chip-label">${def.name.replace(/\(.*\)/, '').trim()}</span>
          </div>
        `
          )
          .join('')}
      </div>
    `;

    container.querySelectorAll('[data-quick-type]').forEach((chip) => {
      const type = chip.dataset.quickType;
      chip.addEventListener('mouseenter', () => this.updatePaletteInfoFooter(type));
      chip.addEventListener('mouseleave', () => this.updatePaletteInfoFooter(this.activeTool));
      chip.addEventListener('click', () => {
        this.setActiveTool(this.activeTool === type ? null : type);
      });
      chip.addEventListener('dragstart', (e) => {
        this.startCatalogDrag(type, e);
      });
    });
  }

  startCatalogDrag(type, e = null) {
    if (!type || !window.ProtoSim.COMPONENT_LIBRARY[type]) return;
    this.isDraggingFromCatalog = true;
    this.catalogDragType = type;
    this.setActiveTool(type);
    if (e && e.dataTransfer) {
      try {
        e.dataTransfer.setData('text/plain', type);
        e.dataTransfer.effectAllowed = 'copy';
      } catch (_) {
        /* fallback */
      }
    }
  }

  // Catálogo izquierdo dividido por secciones colapsables + buscador inteligente
  renderPalette() {
    const listEl = document.getElementById('componentList');
    if (!listEl) return;
    listEl.classList.toggle('dense-list', Boolean(this.catalogDenseView));
    this.renderQuickAccessBar();

    const shortcuts = window.ProtoSim.COMPONENT_SHORTCUTS || {};
    const categoriesToShow = window.ProtoSim.CATEGORIES.filter(
      (cat) => cat.id !== 'all' && (this.activeCategory === 'all' || cat.id === this.activeCategory)
    );

    let totalMatches = 0;
    let html = '';

    for (const cat of categoriesToShow) {
      const items = Object.values(window.ProtoSim.COMPONENT_LIBRARY).filter((def) => {
        if (def.category !== cat.id) return false;
        if (this.searchQuery) {
          return this.matchesComponentQuery(def, this.searchQuery);
        }
        return true;
      });

      if (items.length === 0) continue;
      totalMatches += items.length;

      // Si el usuario está buscando texto, expandir automáticamente la sección
      const isCollapsed = !this.searchQuery && this.collapsedPaletteSections.has(cat.id);

      html += `
        <div class="comp-section ${isCollapsed ? 'collapsed' : ''}" data-sec-id="${cat.id}">
          <div class="comp-section-header" data-toggle-sec="${cat.id}">
            <span>${isCollapsed ? '▸' : '▾'} ${cat.fullTitle || cat.name}</span>
            <span class="comp-section-count">${items.length}</span>
          </div>
          <div class="comp-section-grid ${this.leftPanelWidth >= 325 ? 'three-cols' : ''}">
            ${items
              .map((def) => {
                const kbd = shortcuts[def.type];
                const isFav = this.favoriteComps && this.favoriteComps.has(def.type);
                const pinsTxt = this.getComponentPinSummary(def);
                return `
                  <div class="comp-card ${this.activeTool === def.type ? 'selected-tool' : ''}" draggable="true" data-type="${def.type}" title="${def.name} • Pines: ${pinsTxt}${kbd ? ` • Atajo: ${kbd}` : ''}">
                    <button type="button" class="comp-fav-btn ${isFav ? 'active' : ''}" data-fav-type="${def.type}" title="${isFav ? 'Quitar de Favoritos' : 'Fijar en Favoritos'}">${isFav ? '★' : '☆'}</button>
                    ${kbd ? `<span class="comp-shortcut-badge">${kbd}</span>` : ''}
                    <div class="comp-preview">${this.getMiniSVG(def.type)}</div>
                    <div class="comp-name">${def.name}</div>
                    <div class="comp-tag">${def.shortTag}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (totalMatches === 0) {
      html = `
        <div style="text-align:center;padding:24px 10px;color:var(--text-muted);font-size:12px;">
          No se encontraron componentes para <b>"${this.escapeHtml(this.searchQuery)}"</b>.<br/>
          <span style="font-size:11px;">Probá por sinónimo (ej: <em>bobina, pila, transistor, pwm</em>) o prefijo (<em>R, C, L, Q, M</em>).</span>
        </div>
      `;
    }

    listEl.innerHTML = html;

    // Eventos de plegar/expandir sección (persistidos en localStorage)
    listEl.querySelectorAll('[data-toggle-sec]').forEach((hdr) => {
      hdr.addEventListener('click', () => {
        const secId = hdr.dataset.toggleSec;
        if (this.collapsedPaletteSections.has(secId)) {
          this.collapsedPaletteSections.delete(secId);
        } else {
          this.collapsedPaletteSections.add(secId);
        }
        this._saveCatalogPrefs();
        this.renderPalette();
      });
    });

    // Botón de estrella de Favoritos
    listEl.querySelectorAll('[data-fav-type]').forEach((starBtn) => {
      starBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.toggleFavoriteComponent(starBtn.dataset.favType);
      });
    });

    // Eventos de selección, tooltip informativo en el pie y Drag & Drop hacia el lienzo
    listEl.querySelectorAll('.comp-card').forEach((card) => {
      const type = card.dataset.type;
      card.addEventListener('mouseenter', () => {
        this.updatePaletteInfoFooter(type);
      });
      card.addEventListener('mouseleave', () => {
        this.updatePaletteInfoFooter(this.activeTool);
      });
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-fav-type]')) return;
        if (this.activeTool === type) {
          this.setActiveTool(null);
        } else {
          this.setActiveTool(type);
        }
      });
      card.addEventListener('dragstart', (e) => {
        this.startCatalogDrag(type, e);
      });
    });
  }

  getMiniSVG(type) {
    const stroke = '#38bdf8';
    switch (type) {
      case 'gnd':
        return `<svg width="46" height="30" viewBox="-25 -15 50 30"><path d="M0,-12 V0 M-12,0 H12 M-8,5 H8 M-3,10 H3" stroke="#94a3b8" stroke-width="2.2" fill="none"/></svg>`;
      case 'dc_voltage':
        return `<svg width="50" height="30" viewBox="-25 -15 50 30"><path d="M-20,0 H-4 M4,0 H20" stroke="#94a3b8" stroke-width="2"/><path d="M-4,-10 V10" stroke="#10b981" stroke-width="2.5"/><path d="M4,-6 V6" stroke="#e2e8f0" stroke-width="3.5"/></svg>`;
      case 'ac_voltage':
        return `<svg width="50" height="30" viewBox="-25 -15 50 30"><circle cx="0" cy="0" r="10" stroke="${stroke}" stroke-width="2" fill="none"/><path d="M-6,0 Q-3,-6 0,0 T6,0" stroke="#22d3ee" stroke-width="1.8" fill="none"/></svg>`;
      case 'pulse_source':
        return `<svg width="50" height="30" viewBox="-25 -15 50 30"><circle cx="0" cy="0" r="10" stroke="#10b981" stroke-width="2" fill="none"/><path d="M-6,3 H-3 V-4 H2 V3 H6" stroke="#34d399" stroke-width="1.8" fill="none"/></svg>`;
      case 'resistor':
      case 'potentiometer':
        return `<svg width="54" height="30" viewBox="-27 -15 54 30"><path d="M-24,0 H-15 L-11,-7 L-5,7 L0,-7 L5,7 L11,-7 L15,0 H24" stroke="#10b981" stroke-width="2.2" fill="none"/></svg>`;
      case 'capacitor':
        return `<svg width="50" height="30" viewBox="-25 -15 50 30"><path d="M-20,0 H-4 M4,0 H20 M-4,-10 V10 M4,-10 V10" stroke="#38bdf8" stroke-width="2.4" fill="none"/></svg>`;
      case 'inductor':
        return `<svg width="54" height="30" viewBox="-27 -15 54 30"><path d="M-22,2 H-16 A4,4 0 0,1 -8,2 A4,4 0 0,1 0,2 A4,4 0 0,1 8,2 A4,4 0 0,1 16,2 H22" stroke="#a855f7" stroke-width="2.2" fill="none"/></svg>`;
      case 'transformer':
        return `<svg width="54" height="32" viewBox="-27 -16 54 32"><path d="M-20,-10 H-8 A3.5,3.5 0 0,1 -8,-3 A3.5,3.5 0 0,1 -8,4 A3.5,3.5 0 0,1 -8,11 H-20" stroke="#38bdf8" stroke-width="1.9" fill="none"/><path d="M-1.5,-11 V11 M1.5,-11 V11" stroke="#94a3b8" stroke-width="1.5"/><path d="M20,-10 H8 A3.5,3.5 0 0,0 8,-3 A3.5,3.5 0 0,0 8,4 A3.5,3.5 0 0,0 8,11 H20" stroke="#a855f7" stroke-width="1.9" fill="none"/></svg>`;
      case 'led':
      case 'diode':
      case 'zener':
        return `<svg width="50" height="30" viewBox="-25 -15 50 30"><polygon points="-8,-8 -8,8 8,0" fill="${type === 'led' ? '#ef4444' : '#38bdf8'}"/><path d="M-20,0 H20 M8,-8 V8" stroke="#f8fafc" stroke-width="2.2"/></svg>`;
      case 'npn':
      case 'pnp':
      case 'nmos':
      case 'pmos':
        return `<svg width="50" height="32" viewBox="-25 -16 50 32"><circle cx="2" cy="0" r="12" stroke="#64748b" stroke-width="1.6" fill="none"/><path d="M-18,0 H-4 M-4,-8 V8 M-4,-4 L10,-12 M-4,4 L10,12" stroke="${type === 'pmos' ? '#f472b6' : '#38bdf8'}" stroke-width="2" fill="none"/></svg>`;
      case 'switch_spst':
      case 'push_button':
      case 'switch_spdt':
        return `<svg width="50" height="30" viewBox="-25 -15 50 30"><path d="M-20,4 H-10 L8,-8 M10,4 H20" stroke="#facc15" stroke-width="2.3" fill="none"/><circle cx="-10" cy="4" r="2.5" fill="#fff"/><circle cx="10" cy="4" r="2.5" fill="#fff"/></svg>`;
      case 'net_label':
        return `<svg width="54" height="30" viewBox="-27 -15 54 30"><path d="M0,12 V4 M-16,4 L-16,-9 H16 V4 L0,4 Z" stroke="#38bdf8" stroke-width="2" fill="rgba(56,189,248,0.12)"/><text x="0" y="-1" fill="#e2e8f0" font-size="8" font-weight="700" text-anchor="middle" font-family="monospace">NET</text></svg>`;
      case 'ldr':
        return `<svg width="54" height="30" viewBox="-27 -15 54 30"><circle cx="0" cy="2" r="10" stroke="#facc15" stroke-width="1.8" fill="none"/><path d="M-9,2 L-6,-2 L-2,6 L2,-2 L6,6 L9,2" stroke="#10b981" stroke-width="1.8" fill="none"/><path d="M-12,-13 L-6,-8 M-5,-14 L1,-9" stroke="#facc15" stroke-width="1.6"/></svg>`;
      case 'thermistor':
        return `<svg width="54" height="30" viewBox="-27 -15 54 30"><path d="M-24,0 H-15 L-11,-7 L-5,7 L0,-7 L5,7 L11,-7 L15,0 H24" stroke="#fb923c" stroke-width="2.2" fill="none"/><path d="M-12,12 H-6 L10,-12" stroke="#cbd5e1" stroke-width="1.6" fill="none"/></svg>`;
      case 'buzzer':
        return `<svg width="54" height="30" viewBox="-27 -15 54 30"><path d="M-24,0 H-11 M11,0 H24" stroke="#94a3b8" stroke-width="2"/><circle cx="0" cy="0" r="11" stroke="#38bdf8" stroke-width="2" fill="none"/><circle cx="0" cy="0" r="3.5" stroke="#38bdf8" stroke-width="1.6" fill="none"/></svg>`;
      case 'diode_bridge':
        return `<svg width="46" height="34" viewBox="-23 -17 46 34"><path d="M-14,0 L0,-14 L14,0 L0,14 Z" stroke="#64748b" stroke-width="2" fill="rgba(15,23,42,0.8)"/><polygon points="-4,-4 -4,4 4,0" fill="#38bdf8"/><path d="M5,-4 V4" stroke="#f8fafc" stroke-width="2"/></svg>`;
      case 'voltage_regulator':
        return `<svg width="54" height="32" viewBox="-27 -16 54 32"><rect x="-17" y="-8" width="34" height="18" rx="3" stroke="#38bdf8" stroke-width="2" fill="rgba(15,23,42,0.8)"/><rect x="-12" y="-12" width="24" height="4" fill="#334155"/><text x="0" y="5" fill="#e2e8f0" font-size="9" font-weight="700" text-anchor="middle" font-family="monospace">78xx</text></svg>`;
      case 'optocoupler':
        return `<svg width="54" height="32" viewBox="-27 -16 54 32"><rect x="-18" y="-13" width="36" height="26" rx="4" stroke="#64748b" stroke-width="2" fill="rgba(15,23,42,0.8)"/><polygon points="-11,-5 -11,5 -5,0" fill="#10b981"/><path d="M-1,-4 H4 M-1,4 H4 M9,-6 V6 M9,-3 L15,-9 M9,3 L15,9" stroke="#38bdf8" stroke-width="1.6" fill="none"/></svg>`;
      case 'relay_spdt':
        return `<svg width="54" height="32" viewBox="-27 -16 54 32"><rect x="-19" y="-13" width="38" height="26" rx="4" stroke="#64748b" stroke-width="2" fill="rgba(15,23,42,0.8)"/><rect x="-14" y="-7" width="9" height="14" stroke="#94a3b8" stroke-width="1.6" fill="none"/><path d="M2,8 L12,-7" stroke="#facc15" stroke-width="2.2"/><circle cx="12" cy="-7" r="1.8" fill="#e2e8f0"/><circle cx="12" cy="7" r="1.8" fill="#e2e8f0"/></svg>`;
      case 'ne555':
        return `<svg width="54" height="34" viewBox="-27 -17 54 34"><rect x="-18" y="-14" width="36" height="28" rx="4" stroke="#38bdf8" stroke-width="2" fill="rgba(15,23,42,0.8)"/><text x="0" y="3" fill="#e2e8f0" font-size="10" font-weight="700" text-anchor="middle" font-family="monospace">555</text></svg>`;
      case 'seven_seg':
        return `<svg width="40" height="34" viewBox="-20 -17 40 34"><rect x="-13" y="-15" width="26" height="30" rx="3" stroke="#475569" stroke-width="1.8" fill="#050811"/><path d="M-6,-10 H6 M7,-8 V-1 M7,1 V8 M-6,10 H6 M-7,1 V8 M-7,-8 V-1 M-6,0 H6" stroke="#ef4444" stroke-width="2.4" stroke-linecap="round"/></svg>`;
      case 'counter_4bit':
        return `<svg width="54" height="34" viewBox="-27 -17 54 34"><rect x="-17" y="-14" width="34" height="28" rx="4" stroke="#38bdf8" stroke-width="2" fill="rgba(15,23,42,0.8)"/><path d="M-17,-9 L-12,-6 L-17,-3" stroke="#38bdf8" stroke-width="1.5" fill="none"/><text x="1" y="4" fill="#facc15" font-size="9" font-weight="700" text-anchor="middle" font-family="monospace">4BIT</text></svg>`;
      default:
        return `<svg width="50" height="30" viewBox="-25 -15 50 30"><rect x="-14" y="-9" width="28" height="18" rx="4" stroke="${stroke}" stroke-width="2" fill="none"/><text x="0" y="4" fill="#e2e8f0" font-size="9" text-anchor="middle" font-family="monospace">${type.slice(0, 3).toUpperCase()}</text></svg>`;
    }
  }

  setActiveTool(tool) {
    this.activeTool = tool;
    this.wiringStart = null;

    document.getElementById('btnToolSelect')?.classList.toggle('btn-active', tool === null);
    document.getElementById('btnToolWire')?.classList.toggle('btn-active', tool === 'wire');
    document.getElementById('btnToolProbe')?.classList.toggle('btn-active', tool === 'probe');

    if (this.canvas) {
      if (tool === 'probe') {
        const probeCursorSvg = encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2 2 L9 9" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/><polygon points="8,11 11,8 20,17 17,20" fill="#ef4444" stroke="#0f172a" stroke-width="1.2"/><circle cx="2" cy="2" r="1.5" fill="#38bdf8"/></svg>`
        );
        this.canvas.style.cursor = `url("data:image/svg+xml,${probeCursorSvg}") 2 2, crosshair`;
      } else if (tool === 'wire') {
        this.canvas.style.cursor = 'crosshair';
      } else {
        this.canvas.style.cursor = '';
      }
    }

    document.querySelectorAll('.comp-card').forEach((card) => {
      card.classList.toggle('selected-tool', card.dataset.type === tool);
    });
    document.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.classList.toggle('selected-tool', chip.dataset.quickType === tool);
    });
    this.updatePaletteInfoFooter(tool);
  }

}; // [B1-WRAP]
