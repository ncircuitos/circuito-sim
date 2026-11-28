// === oscilloscope.js ===
// ============================================================================
// PROTO-SIM: Osciloscopio Multicanal + Monitores Múltiples Anclados a la Derecha
// ============================================================================

window.ProtoSim = window.ProtoSim || {};

const CHANNEL_COLORS = ['#38bdf8', '#facc15', '#34d399', '#f472b6', '#fb923c', '#a855f7'];

class Oscilloscope {
  constructor(canvas, channelsContainer) {
    this.canvas = canvas || null;
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.channelsContainer = channelsContainer || null;
    this.maxSamples = 7200;
    this.viewSamples = 800; // Cantidad de muestras visibles según la Velocidad/Zoom del Gráfico
    this.history = []; // Array de { t, ch: { key: { v, i } } }

    // Historial continuo por cada componente del circuito: comp.id -> Array de { t, v, i }
    this.compHistory = new Map();
    this.pinHoverX = new Map(); // comp.id -> coordenada X del mouse sobre el gráfico derecho
    this._samplePool = []; // Pool de objetos { t, v, i } reciclados para evitar presión sobre el Garbage Collector
    this._nodeKeyCache = new Map(); // nKey -> "node_" + nKey
    this._wireKeyCache = []; // idx -> "wire_" + idx

    this.vScale = 10;
    this.autoScale = true;
    this.showCurrent = true;
    this.followSelection = true;
    this.hoverX = null;

    // Estado del Analizador Superior Ampliado y Cursores Interactivos (ΔV, Δt, 1/Δt, Pendiente)
    this.cursorsEnabled = true;
    this.cursorMode = 'track'; // 'track' (acoplados a V(t)) | 'free' (T1/T2 + V1/V2 libres)
    this.cursorA = 0.28; // Posición X normalizada [0..1] para Cursor A (T1)
    this.cursorB = 0.72; // Posición X normalizada [0..1] para Cursor B (T2)
    this.cursorV1 = 0.72; // Posición Y normalizada [0..1] para barra horizontal V1 (modo libre)
    this.cursorV2 = 0.28; // Posición Y normalizada [0..1] para barra horizontal V2 (modo libre)
    this.draggingCursor = null; // 'A' | 'B' | 'V1' | 'V2' | null
    this.expHoverX = null;

    // Estado de Sincronización de Señal (Trigger) estilo osciloscopio real
    this.triggerEnabled = true;
    this.triggerSource = 'auto'; // 'auto' | 'off' | id de canal o componente
    this.triggerLevel = 0; // Nivel de disparo en V
    this.triggerEdge = 'rising'; // 'rising' (Flanco de subida) | 'falling' (Flanco de bajada)
    this.triggerPosition = 0.25; // Posición horizontal fija del punto de cruce (25% del ancho de pantalla)
    this.lastTriggeredState = false;
    this._lastTriggerOptionsSig = '';

    this.initTriggerUI();

    if (this.canvas) {
      this.canvas.addEventListener('mousemove', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        this.hoverX = e.clientX - rect.left;
      });
      this.canvas.addEventListener('mouseleave', () => {
        this.hoverX = null;
      });
    }
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(100, rect.width * dpr);
    this.canvas.height = Math.max(40, rect.height * dpr);
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = dpr;
  }

  clear() {
    this.history = [];
    for (const arr of this.compHistory.values()) {
      for (let i = 0; i < arr.length; i++) {
        if (this._samplePool.length < 60000) {
          this._samplePool.push(arr[i]);
        }
      }
    }
    this.compHistory.clear();
  }

  _pushCompSample(histKey, t, v, i, maxS, trimThreshold) {
    let arr = this.compHistory.get(histKey);
    if (!arr) {
      arr = [];
      this.compHistory.set(histKey, arr);
    }
    let pt;
    if (this._samplePool.length > 0) {
      pt = this._samplePool.pop();
      pt.t = t;
      pt.v = v;
      pt.i = i;
    } else {
      pt = { t, v, i };
    }
    arr.push(pt);
    if (arr.length >= trimThreshold) {
      const removeCount = arr.length - maxS;
      const removed = arr.splice(0, removeCount);
      for (let k = 0; k < removed.length; k++) {
        if (this._samplePool.length < 60000) {
          this._samplePool.push(removed[k]);
        }
      }
    }
  }

  _getNodeHistKey(nKey) {
    let hk = this._nodeKeyCache.get(nKey);
    if (!hk) {
      hk = `node_${nKey}`;
      this._nodeKeyCache.set(nKey, hk);
    }
    return hk;
  }

  _getWireHistKey(idx) {
    let hk = this._wireKeyCache[idx];
    if (!hk) {
      hk = `wire_${idx}`;
      this._wireKeyCache[idx] = hk;
    }
    return hk;
  }

  setTimeZoom(viewSamples) {
    this.viewSamples = Math.max(25, Math.min(this.maxSamples, Number(viewSamples) || 800));
  }

  recordSample(simTime, appState) {
    const maxS = this.maxSamples;
    const trimThreshold = maxS + 600;

    if (this.canvas) {
      const channels = this.getActiveChannels(appState);
      const sample = { t: simTime, ch: {} };

      for (let k = 0; k < channels.length; k++) {
        const ch = channels[k];
        sample.ch[ch.id] = {
          v: ch.getV(),
          i: ch.getI()
        };
      }

      this.history.push(sample);
      if (this.history.length >= trimThreshold) {
        this.history.splice(0, this.history.length - maxS);
      }
    }

    // Guardar historial individual de todos los componentes para los gráficos de la derecha
    const comps = appState.components;
    for (let ci = 0; ci < comps.length; ci++) {
      const c = comps[ci];
      if (c.type === 'gnd') continue;
      this._pushCompSample(c.id, simTime, c.vDiff || 0, c.current || 0, maxS, trimThreshold);
    }

    // Guardar historial de tensión de cada nodo activo del circuito (y de los nodos fijados/seleccionados)
    const nodeVoltages = appState.solver && appState.solver.nodeVoltages;
    if (nodeVoltages) {
      for (const [nKey, nV] of nodeVoltages.entries()) {
        this._pushCompSample(this._getNodeHistKey(nKey), simTime, nV || 0, 0, maxS, trimThreshold);
      }

      // Asegurar que nodos fijados o seleccionados sigan avanzando en el tiempo aunque queden abiertos por una llave
      const selNode = appState.selectedNodeKey;
      if (selNode && !nodeVoltages.has(selNode)) {
        this._pushCompSample(this._getNodeHistKey(selNode), simTime, 0, 0, maxS, trimThreshold);
      }
      const pinned = appState.pinnedMonitors;
      if (pinned) {
        for (let pi = 0; pi < pinned.length; pi++) {
          const mId = pinned[pi];
          if (typeof mId === 'string' && mId.startsWith('node_')) {
            const nKey = mId.slice(5);
            if (nKey !== selNode && !nodeVoltages.has(nKey)) {
              this._pushCompSample(mId, simTime, 0, 0, maxS, trimThreshold);
            }
          }
        }
      }
    }

    // Guardar historial de cada cable conductor
    const wires = appState.wires;
    if (wires) {
      for (let idx = 0; idx < wires.length; idx++) {
        const w = wires[idx];
        this._pushCompSample(
          this._getWireHistKey(idx),
          simTime,
          ((w.v1 || 0) + (w.v2 || 0)) * 0.5,
          w.current || 0,
          maxS,
          trimThreshold
        );
      }
    }
  }

  getActiveChannels(appState) {
    const list = [];
    const includedCompIds = new Set();
    let colorIdx = 0;

    // 1. Sondas explícitas osc_probe en el circuito
    for (const c of appState.components) {
      if (c.type === 'osc_probe') {
        includedCompIds.add(c.id);
        list.push({
          id: `probe_${c.id}`,
          compId: c.id,
          label: c.name || 'CH',
          color: c.props.channelColor || CHANNEL_COLORS[colorIdx++ % CHANNEL_COLORS.length],
          getV: () => c.vDiff || 0,
          getI: () => 0,
          isProbe: true
        });
      }
    }

    // 2. Componentes fijados en el osciloscopio inferior (probedComponents)
    if (appState.probedComponents) {
      for (const [compId, color] of appState.probedComponents.entries()) {
        const comp = appState.components.find((x) => x.id === compId);
        if (comp && comp.type !== 'osc_probe') {
          includedCompIds.add(comp.id);
          list.push({
            id: `comp_${comp.id}`,
            compId: comp.id,
            label: comp.name || comp.type.toUpperCase(),
            color: color || CHANNEL_COLORS[colorIdx++ % CHANNEL_COLORS.length],
            getV: () => comp.vDiff || 0,
            getI: () => comp.current || 0,
            isProbe: false
          });
        }
      }
    }

    // 3. Si followSelection está activo, mostrar también el elemento seleccionado
    if (this.followSelection) {
      if (appState.selectedComponent && appState.selectedComponent.type !== 'gnd') {
        const sel = appState.selectedComponent;
        if (!includedCompIds.has(sel.id)) {
          list.push({
            id: `sel_${sel.id}`,
            compId: sel.id,
            label: `${sel.name}`,
            color: '#00ff9d',
            getV: () => sel.vDiff || 0,
            getI: () => sel.current || 0,
            isProbe: false,
            isSelection: true
          });
        }
      }
    }

    return list;
  }

  // Inicializa y enlaza los controles de UI de Trigger ('Trigger Source', 'Trigger Level', 'Edge')
  initTriggerUI() {
    if (typeof document === 'undefined') return;

    // 1. Insertar barra de controles de Trigger en la sección de gráficos del panel derecho (#pinnedGraphsSection)
    const graphsSection = document.getElementById('pinnedGraphsSection');
    const graphsList = document.getElementById('pinnedGraphsList');
    if (graphsSection && graphsList && !document.getElementById('oscTriggerBar')) {
      const bar = document.createElement('div');
      bar.className = 'osc-trigger-bar';
      bar.id = 'oscTriggerBar';
      bar.innerHTML = `
        <div class="osc-trigger-row">
          <div class="osc-trig-field" title="Trigger Source: Elegir canal de referencia para sincronizar la señal">
            <label class="osc-trig-label" for="oscTriggerSource">Trigger Source</label>
            <select class="select-input osc-trig-select" id="oscTriggerSource">
              <option value="auto">Auto (Canal activo)</option>
              <option value="off">Off (Libre)</option>
            </select>
          </div>
          <div class="osc-trig-field osc-trig-edge-field" title="Edge: Pendiente del flanco de disparo (Rising / Falling)">
            <label class="osc-trig-label" for="oscTriggerEdge">Edge</label>
            <select class="select-input osc-trig-edge" id="oscTriggerEdge">
              <option value="rising" selected>↑ Rising</option>
              <option value="falling">↓ Falling</option>
            </select>
          </div>
        </div>
        <div class="osc-trigger-row">
          <div class="osc-trig-field osc-trig-level-field" title="Trigger Level: Nivel de disparo en Voltios (V)">
            <label class="osc-trig-label" for="oscTriggerLevel">Trigger Level (V)</label>
            <div class="osc-trig-level-wrap">
              <input type="number" class="prop-input osc-trig-input" id="oscTriggerLevel" value="0" step="0.5" />
              <span class="osc-trig-unit">V</span>
              <button type="button" class="unit-btn" id="btnOscTrig50" title="Ajustar Trigger Level al 50% (punto medio) de la señal actual">50%</button>
              <button type="button" class="unit-btn" id="btnOscTrigZero" title="Fijar Trigger Level en 0 V">0V</button>
            </div>
          </div>
          <div class="osc-trig-status-badge" id="oscTriggerStatus" title="Estado del Trigger: TRIG'D (Sincronizado) / AUTO (Esperando cruce) / FREE (Desactivado)">
            TRIG'D
          </div>
        </div>
      `;
      graphsSection.insertBefore(bar, graphsList);
    }

    // 2. Insertar controles compactos de Trigger en el Analizador de Precisión superior (#topExpandedGraphDock)
    const expControls =
      typeof document.querySelector === 'function'
        ? document.querySelector('#topExpandedGraphDock .expanded-graph-controls')
        : null;
    if (expControls && !document.getElementById('expTriggerGroup')) {
      const expGroup = document.createElement('div');
      expGroup.className = 'exp-trigger-group';
      expGroup.id = 'expTriggerGroup';
      expGroup.innerHTML = `
        <span class="exp-trig-tag">TRIGGER</span>
        <select class="select-input exp-trig-select" id="expTriggerSource" title="Trigger Source (elegir canal)">
          <option value="auto">Auto (Canal)</option>
          <option value="off">Off (Libre)</option>
        </select>
        <div class="exp-trig-level-box" title="Trigger Level en Voltios (V)">
          <span class="exp-trig-sublabel">Lvl</span>
          <input type="number" class="prop-input exp-trig-input" id="expTriggerLevel" value="0" step="0.5" />
          <span class="exp-trig-sublabel">V</span>
          <button type="button" class="unit-btn" id="btnExpTrig50" title="Centrar Trigger Level al 50% de la onda">50%</button>
        </div>
        <select class="select-input exp-trig-edge" id="expTriggerEdge" title="Edge: Pendiente Rising (Subida) o Falling (Bajada)">
          <option value="rising" selected>↑ Rising</option>
          <option value="falling">↓ Falling</option>
        </select>
      `;
      expControls.insertBefore(expGroup, expControls.firstChild);
    }

    // 3. Enlazar eventos de cambio de Trigger Source, Trigger Level y Edge (idempotente)
    const bindSelectSource = (el) => {
      if (!el || el._trigBound) return;
      el._trigBound = true;
      el.addEventListener('click', (e) => e.stopPropagation());
      el.addEventListener('change', (e) => {
        this.setTriggerSource(e.target.value);
      });
    };

    const bindInputLevel = (el) => {
      if (!el || el._trigBound) return;
      el._trigBound = true;
      el.addEventListener('click', (e) => e.stopPropagation());
      el.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (!isNaN(val)) {
          this.setTriggerLevel(val, e.target);
        }
      });
      el.addEventListener('change', (e) => {
        const val = parseFloat(e.target.value);
        this.setTriggerLevel(isNaN(val) ? 0 : val);
      });
    };

    const bindSelectEdge = (el) => {
      if (!el || el._trigBound) return;
      el._trigBound = true;
      el.addEventListener('click', (e) => e.stopPropagation());
      el.addEventListener('change', (e) => {
        this.setTriggerEdge(e.target.value);
      });
    };

    bindSelectSource(document.getElementById('oscTriggerSource'));
    bindSelectSource(document.getElementById('expTriggerSource'));
    bindInputLevel(document.getElementById('oscTriggerLevel'));
    bindInputLevel(document.getElementById('expTriggerLevel'));
    bindSelectEdge(document.getElementById('oscTriggerEdge'));
    bindSelectEdge(document.getElementById('expTriggerEdge'));

    const btn50 = document.getElementById('btnOscTrig50');
    if (btn50 && !btn50._trigBound) {
      btn50._trigBound = true;
      btn50.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setTriggerLevelToMidpoint(this._lastAppState);
      });
    }

    const btnExp50 = document.getElementById('btnExpTrig50');
    if (btnExp50 && !btnExp50._trigBound) {
      btnExp50._trigBound = true;
      btnExp50.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setTriggerLevelToMidpoint(this._lastAppState);
      });
    }

    const btnZero = document.getElementById('btnOscTrigZero');
    if (btnZero && !btnZero._trigBound) {
      btnZero._trigBound = true;
      btnZero.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setTriggerLevel(0);
      });
    }
  }

  setTriggerSource(sourceVal) {
    this.triggerSource = sourceVal || 'auto';
    this.triggerEnabled = this.triggerSource !== 'off';
    const s1 = document.getElementById('oscTriggerSource');
    const s2 = document.getElementById('expTriggerSource');
    if (s1 && s1.value !== this.triggerSource) s1.value = this.triggerSource;
    if (s2 && s2.value !== this.triggerSource) s2.value = this.triggerSource;
  }

  setTriggerLevel(levelV, activeInput = null) {
    const num = Number(levelV);
    this.triggerLevel = isFinite(num) ? Math.round(num * 1000) / 1000 : 0;
    const i1 = document.getElementById('oscTriggerLevel');
    const i2 = document.getElementById('expTriggerLevel');
    if (i1 && i1 !== activeInput && document.activeElement !== i1) {
      i1.value = String(this.triggerLevel);
    }
    if (i2 && i2 !== activeInput && document.activeElement !== i2) {
      i2.value = String(this.triggerLevel);
    }
  }

  setTriggerEdge(edgeVal) {
    this.triggerEdge = edgeVal === 'falling' ? 'falling' : 'rising';
    const e1 = document.getElementById('oscTriggerEdge');
    const e2 = document.getElementById('expTriggerEdge');
    if (e1 && e1.value !== this.triggerEdge) e1.value = this.triggerEdge;
    if (e2 && e2.value !== this.triggerEdge) e2.value = this.triggerEdge;
  }

  // Ajusta automáticamente el Trigger Level al 50% pico-a-pico del canal de Trigger activo
  setTriggerLevelToMidpoint(appState) {
    if (!appState) return;
    const rawKey = this.resolveTriggerHistoryKey(appState);
    const hist = rawKey ? this.compHistory.get(rawKey) : null;
    if (hist && hist.length >= 2) {
      const recent = hist.slice(-Math.max(this.viewSamples, 800));
      let vMin = Infinity;
      let vMax = -Infinity;
      for (const pt of recent) {
        if (pt.v < vMin) vMin = pt.v;
        if (pt.v > vMax) vMax = pt.v;
      }
      if (isFinite(vMin) && isFinite(vMax)) {
        const mid = Math.round(((vMin + vMax) * 0.5) * 100) / 100;
        this.setTriggerLevel(mid);
        return;
      }
    }
    this.setTriggerLevel(0);
  }

  // Sincroniza dinámicamente las opciones de 'Trigger Source' según los canales y componentes activos
  syncTriggerUI(appState) {
    this._lastAppState = appState;
    this.initTriggerUI();

    const graphsList = document.getElementById('pinnedGraphsList');
    const trigBar = document.getElementById('oscTriggerBar');
    if (graphsList && trigBar) {
      trigBar.style.display = graphsList.style.display === 'none' ? 'none' : '';
    }

    if (!appState) return;

    const options = [{ value: 'auto', label: 'Auto (Canal activo)' }];
    const seen = new Set(['auto', 'off']);

    // 1. Incluir canales activos del osciloscopio y monitores visibles
    const activeChannels = this.getActiveChannels(appState);
    for (const ch of activeChannels) {
      const key = ch.compId || ch.id;
      if (!seen.has(key)) {
        seen.add(key);
        options.push({ value: key, label: `CH: ${ch.label}` });
      }
    }

    const monitorIds = appState.getDisplayedMonitorIds
      ? appState.getDisplayedMonitorIds()
      : appState.pinnedMonitors || [];
    for (const mId of monitorIds) {
      if (seen.has(mId)) continue;
      seen.add(mId);
      if (typeof mId === 'string' && mId.startsWith('node_')) {
        options.push({ value: mId, label: `Nodo (${mId.slice(5)})` });
      } else if (typeof mId === 'string' && mId.startsWith('wire_')) {
        options.push({ value: mId, label: 'Cable Conductor' });
      } else {
        const comp = (appState.components || []).find((c) => c.id === mId);
        if (comp) {
          const def = window.ProtoSim.COMPONENT_LIBRARY?.[comp.type];
          options.push({ value: comp.id, label: `${comp.name} (${def?.name || comp.type})` });
        }
      }
    }

    // 2. Incluir el resto de componentes del circuito para poder disparar desde cualquier fuente (ej: generador AC)
    for (const comp of appState.components || []) {
      if (comp.type === 'gnd' || seen.has(comp.id)) continue;
      seen.add(comp.id);
      const def = window.ProtoSim.COMPONENT_LIBRARY?.[comp.type];
      options.push({ value: comp.id, label: `${comp.name} (${def?.name || comp.type})` });
    }

    options.push({ value: 'off', label: 'Off (Sin Trigger / Libre)' });

    // Si el canal elegido ya no existe en el circuito, volver a 'auto'
    const rawSelected = this.stripChannelPrefix(this.triggerSource);
    if (this.triggerSource !== 'auto' && this.triggerSource !== 'off' && !seen.has(this.triggerSource) && !seen.has(rawSelected)) {
      this.triggerSource = 'auto';
      this.triggerEnabled = true;
    }

    const sig = options.map((o) => `${o.value}:${o.label}`).join('|');
    if (sig !== this._lastTriggerOptionsSig) {
      this._lastTriggerOptionsSig = sig;
      const html = options.map((o) => `<option value="${o.value}">${o.label}</option>`).join('');
      const sel1 = document.getElementById('oscTriggerSource');
      const sel2 = document.getElementById('expTriggerSource');
      const valToSet = seen.has(this.triggerSource) ? this.triggerSource : (seen.has(rawSelected) ? rawSelected : 'auto');
      if (sel1 && document.activeElement !== sel1) {
        sel1.innerHTML = html;
        sel1.value = valToSet;
      }
      if (sel2 && document.activeElement !== sel2) {
        sel2.innerHTML = html;
        sel2.value = valToSet;
      }
    }
  }

  updateTriggerStatusBadge(triggered) {
    this.lastTriggeredState = Boolean(triggered);
    const badge = document.getElementById('oscTriggerStatus');
    if (!badge) return;
    if (!this.triggerEnabled || this.triggerSource === 'off') {
      badge.textContent = 'FREE';
      badge.className = 'osc-trig-status-badge status-free';
    } else if (triggered) {
      badge.textContent = "TRIG'D";
      badge.className = 'osc-trig-status-badge status-trig';
    } else {
      badge.textContent = 'AUTO';
      badge.className = 'osc-trig-status-badge status-auto';
    }
  }

  stripChannelPrefix(sourceId) {
    if (!sourceId || typeof sourceId !== 'string') return 'auto';
    if (sourceId.startsWith('probe_')) return sourceId.slice(6);
    if (sourceId.startsWith('comp_')) return sourceId.slice(5);
    if (sourceId.startsWith('sel_')) return sourceId.slice(4);
    return sourceId;
  }

  // Resuelve la clave de historial (compHistory) correspondiente al Trigger Source seleccionado
  resolveTriggerHistoryKey(appState, fallbackMonitorId = null) {
    if (!this.triggerEnabled || this.triggerSource === 'off') return null;
    if (this.triggerSource && this.triggerSource !== 'auto') {
      const raw = this.stripChannelPrefix(this.triggerSource);
      if (this.compHistory.has(raw)) return raw;
      if (this.compHistory.has(this.triggerSource)) return this.triggerSource;
    }
    if (fallbackMonitorId && this.compHistory.has(fallbackMonitorId)) {
      return fallbackMonitorId;
    }
    if (appState?.expandedMonitorId && this.compHistory.has(appState.expandedMonitorId)) {
      return appState.expandedMonitorId;
    }
    const monitorIds = appState?.getDisplayedMonitorIds
      ? appState.getDisplayedMonitorIds()
      : appState?.pinnedMonitors || [];
    if (monitorIds.length > 0 && this.compHistory.has(monitorIds[0])) {
      return monitorIds[0];
    }
    const channels = appState ? this.getActiveChannels(appState) : [];
    if (channels.length > 0) {
      const raw = channels[0].compId || this.stripChannelPrefix(channels[0].id);
      if (this.compHistory.has(raw)) return raw;
    }
    return null;
  }

  // Busca en el historial el último cruce del Trigger Level con la pendiente correcta (Rising / Falling)
  // y calcula la ventana alineada para que el cruce quede siempre fijo en la misma posición X de pantalla
  findTriggerCrossing(historyArr, getV) {
    const N = historyArr ? historyArr.length : 0;
    const viewS = this.viewSamples;
    const denom = Math.max(1, viewS - 1);
    const preSamples = Math.round(denom * this.triggerPosition);
    const postSamples = viewS - preSamples;

    if (!this.triggerEnabled || this.triggerSource === 'off' || N < 2 || typeof getV !== 'function') {
      const sliceStart = Math.max(0, N - viewS);
      return {
        triggered: false,
        crossIdx: -1,
        frac: 0,
        offsetFromEnd: 0,
        sliceStart,
        sliceEnd: N,
        data: historyArr ? historyArr.slice(sliceStart) : [],
        baseOffset: 0,
        preSamples,
        denom
      };
    }

    const level = Number(this.triggerLevel) || 0;
    const isRising = this.triggerEdge !== 'falling';

    const isCrossingAt = (idx) => {
      const vPrev = getV(historyArr[idx - 1], idx - 1);
      const vCurr = getV(historyArr[idx], idx);
      if (vPrev === undefined || vCurr === undefined) return false;
      return isRising
        ? vPrev < level && vCurr >= level && vCurr > vPrev
        : vPrev > level && vCurr <= level && vCurr < vPrev;
    };

    let crossIdx = -1;

    // 1. Buscar hacia atrás el último cruce que tenga suficientes muestras post-trigger para llenar la pantalla
    const maxFullIdx = N - postSamples;
    const minFullIdx = Math.max(1, preSamples);
    for (let i = maxFullIdx; i >= minFullIdx; i--) {
      if (isCrossingAt(i)) {
        crossIdx = i;
        break;
      }
    }

    // 2. Si el historial aún se está llenando o el período es largo, buscar en todo el rango disponible
    if (crossIdx === -1) {
      for (let i = N - 1; i >= 1; i--) {
        if (isCrossingAt(i)) {
          crossIdx = i;
          break;
        }
      }
    }

    // Si no hubo cruce (ej: señal DC pura o Trigger Level fuera de rango), modo Auto sin disparo
    if (crossIdx === -1) {
      const sliceStart = Math.max(0, N - viewS);
      return {
        triggered: false,
        crossIdx: -1,
        frac: 0,
        offsetFromEnd: 0,
        sliceStart,
        sliceEnd: N,
        data: historyArr.slice(sliceStart),
        baseOffset: 0,
        preSamples,
        denom
      };
    }

    // Interpolación sub-muestra para eliminar cualquier jitter horizontal entre pasos discretos Δt
    const vPrev = getV(historyArr[crossIdx - 1], crossIdx - 1);
    const vCurr = getV(historyArr[crossIdx], crossIdx);
    const dv = vCurr - vPrev;
    const frac = Math.abs(dv) > 1e-12 ? Math.max(0, Math.min(1, (level - vPrev) / dv)) : 0;

    const sliceStart = Math.max(0, crossIdx - preSamples - 1);
    const sliceEnd = Math.min(N, crossIdx + postSamples + 1);
    const data = historyArr.slice(sliceStart, sliceEnd);

    // Alinear el dibujo para que el punto exacto de cruce (crossIdx - 1 + frac) caiga siempre en samplePos = preSamples
    const baseOffset = sliceStart - (crossIdx - preSamples) + (1 - frac);

    return {
      triggered: true,
      crossIdx,
      frac,
      offsetFromEnd: N - 1 - crossIdx,
      sliceStart,
      sliceEnd,
      data,
      baseOffset,
      preSamples,
      denom
    };
  }

  // Obtiene la ventana sincronizada por Trigger para un monitor específico (compHistory)
  getMonitorTriggeredWindow(monitorId, appState) {
    const fullHist = this.compHistory.get(monitorId) || [];
    const N = fullHist.length;
    const viewS = this.viewSamples;
    const denom = Math.max(1, viewS - 1);
    const preSamples = Math.round(denom * this.triggerPosition);
    const postSamples = viewS - preSamples;

    if (!this.triggerEnabled || this.triggerSource === 'off' || N < 2) {
      const sliceStart = Math.max(0, N - viewS);
      return {
        triggered: false,
        data: fullHist.slice(sliceStart),
        baseOffset: 0,
        preSamples,
        denom,
        isTriggerSource: false
      };
    }

    // Determinar el canal fuente de Trigger ('auto' usa el propio monitor; si eligió un canal específico, sincroniza todos a ese canal)
    const sourceKey =
      this.triggerSource === 'auto'
        ? monitorId
        : this.resolveTriggerHistoryKey(appState, monitorId);

    const sourceHist = sourceKey ? this.compHistory.get(sourceKey) : null;
    if (!sourceHist || sourceHist.length < 2) {
      return {
        ...this.findTriggerCrossing(fullHist, (pt) => pt?.v),
        isTriggerSource: true
      };
    }

    if (sourceKey === monitorId) {
      return {
        ...this.findTriggerCrossing(fullHist, (pt) => pt?.v),
        isTriggerSource: true
      };
    }

    // Sincronizar este monitor usando el instante exacto de cruce del canal elegido en 'Trigger Source'
    const refTrig = this.findTriggerCrossing(sourceHist, (pt) => pt?.v);
    if (!refTrig.triggered) {
      const sliceStart = Math.max(0, N - viewS);
      return {
        triggered: false,
        data: fullHist.slice(sliceStart),
        baseOffset: 0,
        preSamples,
        denom,
        isTriggerSource: false
      };
    }

    const targetCrossIdx = N - 1 - refTrig.offsetFromEnd;
    if (targetCrossIdx < 1 || targetCrossIdx >= N) {
      const sliceStart = Math.max(0, N - viewS);
      return {
        triggered: false,
        data: fullHist.slice(sliceStart),
        baseOffset: 0,
        preSamples,
        denom,
        isTriggerSource: false
      };
    }

    const sliceStart = Math.max(0, targetCrossIdx - preSamples - 1);
    const sliceEnd = Math.min(N, targetCrossIdx + postSamples + 1);
    const data = fullHist.slice(sliceStart, sliceEnd);
    const baseOffset = sliceStart - (targetCrossIdx - preSamples) + (1 - refTrig.frac);

    return {
      triggered: true,
      crossIdx: targetCrossIdx,
      frac: refTrig.frac,
      offsetFromEnd: refTrig.offsetFromEnd,
      sliceStart,
      sliceEnd,
      data,
      baseOffset,
      preSamples,
      denom,
      isTriggerSource: false
    };
  }

  // Dibuja los indicadores visuales del Trigger sobre el canvas (posición X fija de disparo y línea de Trigger Level)
  drawTriggerOverlay(ctx, w, h, mapYV, trigWin, showLevelLine = true) {
    if (!this.triggerEnabled || this.triggerSource === 'off' || !trigWin) return;

    const trigX = (trigWin.preSamples / trigWin.denom) * w;
    const yTrig = mapYV(this.triggerLevel);
    const edgeArrow = this.triggerEdge === 'falling' ? '↓' : '↑';

    ctx.save();

    // 1. Guía vertical fija de posición X del Trigger
    ctx.strokeStyle = trigWin.triggered ? 'rgba(249, 115, 22, 0.32)' : 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(trigX, 0);
    ctx.lineTo(trigX, h);
    ctx.stroke();

    // 2. Línea horizontal de Trigger Level (si aplica a la escala vertical de este canal)
    if (showLevelLine && yTrig >= 2 && yTrig <= h - 2) {
      ctx.strokeStyle = trigWin.triggered ? 'rgba(249, 115, 22, 0.55)' : 'rgba(249, 115, 22, 0.3)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, yTrig);
      ctx.lineTo(w, yTrig);
      ctx.stroke();

      // Punto de anclaje exacto (trigX, yTrig) donde la onda cruza el Trigger Level
      if (trigWin.triggered) {
        ctx.setLineDash([]);
        ctx.fillStyle = '#f97316';
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(trigX, yTrig, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    // 3. Marcador superior [▼ T] en la coordenada X fija del Trigger
    ctx.setLineDash([]);
    ctx.fillStyle = trigWin.triggered ? '#f97316' : '#64748b';
    ctx.beginPath();
    ctx.moveTo(trigX - 5, 0);
    ctx.lineTo(trigX + 5, 0);
    ctx.lineTo(trigX, 6);
    ctx.closePath();
    ctx.fill();

    ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`T${edgeArrow}`, trigX + 6, 9);

    ctx.restore();
  }

  render(appState) {
    this.syncTriggerUI(appState);

    if (!this.canvas || !this.ctx) {
      this.renderPinnedMonitors(appState);
      this.renderExpandedGraph(appState);
      return;
    }
    if (!this.width || !this.height) this.resize();
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const w = this.width;
    const h = this.height;

    ctx.fillStyle = '#060911';
    ctx.fillRect(0, 0, w, h);

    const cols = 10;
    const rows = 4;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      const x = (w / cols) * i;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let j = 1; j < rows; j++) {
      const y = (h / rows) * j;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    const midY = h / 2;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    const channels = this.getActiveChannels(appState);

    // Resolver canal de Trigger Source y buscar el último cruce del Trigger Level con la pendiente correcta
    const rawTrigSource = this.stripChannelPrefix(this.triggerSource);
    const trigChannel =
      this.triggerSource === 'off' || !this.triggerEnabled
        ? null
        : channels.find(
            (c) => c.id === this.triggerSource || c.compId === this.triggerSource || c.compId === rawTrigSource
          ) || channels[0] || null;

    const extTrigHist =
      this.triggerSource !== 'auto' && this.triggerSource !== 'off'
        ? this.compHistory.get(rawTrigSource)
        : null;

    const trigWin = this.findTriggerCrossing(this.history, (sample, idx) => {
      if (!sample) return undefined;
      if (trigChannel && sample.ch[trigChannel.id] !== undefined) {
        return sample.ch[trigChannel.id].v;
      }
      if (extTrigHist && extTrigHist.length > 0) {
        const extIdx = extTrigHist.length - (this.history.length - idx);
        if (extIdx >= 0 && extIdx < extTrigHist.length) {
          return extTrigHist[extIdx].v;
        }
      }
      const firstCh = channels[0];
      return firstCh && sample.ch[firstCh.id] !== undefined ? sample.ch[firstCh.id].v : undefined;
    });

    const visibleHistory = trigWin.data;
    const baseOffset = trigWin.baseOffset;
    const denom = trigWin.denom;
    this.updateTriggerStatusBadge(trigWin.triggered);

    if (channels.length === 0 || visibleHistory.length < 2) {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        'Hacé clic en cualquier componente o agregá gráficos en el panel derecho para visualizar señales',
        w / 2,
        midY
      );
      this.updateBadgesUI([]);
      ctx.restore();
      this.renderPinnedMonitors(appState);
      this.renderExpandedGraph(appState);
      return;
    }

    let maxAbsV = 5;
    let maxAbsI = 0.05;
    if (this.autoScale) {
      maxAbsV = 1.0;
      maxAbsI = 0.005;
      const scaleSamples = this.history.slice(-Math.max(this.viewSamples, 1200));
      for (const s of scaleSamples) {
        for (const ch of channels) {
          const val = s.ch[ch.id];
          if (val) {
            if (Math.abs(val.v) > maxAbsV) maxAbsV = Math.abs(val.v);
            if (Math.abs(val.i) > maxAbsI) maxAbsI = Math.abs(val.i);
          }
        }
      }
      maxAbsV = Math.ceil(maxAbsV * 1.25);
      maxAbsI = maxAbsI * 1.35;
    } else {
      maxAbsV = this.vScale;
    }

    const scaleY = (h * 0.42) / Math.max(0.5, maxAbsV);
    const scaleI = (h * 0.38) / Math.max(1e-4, maxAbsI);

    // Dibujar guías de Trigger (nivel horizontal y posición X fija del cruce)
    this.drawTriggerOverlay(ctx, w, h, (v) => midY - v * scaleY, trigWin, true);

    const stats = [];

    for (const ch of channels) {
      let vMin = Infinity;
      let vMax = -Infinity;
      let lastV = 0;
      let lastI = 0;

      ctx.save();
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = ch.isSelection ? 2.6 : 2.1;
      ctx.shadowColor = ch.color;
      ctx.shadowBlur = ch.isSelection ? 7 : 5;
      ctx.beginPath();

      let started = false;
      for (let i = 0; i < visibleHistory.length; i++) {
        const item = visibleHistory[i].ch[ch.id];
        if (!item) continue;
        const x = ((i + baseOffset) / denom) * w;
        const y = midY - item.v * scaleY;
        if (item.v < vMin) vMin = item.v;
        if (item.v > vMax) vMax = item.v;
        lastV = item.v;
        lastI = item.i;

        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();

      if (this.showCurrent && !ch.isProbe) {
        ctx.save();
        ctx.strokeStyle = ch.color;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        let startedI = false;
        for (let i = 0; i < visibleHistory.length; i++) {
          const item = visibleHistory[i].ch[ch.id];
          if (!item) continue;
          const x = ((i + baseOffset) / denom) * w;
          const y = midY - item.i * scaleI;
          if (!startedI) {
            ctx.moveTo(x, y);
            startedI = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      stats.push({
        label: ch.label,
        color: ch.color,
        v: lastV,
        i: lastI,
        vMin: isFinite(vMin) ? vMin : 0,
        vMax: isFinite(vMax) ? vMax : 0,
        isProbe: ch.isProbe
      });
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`+${window.ProtoSim.formatSI(maxAbsV, 'V', 1)}`, 6, 14);
    ctx.fillText('0V', 6, midY - 4);
    ctx.fillText(`-${window.ProtoSim.formatSI(maxAbsV, 'V', 1)}`, 6, h - 6);

    if (this.hoverX !== null && visibleHistory.length > 1) {
      const idx = Math.min(
        visibleHistory.length - 1,
        Math.max(0, Math.round((this.hoverX / w) * denom - baseOffset))
      );
      const sample = visibleHistory[idx];
      if (sample) {
        const cx = ((idx + baseOffset) / denom) * w;
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, h);
        ctx.stroke();

        for (let k = 0; k < channels.length; k++) {
          const ch = channels[k];
          const val = sample.ch[ch.id];
          if (val && stats[k]) {
            stats[k].v = val.v;
            stats[k].i = val.i;
          }
        }
      }
    }

    this.updateBadgesUI(stats);
    ctx.restore();

    // Renderizar todos los gráficos anclados en el panel derecho y la vista ampliada superior si está abierta
    this.renderPinnedMonitors(appState);
    this.renderExpandedGraph(appState);
  }

  // Dibuja cada uno de los gráficos en la columna derecha (#pinnedGraphsList)
  renderPinnedMonitors(appState) {
    const monitorIds = appState.getDisplayedMonitorIds
      ? appState.getDisplayedMonitorIds()
      : appState.pinnedMonitors || [];
    if (!monitorIds || monitorIds.length === 0) {
      this.updateTriggerStatusBadge(false);
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const f = window.ProtoSim.formatSI;
    const numVisible = this.viewSamples;
    let anyTriggered = false;

    for (const compId of monitorIds) {
      const canvas = document.getElementById(`pinCanvas_${compId}`);
      if (!canvas || !canvas.parentElement) continue;

      if (!canvas._hasHoverEvents) {
        canvas._hasHoverEvents = true;
        canvas.addEventListener('mousemove', (e) => {
          const r = canvas.getBoundingClientRect();
          this.pinHoverX.set(compId, e.clientX - r.left);
        });
        canvas.addEventListener('mouseleave', () => {
          this.pinHoverX.delete(compId);
        });
      }

      const rect = canvas.parentElement.getBoundingClientRect();
      if (rect.width < 10) continue;

      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      const ctx = canvas.getContext('2d');
      const w = rect.width;
      const h = rect.height;

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#050810';
      ctx.fillRect(0, 0, w, h);

      // Grilla interna
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 6; i++) {
        const x = (w / 6) * i;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let j = 1; j < 4; j++) {
        const y = (h / 4) * j;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      const midY = h / 2;
      const fullHist = this.compHistory.get(compId) || [];
      const trigWin = this.getMonitorTriggeredWindow(compId, appState);
      const data = trigWin.data;
      const baseOffset = trigWin.baseOffset;
      const denom = trigWin.denom;
      if (trigWin.triggered) anyTriggered = true;

      if (data.length < 2) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(w, midY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        continue;
      }

      const isNodeMonitor = typeof compId === 'string' && compId.startsWith('node_');
      let vMin = Infinity;
      let vMax = -Infinity;
      let iMin = Infinity;
      let iMax = -Infinity;
      let sumSqV = 0;

      // Escala vertical estabilizada para evitar saltos de amplitud al hacer zoom horizontal en un flanco
      const scaleWindow = fullHist.slice(-Math.max(numVisible, 1200));
      for (const pt of scaleWindow) {
        if (pt.v < vMin) vMin = pt.v;
        if (pt.v > vMax) vMax = pt.v;
        if (pt.i < iMin) iMin = pt.i;
        if (pt.i > iMax) iMax = pt.i;
      }
      for (const pt of data) {
        if (pt.v < vMin) vMin = pt.v;
        if (pt.v > vMax) vMax = pt.v;
        if (pt.i < iMin) iMin = pt.i;
        if (pt.i > iMax) iMax = pt.i;
        sumSqV += pt.v * pt.v;
      }

      const lastPt = data[data.length - 1];
      const vRms = Math.sqrt(sumSqV / data.length);
      const vPp = isFinite(vMax - vMin) ? vMax - vMin : 0;
      const iPp = isFinite(iMax - iMin) ? iMax - iMin : 0;

      // Auto-rango vertical dinámico para V(t): aprovecha toda la altura del gráfico para mostrar curvas RC/RL con máxima definición
      let effVMin = vMin;
      let effVMax = vMax;
      if (vPp > 1e-5) {
        if (vMin >= 0 && vMin <= vPp * 0.65) effVMin = 0;
        if (vMax <= 0 && Math.abs(vMax) <= vPp * 0.65) effVMax = 0;
      } else {
        const absV = Math.max(Math.abs(vMin), Math.abs(vMax));
        if (absV < 1e-4) {
          effVMin = -1.0;
          effVMax = 1.0;
        } else {
          effVMin = Math.min(0, vMin);
          effVMax = Math.max(0, vMax);
        }
      }

      const vCenter = (effVMax + effVMin) * 0.5;
      const vHalfSpan = Math.max(1e-5, ((effVMax - effVMin) * 0.5) / 0.66);
      const mapYV = (v) => midY - ((v - vCenter) / vHalfSpan) * (h * 0.5);

      // Auto-rango vertical dinámico para I(t) (soporta desde nA/μA en resistencias de MΩ hasta cientos de A)
      let effIMin = Math.min(0, iMin);
      let effIMax = Math.max(0, iMax);
      const maxAbsI = Math.max(Math.abs(iMin), Math.abs(iMax));
      if (maxAbsI < 1e-11 && iPp < 1e-11) {
        effIMin = -1e-3;
        effIMax = 1e-3;
      }
      const iCenter = (effIMax + effIMin) * 0.5;
      const iHalfSpan = Math.max(1e-12, ((effIMax - effIMin) * 0.5) / 0.58);
      const mapYI = (iVal) => midY - ((iVal - iCenter) / iHalfSpan) * (h * 0.5);

      // Línea de referencia 0V en su coordenada vertical real
      const yZero = mapYV(0);
      if (yZero >= 2 && yZero <= h - 2) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(0, yZero);
        ctx.lineTo(w, yZero);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Indicador visual de Trigger (posición X fija y nivel de cruce)
      this.drawTriggerOverlay(ctx, w, h, mapYV, trigWin, trigWin.isTriggerSource);

      const preferCurrent = !isNodeMonitor && appState?.monitorModes?.get(compId) === 'current';

      // Curva de Corriente I(t) (Amarillo: continuo principal si se fijó con Alt+Clic, o punteado secundario)
      if (!isNodeMonitor) {
        ctx.save();
        ctx.strokeStyle = '#facc15';
        if (preferCurrent) {
          ctx.shadowColor = '#eab308';
          ctx.shadowBlur = 6;
          ctx.lineWidth = 2.2;
        } else {
          ctx.globalAlpha = 0.75;
          ctx.lineWidth = 1.45;
          ctx.setLineDash([3, 3]);
        }
        ctx.beginPath();
        for (let i = 0; i < data.length; i++) {
          const x = ((i + baseOffset) / denom) * w;
          const y = mapYI(data[i].i);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Curva de Tensión V(t) (Verde neón: continuo principal o punteado secundario si se prioriza corriente)
      ctx.save();
      ctx.strokeStyle = '#00ff9d';
      if (preferCurrent) {
        ctx.globalAlpha = 0.68;
        ctx.lineWidth = 1.45;
        ctx.setLineDash([3, 3]);
      } else {
        ctx.shadowColor = '#10b981';
        ctx.shadowBlur = 6;
        ctx.lineWidth = 2.1;
      }
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = ((i + baseOffset) / denom) * w;
        const y = mapYV(data[i].v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // Escala en esquina izquierda y ancho temporal de la ventana en esquina derecha
      const vTop = vCenter + vHalfSpan;
      const vBot = vCenter - vHalfSpan;
      const fmtSignedV = (val) => {
        if (Math.abs(val) < 1e-9) return '0 V';
        const s = f(val, 'V', 1);
        return val > 0 && !s.startsWith('+') ? `+${s}` : s;
      };

      const timeSpan = Math.max(0, data[data.length - 1].t - data[0].t);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(fmtSignedV(vTop), 4, 10);
      ctx.fillText(fmtSignedV(vBot), 4, h - 4);
      if (yZero >= 18 && yZero <= h - 14) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
        ctx.fillText('0V', 4, yZero - 3);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`Ventana: ${f(timeSpan, 's', 2)}`, w - 5, 10);

      // Cursor de medición al pasar el mouse sobre el gráfico derecho (para inspeccionar subidas/bajadas)
      let displayPt = lastPt;
      const hx = this.pinHoverX.get(compId);
      if (hx !== undefined && hx >= 0 && hx <= w) {
        const idx = Math.min(data.length - 1, Math.max(0, Math.round((hx / w) * denom - baseOffset)));
        const hPt = data[idx];
        if (hPt) {
          displayPt = hPt;
          const cx = ((idx + baseOffset) / denom) * w;
          const cyV = mapYV(hPt.v);

          ctx.save();
          ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, 0);
          ctx.lineTo(cx, h);
          ctx.stroke();

          ctx.fillStyle = '#00ff9d';
          ctx.beginPath();
          ctx.arc(cx, cyV, 3.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = cx > w * 0.55 ? 'right' : 'left';
          const tx = cx > w * 0.55 ? cx - 6 : cx + 6;
          const cursorText = isNodeMonitor
            ? `${f(hPt.v, 'V', 2)} @ t=${f(hPt.t, 's', 3)}`
            : `${f(hPt.v, 'V', 2)} | ${f(hPt.i, 'A', 2)} @ t=${f(hPt.t, 's', 3)}`;
          ctx.fillText(cursorText, tx, h - 5);
          ctx.restore();
        }
      }

      // Actualizar lecturas numéricas al pie de este gráfico anclado
      const elV = document.getElementById(`pinStatV_${compId}`);
      const elI = document.getElementById(`pinStatI_${compId}`);
      const elVpp = document.getElementById(`pinStatVpp_${compId}`);
      const elVrms = document.getElementById(`pinStatVrms_${compId}`);
      if (elV) elV.textContent = f(displayPt.v, 'V', 2);
      if (elI) elI.textContent = f(displayPt.i, 'A', 2);
      if (elVpp) elVpp.textContent = f(vPp, 'V', 2);
      if (elVrms) elVrms.textContent = f(vRms, 'V', 2);

      ctx.restore();
    }

    this.updateTriggerStatusBadge(anyTriggered);
  }

  // Posiciona automáticamente Cursor A en el mínimo y Cursor B en el máximo de la ventana visible
  autoPlaceCursorsMinMax(compId) {
    if (!compId) return;
    const trigWin = this.getMonitorTriggeredWindow(compId, this._lastAppState);
    const data = trigWin.data;
    if (data.length < 2) return;

    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < data.length; i++) {
      if (data[i].v < data[minIdx].v) minIdx = i;
      if (data[i].v > data[maxIdx].v) maxIdx = i;
    }

    const denom = Math.max(1, trigWin.denom || data.length - 1);
    const baseOffset = trigWin.baseOffset || 0;
    const normX = (idx) => Math.max(0, Math.min(1, (idx + baseOffset) / denom));
    if (minIdx <= maxIdx) {
      this.cursorA = normX(minIdx);
      this.cursorB = normX(maxIdx);
    } else {
      this.cursorA = normX(maxIdx);
      this.cursorB = normX(minIdx);
    }
    this.cursorsEnabled = true;
  }

  // Posiciona automáticamente Cursor A al inicio del último flanco/escalón y Cursor B al 63.21% (1 constante de tiempo τ)
  autoPlaceCursorsTau(compId) {
    if (!compId) return;
    const trigWin = this.getMonitorTriggeredWindow(compId, this._lastAppState);
    const data = trigWin.data;
    if (data.length < 4) return;

    // Buscar el punto donde arranca la mayor variación (inicio de escalón exponencial)
    let startIdx = 0;
    let maxDiff = 0;
    for (let i = 1; i < Math.floor(data.length * 0.85); i++) {
      const dv = Math.abs(data[i].v - data[i - 1].v);
      if (dv > maxDiff) {
        maxDiff = dv;
        startIdx = Math.max(0, i - 1);
      }
    }

    const vStart = data[startIdx].v;
    const vEnd = data[data.length - 1].v;
    const targetV = vStart + (1 - Math.exp(-1)) * (vEnd - vStart); // 63.212%

    let bestTauIdx = Math.min(data.length - 1, startIdx + Math.round((data.length - startIdx) * 0.35));
    let bestErr = Infinity;
    for (let i = startIdx + 1; i < data.length; i++) {
      const err = Math.abs(data[i].v - targetV);
      if (err < bestErr) {
        bestErr = err;
        bestTauIdx = i;
      }
    }

    const denom = Math.max(1, trigWin.denom || data.length - 1);
    const baseOffset = trigWin.baseOffset || 0;
    this.cursorA = Math.max(0, Math.min(1, (startIdx + baseOffset) / denom));
    this.cursorB = Math.max(0, Math.min(1, (bestTauIdx + baseOffset) / denom));
    this.cursorMode = 'track';
    this.cursorsEnabled = true;
  }

  initExpandedCanvasEvents(canvas, appState) {
    if (!canvas || canvas._hasExpEvents) return;
    canvas._hasExpEvents = true;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('dblclick', () => {
      if (typeof appState.closeExpandedGraph === 'function') {
        appState.closeExpandedGraph();
      }
    });

    const getRelPos = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(r.width, e.clientX - r.left)),
        y: Math.max(0, Math.min(r.height, e.clientY - r.top)),
        w: Math.max(1, r.width),
        h: Math.max(1, r.height)
      };
    };

    canvas.addEventListener('mousedown', (e) => {
      const { x, y, w, h } = getRelPos(e);
      if (!this.cursorsEnabled) {
        this.cursorsEnabled = true;
      }

      const xA = this.cursorA * w;
      const xB = this.cursorB * w;
      const distA = Math.abs(x - xA);
      const distB = Math.abs(x - xB);

      if (this.cursorMode === 'free') {
        const yV1 = this.cursorV1 * h;
        const yV2 = this.cursorV2 * h;
        const distV1 = Math.abs(y - yV1);
        const distV2 = Math.abs(y - yV2);
        const minDist = Math.min(distA, distB, distV1, distV2);
        if (minDist <= 14) {
          if (minDist === distA) this.draggingCursor = 'A';
          else if (minDist === distB) this.draggingCursor = 'B';
          else if (minDist === distV1) this.draggingCursor = 'V1';
          else this.draggingCursor = 'V2';
          return;
        }
      } else {
        if (distA <= 14 && distA <= distB) {
          this.draggingCursor = 'A';
          return;
        }
        if (distB <= 14) {
          this.draggingCursor = 'B';
          return;
        }
      }

      // Si hizo clic lejos de las barras: Clic Derecho o Shift+Clic mueve B, Clic Izquierdo mueve A
      if (e.button === 2 || e.shiftKey) {
        this.cursorB = x / w;
        this.draggingCursor = 'B';
      } else {
        this.cursorA = x / w;
        this.draggingCursor = 'A';
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.draggingCursor) return;
      const { x, y, w, h } = getRelPos(e);
      if (this.draggingCursor === 'A') {
        this.cursorA = Math.max(0, Math.min(1, x / w));
      } else if (this.draggingCursor === 'B') {
        this.cursorB = Math.max(0, Math.min(1, x / w));
      } else if (this.draggingCursor === 'V1') {
        this.cursorV1 = Math.max(0.04, Math.min(0.96, y / h));
      } else if (this.draggingCursor === 'V2') {
        this.cursorV2 = Math.max(0.04, Math.min(0.96, y / h));
      }
    });

    window.addEventListener('mouseup', () => {
      this.draggingCursor = null;
    });

    canvas.addEventListener('mousemove', (e) => {
      const { x, y, w, h } = getRelPos(e);
      this.expHoverX = x;
      if (this.draggingCursor) return;

      const xA = this.cursorA * w;
      const xB = this.cursorB * w;
      if (Math.abs(x - xA) <= 12 || Math.abs(x - xB) <= 12) {
        canvas.style.cursor = 'ew-resize';
      } else if (
        this.cursorMode === 'free' &&
        (Math.abs(y - this.cursorV1 * h) <= 10 || Math.abs(y - this.cursorV2 * h) <= 10)
      ) {
        canvas.style.cursor = 'ns-resize';
      } else {
        canvas.style.cursor = 'crosshair';
      }
    });

    canvas.addEventListener('mouseleave', () => {
      this.expHoverX = null;
    });
  }

  // Renderiza la vista superior ampliada con grilla de alta precisión y cursores ΔV / Δt
  renderExpandedGraph(appState) {
    const compId = appState?.expandedMonitorId;
    if (!compId) return;

    const dock = document.getElementById('topExpandedGraphDock');
    if (!dock || dock.classList.contains('collapsed')) return;

    const canvas = document.getElementById('expandedGraphCanvas');
    if (!canvas || !canvas.parentElement) return;

    this.initExpandedCanvasEvents(canvas, appState);

    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }

    const ctx = canvas.getContext('2d');
    const w = rect.width;
    const h = rect.height;
    const f = window.ProtoSim.formatSI;

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#04070e';
    ctx.fillRect(0, 0, w, h);

    // Grilla principal y secundaria estilo osciloscopio de banco
    const cols = 10;
    const rows = 6;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      const x = (w / cols) * i;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let j = 1; j < rows; j++) {
      const y = (h / rows) * j;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    const fullHist = this.compHistory.get(compId) || [];
    const trigWin = this.getMonitorTriggeredWindow(compId, appState);
    const data = trigWin.data;
    const baseOffset = trigWin.baseOffset;
    const denom = trigWin.denom;
    if (data.length < 2) {
      ctx.restore();
      return;
    }

    const isNodeMonitor = typeof compId === 'string' && compId.startsWith('node_');
    let vMin = Infinity;
    let vMax = -Infinity;
    let iMin = Infinity;
    let iMax = -Infinity;

    const scaleWindow = fullHist.slice(-Math.max(this.viewSamples, 1200));
    for (const pt of scaleWindow) {
      if (pt.v < vMin) vMin = pt.v;
      if (pt.v > vMax) vMax = pt.v;
      if (pt.i < iMin) iMin = pt.i;
      if (pt.i > iMax) iMax = pt.i;
    }
    for (const pt of data) {
      if (pt.v < vMin) vMin = pt.v;
      if (pt.v > vMax) vMax = pt.v;
      if (pt.i < iMin) iMin = pt.i;
      if (pt.i > iMax) iMax = pt.i;
    }

    const vPp = isFinite(vMax - vMin) ? vMax - vMin : 0;
    const iPp = isFinite(iMax - iMin) ? iMax - iMin : 0;

    let effVMin = vMin;
    let effVMax = vMax;
    if (vPp > 1e-5) {
      if (vMin >= 0 && vMin <= vPp * 0.65) effVMin = 0;
      if (vMax <= 0 && Math.abs(vMax) <= vPp * 0.65) effVMax = 0;
    } else {
      const absV = Math.max(Math.abs(vMin), Math.abs(vMax));
      if (absV < 1e-4) {
        effVMin = -1.0;
        effVMax = 1.0;
      } else {
        effVMin = Math.min(0, vMin);
        effVMax = Math.max(0, vMax);
      }
    }

    const midY = h / 2;
    const vCenter = (effVMax + effVMin) * 0.5;
    const vHalfSpan = Math.max(1e-5, ((effVMax - effVMin) * 0.5) / 0.68);
    const mapYV = (v) => midY - ((v - vCenter) / vHalfSpan) * (h * 0.5);
    const unmapYV = (yPx) => vCenter + ((midY - yPx) / (h * 0.5)) * vHalfSpan;

    let effIMin = Math.min(0, iMin);
    let effIMax = Math.max(0, iMax);
    const maxAbsI = Math.max(Math.abs(iMin), Math.abs(iMax));
    if (maxAbsI < 1e-11 && iPp < 1e-11) {
      effIMin = -1e-3;
      effIMax = 1e-3;
    }
    const iCenter = (effIMax + effIMin) * 0.5;
    const iHalfSpan = Math.max(1e-12, ((effIMax - effIMin) * 0.5) / 0.62);
    const mapYI = (iVal) => midY - ((iVal - iCenter) / iHalfSpan) * (h * 0.5);

    // Línea de 0V
    const yZero = mapYV(0);
    if (yZero >= 2 && yZero <= h - 2) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, yZero);
      ctx.lineTo(w, yZero);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Indicador visual de Trigger en el analizador ampliado
    this.drawTriggerOverlay(ctx, w, h, mapYV, trigWin, trigWin.isTriggerSource);

    // Curva de Corriente I(t)
    if (!isNodeMonitor) {
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 1.7;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = ((i + baseOffset) / denom) * w;
        const y = mapYI(data[i].i);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Curva de Tensión V(t)
    ctx.save();
    ctx.strokeStyle = '#00ff9d';
    ctx.shadowColor = '#10b981';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < data.length; i++) {
      const x = ((i + baseOffset) / denom) * w;
      const y = mapYV(data[i].v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Etiquetas de escala vertical izquierda
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.textAlign = 'left';
    for (let j = 1; j < rows; j++) {
      const y = (h / rows) * j;
      const vAtRow = unmapYV(y);
      ctx.fillText(f(vAtRow, 'V', 2), 6, y - 3);
    }

    // Formateador con decimales fijos (sin recortar ceros finales) para evitar que los badges cambien de ancho y muevan la barra
    const fFixed = (value, unit = '', decimals = 2) => {
      if (value === undefined || value === null || isNaN(value)) return `0.${'0'.repeat(decimals)} ${unit}`.trim();
      if (!isFinite(value)) return (value > 0 ? '+∞ ' : '-∞ ') + unit;
      const absVal = Math.abs(value);
      if (absVal < 1e-13) return `0.${'0'.repeat(decimals)}` + (unit ? ' ' + unit : '');
      const prefixes = [
        { exp: 9, symbol: 'G' },
        { exp: 6, symbol: 'M' },
        { exp: 3, symbol: 'k' },
        { exp: 0, symbol: '' },
        { exp: -3, symbol: 'm' },
        { exp: -6, symbol: 'μ' },
        { exp: -9, symbol: 'n' },
        { exp: -12, symbol: 'p' }
      ];
      for (let i = 0; i < prefixes.length; i++) {
        const p = prefixes[i];
        const scale = Math.pow(10, p.exp);
        if (absVal >= scale * 0.999 || i === prefixes.length - 1) {
          const scaled = value / scale;
          const dec = Math.abs(scaled) >= 100 ? Math.max(1, decimals - 1) : decimals;
          return `${scaled.toFixed(dec)} ${p.symbol}${unit}`.trim();
        }
      }
      return `${value.toFixed(decimals)} ${unit}`.trim();
    };

    // Dibujar Cursores Interactivos A (T1) y B (T2) para medir Δt (ms), ΔV, ΔI, 1/Δt y Pendiente
    if (this.cursorsEnabled) {
      // Interpolación sub-muestra en la posición exacta del cursor para evitar saltos de ±1 muestra y fijar t1/t2 a la ventana
      const sampleAtCursor = (normCursor) => {
        const fIdx = Math.max(0, Math.min(data.length - 1, normCursor * denom - baseOffset));
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(data.length - 1, i0 + 1);
        const alpha = fIdx - i0;
        const p0 = data[i0];
        const p1 = data[i1];
        return {
          v: p0.v + (p1.v - p0.v) * alpha,
          i: p0.i + (p1.i - p0.i) * alpha
        };
      };

      const ptA = sampleAtCursor(this.cursorA);
      const ptB = sampleAtCursor(this.cursorB);

      const xA = this.cursorA * w;
      const xB = this.cursorB * w;

      // Paso temporal por muestra y tiempos t1, t2 relativos a la ventana visible (no suben con el tiempo total transcurrido)
      const dtSample =
        data.length > 1
          ? Math.max(1e-9, (data[data.length - 1].t - data[0].t) / (data.length - 1))
          : (appState?.solver?.dt || 1 / 2400) * Math.max(1, appState?.solver?.sampleStride || 1);
      const windowDuration = denom * dtSample;
      const t1Rel = this.cursorA * windowDuration;
      const t2Rel = this.cursorB * windowDuration;

      let v1 = ptA.v;
      let v2 = ptB.v;
      let y1 = mapYV(v1);
      let y2 = mapYV(v2);

      if (this.cursorMode === 'free') {
        y1 = this.cursorV1 * h;
        y2 = this.cursorV2 * h;
        v1 = unmapYV(y1);
        v2 = unmapYV(y2);
      }

      const dt = Math.abs(t2Rel - t1Rel);
      const dv = v2 - v1;
      const di = ptB.i - ptA.i;
      const freq = dt > 1e-9 ? 1.0 / dt : 0;
      const slope = dt > 1e-9 ? dv / dt : 0;

      // Franja sombreada entre Cursor A y Cursor B
      ctx.fillStyle = 'rgba(56, 189, 248, 0.055)';
      ctx.fillRect(Math.min(xA, xB), 0, Math.abs(xB - xA), h);

      // Líneas horizontales de nivel V1 y V2
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = this.cursorMode === 'free' ? 1.7 : 1.1;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.beginPath();
      ctx.moveTo(0, y1);
      ctx.lineTo(w, y1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.6)';
      ctx.beginPath();
      ctx.moveTo(0, y2);
      ctx.lineTo(w, y2);
      ctx.stroke();
      ctx.restore();

      // Barra Vertical Cursor A (Celeste #38bdf8)
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(xA, 0);
      ctx.lineTo(xA, h);
      ctx.stroke();

      // Punto de intersección A
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(xA, y1, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Etiqueta superior agarradera [A]
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(xA - 24, 3, 48, 16);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('◀ A ▶', xA, 14);
      ctx.restore();

      // Barra Vertical Cursor B (Ámbar #facc15)
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(xB, 0);
      ctx.lineTo(xB, h);
      ctx.stroke();

      // Punto de intersección B
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(xB, y2, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Etiqueta superior agarradera [B]
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(xB - 24, 3, 48, 16);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('◀ B ▶', xB, 14);
      ctx.restore();

      // Cota visual en vivo entre A y B mostrando Δt y ΔV directamente sobre el gráfico
      if (Math.abs(xB - xA) > 45) {
        const midX = (xA + xB) * 0.5;
        const badgeY = 30;
        const label = `Δt = ${fFixed(dt, 's', 2)}  |  ΔV = ${dv >= 0 ? '+' : ''}${fFixed(dv, 'V', 2)}`;
        ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
        const bw = ctx.measureText(label).width + 16;

        ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(xA, badgeY);
        ctx.lineTo(xB, badgeY);
        ctx.stroke();

        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.fillRect(midX - bw / 2, badgeY - 9, bw, 18);
        ctx.strokeRect(midX - bw / 2, badgeY - 9, bw, 18);

        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.fillText(label, midX, badgeY + 3.5);
      }

      // Actualizar la barra superior de lectura de Deltas en el DOM (t1 y t2 relativos a la ventana, con ancho tabular fijo)
      const elCA = document.getElementById('expStatCA');
      const elCB = document.getElementById('expStatCB');
      const elDt = document.getElementById('expStatDt');
      const elDv = document.getElementById('expStatDv');
      const elDi = document.getElementById('expStatDi');
      const elFreq = document.getElementById('expStatFreq');
      const elSlope = document.getElementById('expStatSlope');

      if (elCA) elCA.textContent = `t₁ = ${fFixed(t1Rel, 's', 2)} · V₁ = ${fFixed(v1, 'V', 2)}`;
      if (elCB) elCB.textContent = `t₂ = ${fFixed(t2Rel, 's', 2)} · V₂ = ${fFixed(v2, 'V', 2)}`;
      if (elDt) elDt.textContent = fFixed(dt, 's', 2);
      if (elDv) elDv.textContent = `${dv >= 0 ? '+' : ''}${fFixed(dv, 'V', 2)}`;
      if (elDi) elDi.textContent = isNodeMonitor ? '—' : `${di >= 0 ? '+' : ''}${fFixed(di, 'A', 2)}`;
      if (elFreq) elFreq.textContent = dt > 1e-9 ? fFixed(freq, 'Hz', 2) : '— Hz';
      if (elSlope) elSlope.textContent = dt > 1e-9 ? `${fFixed(slope, 'V/s', 2)}` : '0.00 V/s';
    }

    ctx.restore();
  }

  updateBadgesUI(stats) {
    if (!this.channelsContainer) return;
    this._frameCnt = ((this._frameCnt || 0) + 1) % 3;
    if (this._frameCnt !== 0 && stats.length > 0) return;

    const f = window.ProtoSim.formatSI;
    this.channelsContainer.innerHTML = stats
      .map(
        (s) => `
      <div class="osc-ch-badge">
        <span class="osc-ch-dot" style="background:${s.color};box-shadow:0 0 6px ${s.color}"></span>
        <strong>${s.label}:</strong>
        <span style="color:#34d399">${f(s.v, 'V')}</span>
        ${!s.isProbe ? `<span style="color:#facc15">${f(s.i, 'A')}</span>` : ''}
        <span style="color:#64748b;font-size:10px">(Vpp: ${f(s.vMax - s.vMin, 'V', 1)})</span>
      </div>
    `
      )
      .join('');
  }
}

window.ProtoSim.Oscilloscope = Oscilloscope;
window.ProtoSim.CHANNEL_COLORS = CHANNEL_COLORS;


