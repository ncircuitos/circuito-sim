class _MixinApp14 { // [B1-WRAP]
  initCanvasEvents() {
    const getCanvasCoords = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        sx: e.clientX - rect.left,
        sy: e.clientY - rect.top
      };
    };

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Soporte Drag & Drop directo desde el Catálogo hacia el circuitCanvas (con vista previa fantasma alineada a la grilla)
    this.canvas.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      const { sx, sy } = getCanvasCoords(e);
      const world = this.renderer.screenToWorld(sx, sy);
      this.hoverGrid = { gx: world.gx, gy: world.gy };
      this.hoverWorld = { wx: world.wx, wy: world.wy };
      if (this.catalogDragType && this.activeTool !== this.catalogDragType) {
        this.setActiveTool(this.catalogDragType);
      }
    });

    this.canvas.addEventListener('drop', (e) => {
      e.preventDefault();
      let droppedType = this.catalogDragType;
      if (!droppedType && e.dataTransfer) {
        try {
          droppedType = e.dataTransfer.getData('text/plain');
        } catch (_) {
          /* fallback */
        }
      }
      if (droppedType && window.ProtoSim.COMPONENT_LIBRARY[droppedType]) {
        const { sx, sy } = getCanvasCoords(e);
        const world = this.renderer.screenToWorld(sx, sy);
        this.hoverGrid = { gx: world.gx, gy: world.gy };
        this.hoverWorld = { wx: world.wx, wy: world.wy };
        this.saveUndoSnapshot();
        this.placeComponent(droppedType, world.gx, world.gy, this.toolRotation);
        if (!e.shiftKey) {
          this.setActiveTool(null);
        }
      }
      this.isDraggingFromCatalog = false;
      this.catalogDragType = null;
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const { sx, sy } = getCanvasCoords(e);
      const world = this.renderer.screenToWorld(sx, sy);
      this.hoverGrid = { gx: world.gx, gy: world.gy };
      this.hoverWorld = { wx: world.wx, wy: world.wy };
      this.altKeyPressed = Boolean(e.altKey);

      if (this.isPanning) {
        this.renderer.camX = this.panStartCam.x - (sx - this.panStartMouse.x) / this.renderer.zoom;
        this.renderer.camY = this.panStartCam.y - (sy - this.panStartMouse.y) / this.renderer.zoom;
        return;
      }

      if (this.isBoxSelecting && this.selectionBox) {
        this.selectionBox.wx2 = world.wx;
        this.selectionBox.wy2 = world.wy;
        if (Math.hypot(sx - this.boxStartScreen.sx, sy - this.boxStartScreen.sy) > 3) {
          this.updateBoxSelection(this.selectionBox);
        }
        return;
      }

      if (this.isDraggingComp && this.draggedComp) {
        const lastG = this.dragLastGrid || { gx: this.draggedComp.gx, gy: this.draggedComp.gy };
        const dgx = world.gx - lastG.gx;
        const dgy = world.gy - lastG.gy;
        if (dgx !== 0 || dgy !== 0) {
          if (!this.hasMovedDuringDrag) {
            this.saveUndoSnapshot();
          }
          const compsToMove = this.selectedComponents.has(this.draggedComp)
            ? Array.from(this.selectedComponents)
            : [this.draggedComp];
          for (const c of compsToMove) {
            c.gx += dgx;
            c.gy += dgy;
          }
          if (this.selectedComponents.has(this.draggedComp)) {
            for (const w of this.selectedWires) {
              w.gx1 += dgx;
              w.gy1 += dgy;
              w.gx2 += dgx;
              w.gy2 += dgy;
              if (w.startAnchor) w.startAnchor = `${w.gx1},${w.gy1}`;
              if (w.endAnchor) w.endAnchor = `${w.gx2},${w.gy2}`;
            }
          }
          this.dragLastGrid = { gx: world.gx, gy: world.gy };
          this.hasMovedDuringDrag = true;
        }
        return;
      }

      this.hoveredPin = this.findPinNearWorld(world.wx, world.wy, 13);
      this.hoveredNodeKey = this.findWireNodeNearWorld(world.wx, world.wy, 12);
      if (this.activeTool === 'probe') {
        this.hoveredComponent = this.findComponentAtWorld(world.wx, world.wy);
        this.hoveredWire = this.findWireAtWorld(world.wx, world.wy);
      } else {
        this.hoveredComponent = null;
        this.hoveredWire = null;
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      const { sx, sy } = getCanvasCoords(e);
      const world = this.renderer.screenToWorld(sx, sy);
      this.altKeyPressed = Boolean(e.altKey);

      // Modo Sonda ('probe' - Estilo LTSpice): clic izquierdo mide nodo/pin, componente o cable (Alt+Clic prioriza corriente)
      if (e.button === 0 && this.activeTool === 'probe') {
        const pinHitProbe = this.findPinNearWorld(world.wx, world.wy, 12);
        const nodeKeyHitProbe = this.findWireNodeNearWorld(world.wx, world.wy, 12);
        const compHitProbe = this.findComponentAtWorld(world.wx, world.wy);
        const wireHitProbe = this.findWireAtWorld(world.wx, world.wy);

        if (!e.altKey && (pinHitProbe || nodeKeyHitProbe)) {
          const nodoKey = nodeKeyHitProbe || `${pinHitProbe.gx},${pinHitProbe.gy}`;
          this.addPinnedMonitor('node_' + nodoKey, false, { preferCurrent: false });
          return;
        }
        if (compHitProbe && compHitProbe.type !== 'gnd') {
          this.addPinnedMonitor(compHitProbe.id, false, { preferCurrent: Boolean(e.altKey) });
          return;
        }
        if (pinHitProbe || nodeKeyHitProbe) {
          const nodoKey = nodeKeyHitProbe || `${pinHitProbe.gx},${pinHitProbe.gy}`;
          this.addPinnedMonitor('node_' + nodoKey, false, { preferCurrent: false });
          return;
        }
        if (wireHitProbe) {
          if (e.altKey) {
            const wIdx = this.wires.indexOf(wireHitProbe);
            if (wIdx >= 0) {
              this.addPinnedMonitor(`wire_${wIdx}`, false, { preferCurrent: true });
            }
          } else {
            const nodoKey = `${wireHitProbe.gx1},${wireHitProbe.gy1}`;
            this.addPinnedMonitor('node_' + nodoKey, false, { preferCurrent: false });
          }
          return;
        }
        return;
      }

      if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
        if ((e.button === 1 || e.button === 2) && (this.wiringStart || this.activeTool)) {
          this.wiringStart = null;
          this.setActiveTool(null);
          return;
        }
        this.isPanning = true;
        this.panStartMouse = { x: sx, y: sy };
        this.panStartCam = { x: this.renderer.camX, y: this.renderer.camY };
        return;
      }

      const isMultiMod = Boolean(e.ctrlKey || e.metaKey || e.shiftKey);

      // 1. Si estamos colocando un componente nuevo desde la paleta
      if (this.activeTool && this.activeTool !== 'wire' && this.activeTool !== 'probe') {
        this.saveUndoSnapshot();
        this.placeComponent(this.activeTool, world.gx, world.gy, this.toolRotation);
        if (!e.shiftKey) {
          this.setActiveTool(null);
        }
        return;
      }

      const pinHit = this.findPinNearWorld(world.wx, world.wy, 11);
      const nodeKeyHit = this.findWireNodeNearWorld(world.wx, world.wy, 11);

      // 2. Si hay un cable en curso, completarlo al hacer clic (o insertar nodo si se hace clic en el mismo punto sobre un cable)
      if (this.wiringStart) {
        let target = pinHit || { gx: world.gx, gy: world.gy };
        if (!pinHit && nodeKeyHit) {
          const [ngx, ngy] = nodeKeyHit.split(',').map(Number);
          target = { gx: ngx, gy: ngy };
        }
        this.saveUndoSnapshot();
        this.addOrthogonalWire(this.wiringStart.gx, this.wiringStart.gy, target.gx, target.gy);
        this.wiringStart = null;
        return;
      }

      // 3a. Si está en modo Cablear (W), iniciar trazado desde el pin, nodo o grilla
      if (this.activeTool === 'wire') {
        if (pinHit) {
          this.selectNode(`${pinHit.gx},${pinHit.gy}`);
          this.wiringStart = { gx: pinHit.gx, gy: pinHit.gy, fromNodeClick: false };
        } else if (nodeKeyHit) {
          this.selectNode(nodeKeyHit);
          const [ngx, ngy] = nodeKeyHit.split(',').map(Number);
          this.wiringStart = { gx: ngx, gy: ngy, fromNodeClick: false };
        } else {
          this.wiringStart = { gx: world.gx, gy: world.gy, fromNodeClick: false };
        }
        return;
      }

      // 3b. En Modo Selección: prioridad frontal para la selección de nodos colocados en cables o pines
      // (para que la selección del nodo nunca quede atrás del cable ni del componente y pueda borrarse directo)
      if (!isMultiMod && (nodeKeyHit || pinHit)) {
        const keyToSelect = nodeKeyHit || `${pinHit.gx},${pinHit.gy}`;
        this.selectNode(keyToSelect);
        return;
      }

      // 4. ¿Hizo clic sobre el cuerpo de un componente existente?
      const compHit = this.findComponentAtWorld(world.wx, world.wy);
      if (compHit) {
        if (isMultiMod) {
          this.selectComponent(compHit, true);
          return;
        }
        if (!this.selectedComponents.has(compHit)) {
          this.selectComponent(compHit, false);
        }
        this.isDraggingComp = true;
        this.draggedComp = compHit;
        this.dragStartGrid = { gx: compHit.gx, gy: compHit.gy };
        this.dragLastGrid = { gx: world.gx, gy: world.gy };
        this.hasMovedDuringDrag = false;
        return;
      }

      // 5. ¿Hizo clic sobre un cable existente?
      const wireHit = this.findWireAtWorld(world.wx, world.wy);
      if (wireHit) {
        this.selectWire(wireHit, isMultiMod);
        return;
      }

      // 6. Clic en la grilla vacía del fondo en modo Seleccionar -> Desmarcar todo y permitir arrastrar recuadro de selección múltiple
      if (!isMultiMod) {
        this.clearSelection();
      }
      this.isBoxSelecting = true;
      this.boxStartScreen = { sx, sy };
      this.boxSelectBaseComps = new Set(this.selectedComponents);
      this.boxSelectBaseWires = new Set(this.selectedWires);
      this.selectionBox = {
        wx1: world.wx,
        wy1: world.wy,
        wx2: world.wx,
        wy2: world.wy
      };
    });

    window.addEventListener('mouseup', (e) => {
      if (this.wiringStart && e.target === this.canvas) {
        const { sx, sy } = getCanvasCoords(e);
        const world = this.renderer.screenToWorld(sx, sy);
        const pinHit = this.findPinNearWorld(world.wx, world.wy, 13);
        const nodeKeyHit = this.findWireNodeNearWorld(world.wx, world.wy, 11);
        let target = pinHit || { gx: world.gx, gy: world.gy };
        if (!pinHit && nodeKeyHit) {
          const [ngx, ngy] = nodeKeyHit.split(',').map(Number);
          target = { gx: ngx, gy: ngy };
        }
        if (target.gx !== this.wiringStart.gx || target.gy !== this.wiringStart.gy) {
          this.saveUndoSnapshot();
          this.addOrthogonalWire(this.wiringStart.gx, this.wiringStart.gy, target.gx, target.gy);
          this.wiringStart = null;
        } else if (this.wiringStart.fromNodeClick) {
          this.wiringStart = null;
        }
      }
      if (this.isBoxSelecting) {
        this.isBoxSelecting = false;
        this.selectionBox = null;
        this.renderCircuitFinder();
        this.updateInspector();
      }
      if (this.isDraggingComp && this.draggedComp) {
        if (!this.hasMovedDuringDrag) {
          this.handleInteractiveClick(this.draggedComp);
        } else {
          this.trimWiresThroughComponents();
        }
      }
      this.isDraggingComp = false;
      this.draggedComp = null;
      this.isPanning = false;
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const newZoom = Math.min(3.2, Math.max(0.4, this.renderer.zoom * factor));
        this.renderer.zoom = newZoom;
      },
      { passive: false }
    );
  }

  initKeyboardShortcuts() {
    const shortcutMap = {};
    for (const [compType, keyStr] of Object.entries(window.ProtoSim.COMPONENT_SHORTCUTS || {})) {
      shortcutMap[keyStr.toLowerCase()] = compType;
    }

    // Evitar que botones y selectores queden enfocados tras hacer clic, para que Espacio nunca los active
    window.addEventListener(
      'click',
      (e) => {
        const btn = e.target?.closest?.('button');
        if (btn && typeof btn.blur === 'function') {
          btn.blur();
        }
      },
      true
    );

    window.addEventListener(
      'change',
      (e) => {
        if (e.target?.tagName === 'SELECT' && typeof e.target.blur === 'function') {
          e.target.blur();
        }
      },
      true
    );

    const isTypingInTextInput = (el) => {
      if (!el) return false;
      if (el.tagName === 'TEXTAREA' || el.isContentEditable) return true;
      if (el.tagName === 'INPUT') {
        const t = (el.type || 'text').toLowerCase();
        return t === 'text' || t === 'search' || t === 'number' || t === 'password' || t === 'email';
      }
      return false;
    };

    // Bloquear keyup de Espacio en fase de captura para que ningún botón o control nativo se dispare al soltar la barra espaciadora
    window.addEventListener(
      'keyup',
      (e) => {
        this.altKeyPressed = Boolean(e.altKey);
        if (e.code === 'Space' || e.key === ' ') {
          if (!isTypingInTextInput(e.target)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }
      },
      true
    );

    window.addEventListener(
      'keydown',
      (e) => {
        this.altKeyPressed = Boolean(e.altKey);
        // ESPACIO EXCLUSIVO PARA START/STOP (salvo cuando se escribe texto en un buscador o input numérico)
        if (e.code === 'Space' || e.key === ' ') {
          if (!isTypingInTextInput(e.target)) {
            e.preventDefault();
            e.stopPropagation();
            if (
              document.activeElement &&
              document.activeElement !== document.body &&
              typeof document.activeElement.blur === 'function'
            ) {
              document.activeElement.blur();
            }
            if (!e.repeat) {
              this.toggleSimulation();
            }
            return;
          }
        }

        // Si el Pop-up Selector de Componentes está abierto, manejar flechas y Enter
        const popupModal = document.getElementById('catalogPopupModal');
        if (popupModal && popupModal.classList.contains('visible')) {
          if (e.key === 'Escape') {
            e.preventDefault();
            popupModal.classList.remove('visible');
            return;
          }
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (this._popupItems && this._popupItems.length > 0) {
              this._popupIdx = ((this._popupIdx || 0) + 1) % this._popupItems.length;
              this.highlightPopupCard();
            }
            return;
          }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (this._popupItems && this._popupItems.length > 0) {
              this._popupIdx = ((this._popupIdx || 0) - 1 + this._popupItems.length) % this._popupItems.length;
              this.highlightPopupCard();
            }
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            if (this._popupItems && this._popupItems[this._popupIdx || 0]) {
              const chosen = this._popupItems[this._popupIdx || 0];
              popupModal.classList.remove('visible');
              this.setActiveTool(chosen.type);
            }
            return;
          }
          if (e.target?.id === 'catalogPopupInput') return;
        }

        // Si el usuario está escribiendo en un input o select, permitir Escape para salir del input
        if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'SELECT') {
          if (e.key === 'Escape') {
            e.target.blur();
          }
          return;
        }

      const keyLower = e.key.toLowerCase();

      // B -> Minimizar / Expandir panel izquierdo de catálogo
      if (keyLower === 'b' && !e.ctrlKey) {
        e.preventDefault();
        this.toggleLeftPalette();
        return;
      }

      // Ctrl+F o '/' -> Abrir catálogo izquierdo si está minimizado y enfocar buscador interno
      if ((e.ctrlKey && keyLower === 'f') || e.key === '/') {
        e.preventDefault();
        const leftSidebar = document.getElementById('leftPaletteSidebar');
        if (leftSidebar?.classList.contains('minimized')) {
          this.toggleLeftPalette(false);
        }
        const searchBox = document.getElementById('compSearch');
        searchBox?.focus();
        searchBox?.select();
        return;
      }

      // Ctrl+A -> Seleccionar todos los componentes y cables
      if (e.ctrlKey && keyLower === 'a') {
        e.preventDefault();
        this.selectAll();
        return;
      }

      // Ctrl+Y o Ctrl+Shift+Z -> Rehacer
      if ((e.ctrlKey && keyLower === 'y') || (e.ctrlKey && e.shiftKey && keyLower === 'z')) {
        e.preventDefault();
        this.redo();
        return;
      }

      // Ctrl+Z -> Deshacer
      if (e.ctrlKey && !e.shiftKey && keyLower === 'z') {
        e.preventDefault();
        this.undo();
        return;
      }

      // Ctrl+D -> Duplicar componente seleccionado
      if (e.ctrlKey && keyLower === 'd') {
        e.preventDefault();
        this.duplicateSelected();
        return;
      }

      // Shift+R -> Reiniciar simulación desde t = 0
      if (e.shiftKey && keyLower === 'r') {
        e.preventDefault();
        this.resetSimulation();
        return;
      }

      // R -> Rotar 90°
      if (keyLower === 'r' && !e.ctrlKey) {
        e.preventDefault();
        this.rotateSelectedOrTool();
        return;
      }

      // G -> Anclar / Quitar gráfico del componente o nodo seleccionado en el panel derecho
      if (keyLower === 'g' && !e.ctrlKey) {
        e.preventDefault();
        if (this.selectedComponent && this.selectedComponent.type !== 'gnd') {
          const cid = this.selectedComponent.id;
          if (this.pinnedMonitors.includes(cid)) {
            this.removePinnedMonitor(cid);
          } else {
            this.addPinnedMonitor(cid, false);
          }
        } else if (this.selectedNodeKey) {
          const nid = `node_${this.selectedNodeKey}`;
          if (this.pinnedMonitors.includes(nid)) {
            this.removePinnedMonitor(nid);
          } else {
            this.addPinnedMonitor(nid, false);
          }
        }
        return;
      }

      // V -> Mostrar / ocultar voltajes en los nodos
      if (keyLower === 'v' && !e.ctrlKey) {
        e.preventDefault();
        this.toggleNodeVoltages();
        return;
      }

      // P -> Herramienta Medir / Sonda interactiva (Shift+P -> Tabla de Punto de Operación DC .op)
      if (keyLower === 'p' && !e.ctrlKey) {
        e.preventDefault();
        if (e.shiftKey) {
          this.toggleOperatingPoint();
        } else {
          this.setActiveTool(this.activeTool === 'probe' ? null : 'probe');
        }
        return;
      }

      // C -> Centrar cámara
      if (keyLower === 'c' && !e.ctrlKey) {
        e.preventDefault();
        this.centerCamera();
        return;
      }

      // O -> Plegar / expandir el Osciloscopio inferior
      if (keyLower === 'o' && !e.ctrlKey) {
        e.preventDefault();
        this.toggleOscilloscopeDrawer();
        return;
      }

      // Tab -> Cambiar ancho rápido del panel derecho
      if (e.key === 'Tab') {
        e.preventDefault();
        this.cycleRightSidebarWidth();
        return;
      }

      // ? o H -> Abrir modal de Atajos de Teclado
      if (e.key === '?' || keyLower === 'h') {
        e.preventDefault();
        document.getElementById('shortcutsModal')?.classList.toggle('visible');
        return;
      }

      // Supr / Backspace -> Eliminar selección
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        this.deleteSelected();
        return;
      }

      // Escape -> Cancelar herramienta / cerrar modal
      if (e.key === 'Escape') {
        document.getElementById('shortcutsModal')?.classList.remove('visible');
        this.closeOperatingPoint();
        this.closeBodeModal();
        this.wiringStart = null;
        this.setActiveTool(null);
        return;
      }

      // Espacio -> Play / Pause simulación
      if (e.key === ' ') {
        e.preventDefault();
        this.toggleSimulation();
        return;
      }

      // W -> Modo Cable
      if (keyLower === 'w' && !e.ctrlKey) {
        e.preventDefault();
        this.setActiveTool(this.activeTool === 'wire' ? null : 'wire');
        return;
      }

      // Zoom con + y -
      if (e.key === '+' || e.key === '=') {
        this.renderer.zoom = Math.min(3.2, this.renderer.zoom * 1.15);
        return;
      }
      if (e.key === '-') {
        this.renderer.zoom = Math.max(0.4, this.renderer.zoom * 0.87);
        return;
      }

        // Atajos directos 0-9 y M para elegir componentes
        if (!e.ctrlKey && !e.altKey && shortcutMap[keyLower]) {
          e.preventDefault();
          const targetType = shortcutMap[keyLower];
          this.setActiveTool(this.activeTool === targetType ? null : targetType);
        }
      },
      true
    );
  }

  resetSimulation() {
    this.trimWiresThroughComponents();
    this.solver.resetState(this.components, this.wires);
    this.oscilloscope.clear();
    this.updateBurnBanner();
    this.updateInspector();
  }

  stepSimulationManual() {
    this.trimWiresThroughComponents();
    const newlyBurned = this.solver.stepFrame(this.components, this.wires, (t) => {
      this.oscilloscope.recordSample(t, this);
    });
    if (newlyBurned) {
      this.updateBurnBanner();
    }
    this.updateLiveTelemetryDOM();
    this.updateInspector();
  }

  setGraphSweepSpeed(samples) {
    const numSamples = Math.max(25, Math.min(7200, Number(samples) || 800));
    this.oscilloscope.setTimeZoom(numSamples);

    // Adjust solver sampleStride so fast/medium/normal sweeps capture every single sub-step for crisp edges
    this.solver.sampleStride = numSamples <= 1600 ? 1 : (numSamples <= 3600 ? 2 : 3);

    const topSel = document.getElementById('graphSpeedSelect');
    if (topSel && String(topSel.value) !== String(numSamples)) {
      topSel.value = String(numSamples);
    }
    const oscSel = document.getElementById('oscTimeZoom');
    if (oscSel && String(oscSel.value) !== String(numSamples)) {
      oscSel.value = String(numSamples);
    }
  }

  centerCamera() {
    this.renderer.camX = 0;
    this.renderer.camY = -10;
    this.renderer.zoom = 1.15;
  }

  toggleNodeVoltages() {
    this.renderer.showNodeVoltages = !this.renderer.showNodeVoltages;
    document.getElementById('btnToggleVoltages')?.classList.toggle('btn-active', this.renderer.showNodeVoltages);
  }

  toggleOscilloscopeDrawer() {
    const oscDrawer = document.getElementById('oscDrawer');
    oscDrawer?.classList.toggle('collapsed');
    setTimeout(() => {
      this.renderer.resize();
      this.oscilloscope.resize();
    }, 240);
  }

  toggleLeftPalette(forceMinimize = null) {
    const sidebar = document.getElementById('leftPaletteSidebar');
    const leftResizer = document.getElementById('leftSidebarResizer');
    const minBar = document.getElementById('minimizedCatalogBar');
    if (!sidebar) return;

    const shouldMin =
      forceMinimize !== null ? Boolean(forceMinimize) : !sidebar.classList.contains('minimized');

    sidebar.classList.toggle('minimized', shouldMin);
    if (leftResizer) {
      leftResizer.classList.toggle('minimized', shouldMin);
    }
    if (minBar) {
      minBar.classList.toggle('visible', shouldMin);
    }

    if (!shouldMin) {
      this.setLeftSidebarWidth(this.leftPanelWidth || 245);
    } else {
      this.syncFloatingToolbarOffsets();
    }

    setTimeout(() => {
      if (!shouldMin) {
        const searchBox = document.getElementById('compSearch');
        searchBox?.focus();
      }
    }, 220);
  }

  initCatalogPopupEvents() {
    const modal = document.getElementById('catalogPopupModal');
    const input = document.getElementById('catalogPopupInput');
    const closeBtn = document.getElementById('btnCloseCatalogPopup');

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        modal?.classList.remove('visible');
      });
    }

    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.remove('visible');
      });
    }

    if (input) {
      input.addEventListener('input', () => {
        this._popupIdx = 0;
        this.renderCatalogPopupGrid(input.value);
      });
    }
  }

  openCatalogPopup(initialQuery = '') {
    const modal = document.getElementById('catalogPopupModal');
    const input = document.getElementById('catalogPopupInput');
    if (!modal || !input) return;

    modal.classList.add('visible');
    input.value = initialQuery;
    this._popupIdx = 0;
    this.renderCatalogPopupGrid(initialQuery);
    setTimeout(() => {
      input.focus();
      input.select();
    }, 20);
  }

  renderCatalogPopupGrid(query = '') {
    const grid = document.getElementById('catalogPopupGrid');
    const countBadge = document.getElementById('catalogPopupCount');
    const pinInfoEl = document.getElementById('catalogPopupPinInfo');
    if (!grid) return;

    grid.innerHTML = '';
    const q = (query || '').trim().toLowerCase();
    const lib = window.ProtoSim.COMPONENT_LIBRARY;
    const shortcuts = window.ProtoSim.COMPONENT_SHORTCUTS || {};

    const matches = Object.values(lib)
      .filter((comp) => this.matchesComponentQuery(comp, q))
      .sort((a, b) => {
        if (q && (a.prefix || '').toLowerCase() === q && (b.prefix || '').toLowerCase() !== q) return -1;
        if (q && (b.prefix || '').toLowerCase() === q && (a.prefix || '').toLowerCase() !== q) return 1;
        const aFav = this.favoriteComps && this.favoriteComps.has(a.type) ? 1 : 0;
        const bFav = this.favoriteComps && this.favoriteComps.has(b.type) ? 1 : 0;
        return bFav - aFav;
      });

    this._popupItems = matches;

    if (countBadge) {
      countBadge.textContent = `${matches.length} resultado${matches.length === 1 ? '' : 's'}`;
    }

    const updatePopupFooterInfo = (comp) => {
      if (!pinInfoEl) return;
      if (!comp) {
        pinInfoEl.innerHTML = 'Usá <b>Flechas</b> y <b>Enter</b> (o hacé clic) para elegir el componente';
        return;
      }
      const pins = this.getComponentPinSummary(comp);
      pinInfoEl.innerHTML = `<b>${this.escapeHtml(comp.name)}</b> (${this.escapeHtml(comp.prefix || '')}) — ${this.escapeHtml(comp.shortTag || '')}${pins ? ` • Pines: <code>${this.escapeHtml(pins)}</code>` : ''}`;
    };

    if (matches.length === 0) {
      updatePopupFooterInfo(null);
      grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:24px 12px;color:var(--text-muted);font-size:12.5px;">
          No se encontró ningún componente para <strong>"${this.escapeHtml(query)}"</strong>.<br/>
          Probá buscando por nombre, sinónimo (ej: <em>bobina, pila, transistor, pwm</em>) o prefijo (<em>R, C, L, V, Q, M</em>).
        </div>
      `;
      return;
    }

    updatePopupFooterInfo(matches[this._popupIdx || 0] || matches[0]);

    matches.forEach((comp, idx) => {
      const card = document.createElement('div');
      card.className = `catalog-popup-card ${idx === (this._popupIdx || 0) ? 'highlighted' : ''}`;
      card.dataset.type = comp.type;
      const keyTag = shortcuts[comp.type];
      const isFav = this.favoriteComps && this.favoriteComps.has(comp.type);

      card.innerHTML = `
        <button type="button" class="comp-fav-btn ${isFav ? 'active' : ''}" data-popup-fav="${comp.type}" title="${isFav ? 'Quitar de Favoritos' : 'Fijar en Favoritos'}">${isFav ? '★' : '☆'}</button>
        ${keyTag ? `<span class="comp-shortcut-badge">${keyTag}</span>` : ''}
        <div class="comp-preview">${this.getMiniSVG(comp.type)}</div>
        <div class="comp-name">${comp.name}</div>
        <div class="comp-tag">${comp.shortTag || comp.prefix || ''}</div>
      `;

      const favBtn = card.querySelector('[data-popup-fav]');
      if (favBtn) {
        favBtn.addEventListener('mousedown', (e) => e.stopPropagation());
        favBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.toggleFavoriteComponent(comp.type);
        });
      }

      card.addEventListener('mouseenter', () => {
        this._popupIdx = idx;
        this.highlightPopupCard(false);
        updatePopupFooterInfo(comp);
      });

      const selectCard = (e) => {
        if (e.target && e.target.closest && e.target.closest('[data-popup-fav]')) return;
        e.stopPropagation();
        this.setActiveTool(comp.type);
        document.getElementById('catalogPopupModal')?.classList.remove('visible');
      };

      card.addEventListener('mousedown', (e) => {
        if (e.button === 0) selectCard(e);
      });
      card.addEventListener('click', selectCard);

      grid.appendChild(card);
    });
  }

  highlightPopupCard(shouldScroll = true) {
    const cards = Array.from(document.querySelectorAll('#catalogPopupGrid .catalog-popup-card'));
    cards.forEach((card, i) => {
      const isHi = i === this._popupIdx;
      card.classList.toggle('highlighted', isHi);
      if (isHi && shouldScroll) {
        card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
  }

  duplicateSelected() {
    const compsToDup =
      this.selectedComponents.size > 0
        ? Array.from(this.selectedComponents)
        : this.selectedComponent
          ? [this.selectedComponent]
          : [];
    const wiresToDup =
      this.selectedWires.size > 0
        ? Array.from(this.selectedWires)
        : this.selectedWire
          ? [this.selectedWire]
          : [];

    if (compsToDup.length === 0 && wiresToDup.length === 0) return;

    this.saveUndoSnapshot();
    const newComps = [];
    const newWires = [];

    for (const src of compsToDup) {
      const def = window.ProtoSim.COMPONENT_LIBRARY[src.type];
      this.idCounter++;
      const countSameType = this.components.filter((c) => c.type === src.type).length + 1;
      const copy = {
        id: `comp_${this.idCounter}`,
        type: src.type,
        name: `${def?.prefix || 'C'}${countSameType}`,
        gx: src.gx + 2,
        gy: src.gy + 2,
        rotation: src.rotation,
        props: JSON.parse(JSON.stringify(src.props || {})),
        pinVoltages: {}
      };
      this.components.push(copy);
      newComps.push(copy);
    }

    for (const w of wiresToDup) {
      const gx1 = w.gx1 + 2;
      const gy1 = w.gy1 + 2;
      const gx2 = w.gx2 + 2;
      const gy2 = w.gy2 + 2;
      const copyW = {
        gx1,
        gy1,
        gx2,
        gy2,
        current: 0,
        startAnchor: w.startAnchor ? `${gx1},${gy1}` : undefined,
        endAnchor: w.endAnchor ? `${gx2},${gy2}` : undefined
      };
      this.wires.push(copyW);
      newWires.push(copyW);
    }

    this.selectedComponents = new Set(newComps);
    this.selectedWires = new Set(newWires);
    this.syncSingleSelectionFromSets();
    this.updateAddGraphDropdown();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  handleInteractiveClick(comp) {
    if (comp.type === 'switch_spst' || comp.type === 'push_button') {
      comp.props.closed = !comp.props.closed;
      if (this.selectedComponent === comp) this.updateInspector();
    } else if (comp.type === 'switch_spdt') {
      comp.props.position = Number(comp.props.position) === 0 ? 1 : 0;
      if (this.selectedComponent === comp) this.updateInspector();
    } else if (comp.type === 'logic_in') {
      comp.props.state = Number(comp.props.state) === 1 ? 0 : 1;
      if (this.selectedComponent === comp) this.updateInspector();
    }
  }

  findPinNearWorld(wx, wy, maxDistPx = 12) {
    const G = window.ProtoSim.GRID_SIZE;
    let best = null;
    let bestDist = maxDistPx;

    for (const c of this.components) {
      const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
      if (!def) continue;
      for (const p of def.pins) {
        const pos = window.ProtoSim.getPinWorldGrid(c, p);
        const px = pos.gx * G;
        const py = pos.gy * G;
        const d = Math.hypot(wx - px, wy - py);
        if (d < bestDist) {
          bestDist = d;
          best = { comp: c, pin: p, gx: pos.gx, gy: pos.gy };
        }
      }
    }
    return best;
  }

  findWireNodeNearWorld(wx, wy, maxDistPx = 12) {
    const G = window.ProtoSim.GRID_SIZE;
    let bestKey = null;
    let bestDist = maxDistPx;

    for (const w of this.wires) {
      const pts = [
        { gx: w.gx1, gy: w.gy1 },
        { gx: w.gx2, gy: w.gy2 }
      ];
      for (const pt of pts) {
        const d = Math.hypot(wx - pt.gx * G, wy - pt.gy * G);
        if (d < bestDist) {
          bestDist = d;
          bestKey = `${pt.gx},${pt.gy}`;
        }
      }
    }
    return bestKey;
  }

  findComponentAtWorld(wx, wy) {
    const G = window.ProtoSim.GRID_SIZE;
    for (let i = this.components.length - 1; i >= 0; i--) {
      const c = this.components[i];
      const cx = c.gx * G;
      const cy = c.gy * G;
      if (Math.abs(wx - cx) <= 30 && Math.abs(wy - cy) <= 24) {
        return c;
      }
    }
    return null;
  }

  findWireAtWorld(wx, wy) {
    const G = window.ProtoSim.GRID_SIZE;
    for (const w of this.wires) {
      const x1 = w.gx1 * G;
      const y1 = w.gy1 * G;
      const x2 = w.gx2 * G;
      const y2 = w.gy2 * G;
      const d = this.distToSegment(wx, wy, x1, y1, x2, y2);
      if (d < 7) return w;
    }
    return null;
  }

  distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  // Recorta automáticamente los cables en this.wires si un componente de 2 terminales (o potenciómetro)
  // queda apoyado sobre un cable colineal, dividiendo el cable en los 2 pines del componente y eliminando
  // el puente interno para que el componente quede conectado en serie y no en cortocircuito.
  trimWiresThroughComponents() {
    if (!this.wires || this.wires.length === 0 || !this.components || this.components.length === 0) {
      return;
    }

    const spans = [];
    for (const c of this.components) {
      if (c.type === 'voltmeter' || c.type === 'osc_probe') continue;
      const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
      if (!def || !def.pins) continue;

      let pA = null;
      let pB = null;
      if (def.pins.length === 2) {
        pA = window.ProtoSim.getPinWorldGrid(c, def.pins[0]);
        pB = window.ProtoSim.getPinWorldGrid(c, def.pins[1]);
      } else if (c.type === 'potentiometer') {
        const pin1 = def.pins.find((p) => p.id === 'a');
        const pin2 = def.pins.find((p) => p.id === 'b');
        if (pin1 && pin2) {
          pA = window.ProtoSim.getPinWorldGrid(c, pin1);
          pB = window.ProtoSim.getPinWorldGrid(c, pin2);
        }
      }
      if (!pA || !pB) continue;

      if (pA.gy === pB.gy && pA.gx !== pB.gx) {
        spans.push({
          dir: 'h',
          fixed: pA.gy,
          min: Math.min(pA.gx, pB.gx),
          max: Math.max(pA.gx, pB.gx)
        });
      } else if (pA.gx === pB.gx && pA.gy !== pB.gy) {
        spans.push({
          dir: 'v',
          fixed: pA.gx,
          min: Math.min(pA.gy, pB.gy),
          max: Math.max(pA.gy, pB.gy)
        });
      }
    }

    if (spans.length === 0) return;

    let currentWires = this.wires.slice();
    for (const sp of spans) {
      const nextWires = [];
      for (const w of currentWires) {
        const isHoriz = w.gy1 === w.gy2 && w.gx1 !== w.gx2;
        const isVert = w.gx1 === w.gx2 && w.gy1 !== w.gy2;

        if (sp.dir === 'h' && isHoriz && w.gy1 === sp.fixed) {
          const a = Math.min(w.gx1, w.gx2);
          const b = Math.max(w.gx1, w.gx2);
          // ¿El segmento [a, b] se solapa con el interior (sp.min, sp.max) del componente?
          if (Math.max(a, sp.min) < Math.min(b, sp.max)) {
            if (a < sp.min) {
              nextWires.push({
                gx1: a,
                gy1: sp.fixed,
                gx2: sp.min,
                gy2: sp.fixed,
                current: 0,
                startAnchor: `${a},${sp.fixed}`,
                endAnchor: `${sp.min},${sp.fixed}`
              });
            }
            if (b > sp.max) {
              nextWires.push({
                gx1: sp.max,
                gy1: sp.fixed,
                gx2: b,
                gy2: sp.fixed,
                current: 0,
                startAnchor: `${sp.max},${sp.fixed}`,
                endAnchor: `${b},${sp.fixed}`
              });
            }
            continue;
          }
        } else if (sp.dir === 'v' && isVert && w.gx1 === sp.fixed) {
          const a = Math.min(w.gy1, w.gy2);
          const b = Math.max(w.gy1, w.gy2);
          if (Math.max(a, sp.min) < Math.min(b, sp.max)) {
            if (a < sp.min) {
              nextWires.push({
                gx1: sp.fixed,
                gy1: a,
                gx2: sp.fixed,
                gy2: sp.min,
                current: 0,
                startAnchor: `${sp.fixed},${a}`,
                endAnchor: `${sp.fixed},${sp.min}`
              });
            }
            if (b > sp.max) {
              nextWires.push({
                gx1: sp.fixed,
                gy1: sp.max,
                gx2: sp.fixed,
                gy2: b,
                current: 0,
                startAnchor: `${sp.fixed},${sp.max}`,
                endAnchor: `${sp.fixed},${b}`
              });
            }
            continue;
          }
        }
        nextWires.push(w);
      }
      currentWires = nextWires;
    }

    this.wires = currentWires;
  }

  placeComponent(type, gx, gy, rotation = 0) {
    const def = window.ProtoSim.COMPONENT_LIBRARY[type];
    if (!def) return null;

    this.idCounter++;
    const countSameType = this.components.filter((c) => c.type === type).length + 1;
    const newComp = {
      id: `comp_${this.idCounter}`,
      type,
      name: `${def.prefix}${countSameType}`,
      gx,
      gy,
      rotation,
      props: JSON.parse(JSON.stringify(def.defaults || {})),
      pinVoltages: {}
    };

    this.components.push(newComp);
    this.trimWiresThroughComponents();
    this.recordRecentComponent(type);
    this.updateAddGraphDropdown();
    this.renderCircuitFinder();
    this.selectComponent(newComp);
    return newComp;
  }

  // Elimina segmentos de cable superpuestos o duplicados colinealmente (manteniendo los nodos intermedios colocados por el usuario)
  deduplicateOverlappingWires() {
    if (!this.wires || this.wires.length === 0) return;

    const hGroups = new Map(); // gy -> Array of { min, max }
    const vGroups = new Map(); // gx -> Array of { min, max }
    const otherWires = [];

    for (const w of this.wires) {
      if (w.gx1 === w.gx2 && w.gy1 === w.gy2) continue;
      if (w.gy1 === w.gy2) {
        const y = w.gy1;
        if (!hGroups.has(y)) hGroups.set(y, []);
        hGroups.get(y).push({ min: Math.min(w.gx1, w.gx2), max: Math.max(w.gx1, w.gx2), orig: w });
      } else if (w.gx1 === w.gx2) {
        const x = w.gx1;
        if (!vGroups.has(x)) vGroups.set(x, []);
        vGroups.get(x).push({ min: Math.min(w.gy1, w.gy2), max: Math.max(w.gy1, w.gy2), orig: w });
      } else {
        otherWires.push(w);
      }
    }

    const rebuildLineSegments = (intervals, isHoriz, fixedCoord) => {
      if (intervals.length <= 1) {
        return intervals.map((it) => it.orig);
      }
      // Verificar si hay algún solapamiento real entre pares de intervalos en esta línea
      let hasOverlap = false;
      for (let i = 0; i < intervals.length && !hasOverlap; i++) {
        for (let j = i + 1; j < intervals.length; j++) {
          if (Math.max(intervals[i].min, intervals[j].min) < Math.min(intervals[i].max, intervals[j].max)) {
            hasOverlap = true;
            break;
          }
          if (intervals[i].min === intervals[j].min && intervals[i].max === intervals[j].max) {
            hasOverlap = true;
            break;
          }
        }
      }
      if (!hasOverlap) {
        return intervals.map((it) => it.orig);
      }

      const ptsSet = new Set();
      for (const it of intervals) {
        ptsSet.add(it.min);
        ptsSet.add(it.max);
      }
      const pts = Array.from(ptsSet).sort((a, b) => a - b);
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mid = (a + b) * 0.5;
        const covered = intervals.some((it) => it.min <= mid && mid <= it.max);
        if (covered) {
          if (isHoriz) {
            out.push({
              gx1: a,
              gy1: fixedCoord,
              gx2: b,
              gy2: fixedCoord,
              current: 0,
              startAnchor: `${a},${fixedCoord}`,
              endAnchor: `${b},${fixedCoord}`
            });
          } else {
            out.push({
              gx1: fixedCoord,
              gy1: a,
              gx2: fixedCoord,
              gy2: b,
              current: 0,
              startAnchor: `${fixedCoord},${a}`,
              endAnchor: `${fixedCoord},${b}`
            });
          }
        }
      }
      return out;
    };

    const result = [...otherWires];
    for (const [y, list] of hGroups.entries()) {
      result.push(...rebuildLineSegments(list, true, y));
    }
    for (const [x, list] of vGroups.entries()) {
      result.push(...rebuildLineSegments(list, false, x));
    }
    this.wires = result;
  }

  // Divide un cable existente en la coordenada (gx, gy) para insertar un nodo medible sobre el cable
  splitWireAtPoint(gx, gy) {
    let splitDone = false;
    const nextWires = [];
    for (const w of this.wires) {
      if (w.gy1 === w.gy2 && w.gy1 === gy) {
        const minX = Math.min(w.gx1, w.gx2);
        const maxX = Math.max(w.gx1, w.gx2);
        if (gx > minX && gx < maxX) {
          nextWires.push({
            gx1: minX,
            gy1: gy,
            gx2: gx,
            gy2: gy,
            current: 0,
            startAnchor: `${minX},${gy}`,
            endAnchor: `${gx},${gy}`
          });
          nextWires.push({
            gx1: gx,
            gy1: gy,
            gx2: maxX,
            gy2: gy,
            current: 0,
            startAnchor: `${gx},${gy}`,
            endAnchor: `${maxX},${gy}`
          });
          splitDone = true;
          continue;
        }
      } else if (w.gx1 === w.gx2 && w.gx1 === gx) {
        const minY = Math.min(w.gy1, w.gy2);
        const maxY = Math.max(w.gy1, w.gy2);
        if (gy > minY && gy < maxY) {
          nextWires.push({
            gx1: gx,
            gy1: minY,
            gx2: gx,
            gy2: gy,
            current: 0,
            startAnchor: `${gx},${minY}`,
            endAnchor: `${gx},${gy}`
          });
          nextWires.push({
            gx1: gx,
            gy1: gy,
            gx2: gx,
            gy2: maxY,
            current: 0,
            startAnchor: `${gx},${gy}`,
            endAnchor: `${gx},${maxY}`
          });
          splitDone = true;
          continue;
        }
      }
      nextWires.push(w);
    }
    if (splitDone) {
      this.wires = nextWires;
      this.selectNode(`${gx},${gy}`);
    }
    return splitDone;
  }

  addOrthogonalWire(gx1, gy1, gx2, gy2) {
    if (gx1 === gx2 && gy1 === gy2) {
      this.splitWireAtPoint(gx1, gy1);
      return;
    }
    const startKey = `${gx1},${gy1}`;
    const endKey = `${gx2},${gy2}`;
    if (gx1 === gx2 || gy1 === gy2) {
      this.wires.push({ gx1, gy1, gx2, gy2, current: 0, startAnchor: startKey, endAnchor: endKey });
    } else {
      this.wires.push({ gx1, gy1, gx2, gy2: gy1, current: 0, startAnchor: startKey });
      this.wires.push({ gx1: gx2, gy1, gx2, gy2, current: 0, endAnchor: endKey });
    }
    this.deduplicateOverlappingWires();
    this.trimWiresThroughComponents();
  }

  rotateSelectedOrTool() {
    if (this.activeTool && this.activeTool !== 'wire') {
      this.toolRotation = (this.toolRotation + 90) % 360;
    } else if (this.selectedComponents.size > 0) {
      this.saveUndoSnapshot();
      for (const comp of this.selectedComponents) {
        comp.rotation = ((comp.rotation || 0) + 90) % 360;
      }
      this.trimWiresThroughComponents();
    } else if (this.selectedComponent) {
      this.saveUndoSnapshot();
      this.selectedComponent.rotation = ((this.selectedComponent.rotation || 0) + 90) % 360;
      this.trimWiresThroughComponents();
    }
  }

  // Elimina el nodo seleccionado en (nodeKey) sin necesidad de borrar antes el cable principal o el componente subyacente
  deleteNode(nodeKey) {
    if (!nodeKey) return false;
    const [ngx, ngy] = nodeKey.split(',').map(Number);
    if (isNaN(ngx) || isNaN(ngy)) return false;

    this.saveUndoSnapshot();
    this.deduplicateOverlappingWires();

    const horizIncident = [];
    const vertIncident = [];
    const otherIncident = [];

    for (const w of this.wires) {
      const touchesEnd = (w.gx1 === ngx && w.gy1 === ngy) || (w.gx2 === ngx && w.gy2 === ngy);
      if (!touchesEnd) continue;
      if (w.gy1 === w.gy2 && w.gy1 === ngy) {
        horizIncident.push(w);
      } else if (w.gx1 === w.gx2 && w.gx1 === ngx) {
        vertIncident.push(w);
      } else {
        otherIncident.push(w);
      }
    }

    let modified = false;

    // Caso 1: El nodo divide en 2 un cable horizontal continuo -> fusionar ambos tramos en un único cable limpio
    if (horizIncident.length === 2 && vertIncident.length === 0) {
      const xs = [
        horizIncident[0].gx1,
        horizIncident[0].gx2,
        horizIncident[1].gx1,
        horizIncident[1].gx2
      ];
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const toRemove = new Set(horizIncident);
      this.wires = this.wires.filter((w) => !toRemove.has(w));
      this.wires.push({
        gx1: minX,
        gy1: ngy,
        gx2: maxX,
        gy2: ngy,
        current: 0,
        startAnchor: `${minX},${ngy}`,
        endAnchor: `${maxX},${ngy}`
      });
      modified = true;
    }
    // Caso 2: El nodo divide en 2 un cable vertical continuo -> fusionar ambos tramos en un único cable limpio
    else if (vertIncident.length === 2 && horizIncident.length === 0) {
      const ys = [
        vertIncident[0].gy1,
        vertIncident[0].gy2,
        vertIncident[1].gy1,
        vertIncident[1].gy2
      ];
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const toRemove = new Set(vertIncident);
      this.wires = this.wires.filter((w) => !toRemove.has(w));
      this.wires.push({
        gx1: ngx,
        gy1: minY,
        gx2: ngx,
        gy2: maxY,
        current: 0,
        startAnchor: `${ngx},${minY}`,
        endAnchor: `${ngx},${maxY}`
      });
      modified = true;
    }
    // Caso 3: Unión T (2 tramos colineales + 1 o más derivaciones perpendiculares) -> quitar derivación y fusionar cable principal
    else if (horizIncident.length === 2 && vertIncident.length >= 1) {
      const xs = [
        horizIncident[0].gx1,
        horizIncident[0].gx2,
        horizIncident[1].gx1,
        horizIncident[1].gx2
      ];
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const toRemove = new Set([...horizIncident, ...vertIncident]);
      this.wires = this.wires.filter((w) => !toRemove.has(w));
      this.wires.push({
        gx1: minX,
        gy1: ngy,
        gx2: maxX,
        gy2: ngy,
        current: 0,
        startAnchor: `${minX},${ngy}`,
        endAnchor: `${maxX},${ngy}`
      });
      modified = true;
    } else if (vertIncident.length === 2 && horizIncident.length >= 1) {
      const ys = [
        vertIncident[0].gy1,
        vertIncident[0].gy2,
        vertIncident[1].gy1,
        vertIncident[1].gy2
      ];
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const toRemove = new Set([...vertIncident, ...horizIncident]);
      this.wires = this.wires.filter((w) => !toRemove.has(w));
      this.wires.push({
        gx1: ngx,
        gy1: minY,
        gx2: ngx,
        gy2: maxY,
        current: 0,
        startAnchor: `${ngx},${minY}`,
        endAnchor: `${ngx},${maxY}`
      });
      modified = true;
    }
    // Caso 4: Nodo extremo o esquina (o tramo corto apoyado sobre un elemento/cable) -> eliminar el/los tramos incidentes al nodo
    else {
      const allIncident = [...horizIncident, ...vertIncident, ...otherIncident];
      if (allIncident.length > 0) {
        // Si hay un pequeño tramo residual ("stub" de 1 grilla) junto a un cable más largo, borrar primero el tramo corto
        const wireLen = (w) => Math.hypot(w.gx2 - w.gx1, w.gy2 - w.gy1);
        const minLen = Math.min(...allIncident.map(wireLen));
        const maxLen = Math.max(...allIncident.map(wireLen));
        const toRemove =
          allIncident.length > 1 && minLen < maxLen
            ? new Set(allIncident.filter((w) => wireLen(w) <= minLen + 0.01))
            : new Set(allIncident);
        this.wires = this.wires.filter((w) => !toRemove.has(w));
        modified = true;
      }
    }

    const nodeMonId = `node_${nodeKey}`;
    if (this.pinnedMonitors.includes(nodeMonId)) {
      this.pinnedMonitors = this.pinnedMonitors.filter((id) => id !== nodeMonId);
      modified = true;
    }

    this.selectedNodeKey = null;
    this.updateBurnBanner();
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
    return modified;
  }

  deleteSelected() {
    const compsToDelete = new Set(this.selectedComponents);
    if (this.selectedComponent) compsToDelete.add(this.selectedComponent);

    const wiresToDelete = new Set(this.selectedWires);
    if (this.selectedWire) wiresToDelete.add(this.selectedWire);

    if (compsToDelete.size === 0 && wiresToDelete.size === 0) {
      if (this.selectedNodeKey) {
        this.deleteNode(this.selectedNodeKey);
      }
      return;
    }

    this.saveUndoSnapshot();

    if (compsToDelete.size > 0) {
      const delIds = new Set(Array.from(compsToDelete).map((c) => c.id));
      this.components = this.components.filter((c) => !delIds.has(c.id));
      for (const id of delIds) {
        this.probedComponents.delete(id);
      }
      this.pinnedMonitors = this.pinnedMonitors.filter((mId) => !delIds.has(mId));
    }

    if (wiresToDelete.size > 0) {
      this.wires = this.wires.filter((w) => !wiresToDelete.has(w));
    }

    this.selectedComponents.clear();
    this.selectedWires.clear();
    this.selectedComponent = null;
    this.selectedWire = null;

    this.updateBurnBanner();
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  syncSingleSelectionFromSets() {
    if (this.selectedComponents.size === 1 && this.selectedWires.size === 0) {
      this.selectedComponent = Array.from(this.selectedComponents)[0];
      this.selectedWire = null;
    } else if (this.selectedWires.size === 1 && this.selectedComponents.size === 0) {
      this.selectedWire = Array.from(this.selectedWires)[0];
      this.selectedComponent = null;
    } else {
      this.selectedComponent = Array.from(this.selectedComponents)[0] || null;
      this.selectedWire =
        this.selectedComponents.size === 0 ? Array.from(this.selectedWires)[0] || null : null;
    }
  }

  clearSelection() {
    this.selectedComponents.clear();
    this.selectedWires.clear();
    this.selectedComponent = null;
    this.selectedWire = null;
    this.selectedNodeKey = null;
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  selectComponent(comp, additive = false) {
    if (!comp) {
      this.clearSelection();
      return;
    }
    this.selectedNodeKey = null;
    if (additive) {
      if (this.selectedComponents.has(comp)) {
        this.selectedComponents.delete(comp);
      } else {
        this.selectedComponents.add(comp);
      }
    } else {
      this.selectedComponents.clear();
      this.selectedWires.clear();
      this.selectedComponents.add(comp);
    }
    this.syncSingleSelectionFromSets();
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  selectWire(wire, additive = false) {
    if (!wire) {
      this.clearSelection();
      return;
    }
    this.selectedNodeKey = null;
    if (additive) {
      if (this.selectedWires.has(wire)) {
        this.selectedWires.delete(wire);
      } else {
        this.selectedWires.add(wire);
      }
    } else {
      this.selectedComponents.clear();
      this.selectedWires.clear();
      this.selectedWires.add(wire);
    }
    this.syncSingleSelectionFromSets();
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  selectNode(nodeKey) {
    if (!nodeKey) {
      this.clearSelection();
      return;
    }
    this.selectedComponents.clear();
    this.selectedWires.clear();
    this.selectedComponent = null;
    this.selectedWire = null;
    this.selectedNodeKey = nodeKey;
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  selectAll() {
    this.selectedNodeKey = null;
    this.selectedComponents = new Set(this.components);
    this.selectedWires = new Set(this.wires);
    this.syncSingleSelectionFromSets();
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  updateBoxSelection(box) {
    const G = window.ProtoSim.GRID_SIZE;
    const minX = Math.min(box.wx1, box.wx2);
    const maxX = Math.max(box.wx1, box.wx2);
    const minY = Math.min(box.wy1, box.wy2);
    const maxY = Math.max(box.wy1, box.wy2);

    this.selectedNodeKey = null;
    this.selectedComponents = new Set(this.boxSelectBaseComps);
    this.selectedWires = new Set(this.boxSelectBaseWires);

    for (const c of this.components) {
      const cx = c.gx * G;
      const cy = c.gy * G;
      if (cx + 22 >= minX && cx - 22 <= maxX && cy + 16 >= minY && cy - 16 <= maxY) {
        this.selectedComponents.add(c);
      }
    }

    for (const w of this.wires) {
      const wxMin = Math.min(w.gx1, w.gx2) * G;
      const wxMax = Math.max(w.gx1, w.gx2) * G;
      const wyMin = Math.min(w.gy1, w.gy2) * G;
      const wyMax = Math.max(w.gy1, w.gy2) * G;
      if (wxMax >= minX && wxMin <= maxX && wyMax >= minY && wyMin <= maxY) {
        this.selectedWires.add(w);
      }
    }

    this.syncSingleSelectionFromSets();
  }

  toggleSimulation() {
    this.isRunning = !this.isRunning;
    const labelEl = this.btnPlayPauseText || this.btnPlayPause;
    if (this.isRunning) {
      if (labelEl) labelEl.textContent = 'Pausar';
      this.btnPlayPause.className = 'btn btn-primary';
      if (this.simStatusDot) this.simStatusDot.className = 'sim-status-dot';
    } else {
      if (labelEl) labelEl.textContent = 'Simular';
      this.btnPlayPause.className = 'btn btn-paused';
      if (this.simStatusDot) this.simStatusDot.className = 'sim-status-dot paused';
    }
  }

  loadExample(exampleId) {
    const ex = window.ProtoSim.EXAMPLE_CIRCUITS[exampleId];
    if (!ex) return;

    this.components = JSON.parse(JSON.stringify(ex.components));
    this.wires = JSON.parse(JSON.stringify(ex.wires));
    this.undoStack = [];
    this.redoStack = [];
    this.probedComponents.clear();
    this.pinnedMonitors = [];

    // Iniciar sin ningún elemento seleccionado para que la barra derecha permanezca oculta hasta que el usuario seleccione un elemento o nodo
    this.selectedComponents.clear();
    this.selectedWires.clear();
    this.selectedComponent = null;
    this.selectedWire = null;
    this.selectedNodeKey = null;

    // Asegurar que la barra izquierda de catálogo siempre arranque minimizada
    this.toggleLeftPalette(true);

    this.solver.resetState(this.components, this.wires);
    this.oscilloscope.clear();
    this.centerCamera();

    this.updateBurnBanner();
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
  }

  updateBurnBanner() {
    const banner = document.getElementById('burnAlertBanner');
    const textEl = document.getElementById('burnAlertText');
    const burnedList = this.components.filter((c) => c.burned);

    if (burnedList.length > 0) {
      const first = burnedList[0];
      banner.classList.add('visible');
      textEl.innerHTML = `<strong>¡${first.name} se quemó!</strong> ${first.burnReason || 'Sobrecarga eléctrica'}`;
    } else {
      banner.classList.remove('visible');
    }
  }

  updateRightSidebarVisibility() {
    const hasSelectionOrPinned = Boolean(
      this.selectedComponent ||
        this.selectedWire ||
        this.selectedNodeKey ||
        this.selectedComponents.size > 0 ||
        this.selectedWires.size > 0 ||
        (this.pinnedMonitors && this.pinnedMonitors.length > 0)
    );
    const rightSidebar = document.getElementById('rightSidebar');
    const resizer = document.getElementById('rightSidebarResizer');
    const wasHidden = rightSidebar?.classList.contains('hidden');

    rightSidebar?.classList.toggle('hidden', !hasSelectionOrPinned);
    resizer?.classList.toggle('hidden', !hasSelectionOrPinned);
    this.syncFloatingToolbarOffsets();

    if (wasHidden !== !hasSelectionOrPinned && hasSelectionOrPinned) {
      setTimeout(() => {
        this.oscilloscope.resize();
      }, 20);
    }
  }

} // [B1-WRAP]
for (const _k of Object.getOwnPropertyNames(_MixinApp14.prototype)) { if (_k !== 'constructor') Object.defineProperty(ProtoSimApp.prototype, _k, Object.getOwnPropertyDescriptor(_MixinApp14.prototype, _k)); } // [B1-WRAP]
