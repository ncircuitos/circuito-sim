class _MixinApp16 { // [B1-WRAP]
  updateInspector() {
    this.updateRightSidebarVisibility();

    const body = document.getElementById('inspectorBody');
    const titleEl = document.getElementById('inspectorTitle');
    if (!body || !titleEl) return;

    const totalSelected = this.selectedComponents.size + this.selectedWires.size;

    if (totalSelected > 1) {
      titleEl.textContent = `Selección Múltiple (${totalSelected})`;
      const compNames = Array.from(this.selectedComponents)
        .map((c) => c.name)
        .join(', ');
      body.innerHTML = `
        <div class="telemetry-grid">
          <div class="telemetry-box">
            <div class="telemetry-label">Componentes</div>
            <div class="telemetry-value voltage">${this.selectedComponents.size}</div>
          </div>
          <div class="telemetry-box">
            <div class="telemetry-label">Cables</div>
            <div class="telemetry-value current">${this.selectedWires.size}</div>
          </div>
        </div>
        ${
          compNames
            ? `<div class="prop-group" style="font-size:11.5px;color:var(--text-secondary);">
                 <strong style="color:#f8fafc;">Elementos marcados:</strong> ${compNames}
               </div>`
            : ''
        }
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
          <button class="btn btn-danger" id="btnInspDelMulti" style="width:100%;">
            Eliminar Seleccionados (${totalSelected})
          </button>
          <div style="display:flex;gap:6px;">
            <button class="btn" id="btnInspDupMulti" style="flex:1;">Duplicar (${totalSelected})</button>
            <button class="btn" id="btnInspClearSel" style="flex:1;">Desmarcar</button>
          </div>
        </div>
      `;
      document.getElementById('btnInspDelMulti')?.addEventListener('click', () => this.deleteSelected());
      document.getElementById('btnInspDupMulti')?.addEventListener('click', () => this.duplicateSelected());
      document.getElementById('btnInspClearSel')?.addEventListener('click', () => this.clearSelection());
      return;
    }

    if (this.selectedNodeKey) {
      const f = window.ProtoSim.formatSI;
      const v = this.solver.nodeVoltages.get(this.selectedNodeKey) || 0;
      const nodeMonId = `node_${this.selectedNodeKey}`;
      const isPinnedNode = this.pinnedMonitors.includes(nodeMonId);
      titleEl.textContent = `Nodo (${this.selectedNodeKey})`;
      body.innerHTML = `
        <div class="telemetry-grid">
          <div class="telemetry-box" style="grid-column: span 2;">
            <div class="telemetry-label">Tensión del Nodo</div>
            <div class="telemetry-value voltage" id="telNodeV">${f(v, 'V')}</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn ${isPinnedNode ? 'btn-active' : ''}" id="btnPinNodeGraph" style="flex:1;" title="Mantener este gráfico de nodo fijo para ver cómo cambia al accionar llaves o editar otros elementos (Tecla G)">
            ${isPinnedNode ? 'Gráfico Fijado (Quitar)' : 'Fijar para comparar (G)'}
          </button>
        </div>
        <button class="btn btn-danger" id="btnDelNodeInspector" style="width:100%;margin-top:6px;" title="Eliminar este nodo sin borrar los componentes ni cortar el cable continuo (Supr)">
          Eliminar Nodo (Supr)
        </button>
        ${this.renderDynamicCircuitMetricsHTML(null)}
        <div class="prop-group" style="font-size:11.5px;color:var(--text-secondary);">
          <div>• Coordenada de red: <b>(${this.selectedNodeKey})</b></div>
          <div>• Fijá el gráfico (<b>G</b>) para seguir viendo la tensión del nodo mientras abrís o cerrás llaves.</div>
        </div>
      `;
      document.getElementById('btnPinNodeGraph')?.addEventListener('click', () => {
        if (this.pinnedMonitors.includes(nodeMonId)) {
          this.removePinnedMonitor(nodeMonId);
        } else {
          this.addPinnedMonitor(nodeMonId, false);
        }
      });
      document.getElementById('btnDelNodeInspector')?.addEventListener('click', () => {
        this.deleteNode(this.selectedNodeKey);
      });
      return;
    }

    if (!this.selectedComponent && !this.selectedWire) {
      titleEl.textContent = 'Propiedades';
      body.innerHTML =
        this.pinnedMonitors.length > 0
          ? `<div class="pinned-graphs-empty">Seleccioná cualquier elemento, llave o nodo en el circuito para ver y editar sus propiedades mientras observás los gráficos fijados arriba.</div>`
          : '';
      return;
    }

    if (this.selectedWire) {
      const w = this.selectedWire;
      const f = window.ProtoSim.formatSI;
      titleEl.textContent = 'Cable Conductor';
      body.innerHTML = `
        <div class="telemetry-grid">
          <div class="telemetry-box">
            <div class="telemetry-label">Tensión Nodo</div>
            <div class="telemetry-value voltage" id="telWireV">${f(w.v1 || 0, 'V')}</div>
          </div>
          <div class="telemetry-box">
            <div class="telemetry-label">Corriente</div>
            <div class="telemetry-value current" id="telWireI">${f(w.current || 0, 'A')}</div>
          </div>
        </div>
        ${this.renderDynamicCircuitMetricsHTML(null)}
        <button class="btn btn-danger" id="btnDelWireInspector" style="width:100%;margin-top:8px;">Eliminar Cable</button>
      `;
      document.getElementById('btnDelWireInspector').addEventListener('click', () => this.deleteSelected());
      return;
    }

    const comp = this.selectedComponent;
    const def = window.ProtoSim.COMPONENT_LIBRARY[comp.type];
    const f = window.ProtoSim.formatSI;
    const isPinnedRight = this.pinnedMonitors.includes(comp.id);

    titleEl.textContent = `${comp.name} (${def.name})`;

    let html = `
      <div class="telemetry-grid">
        <div class="telemetry-box">
          <div class="telemetry-label">Caída (ΔV)</div>
          <div class="telemetry-value voltage" id="telCompV">${f(comp.vDiff || 0, 'V')}</div>
        </div>
        <div class="telemetry-box">
          <div class="telemetry-label">Corriente (I)</div>
          <div class="telemetry-value current" id="telCompI">${f(comp.current || 0, 'A')}</div>
        </div>
        <div class="telemetry-box">
          <div class="telemetry-label">Potencia (P)</div>
          <div class="telemetry-value power" id="telCompP">${f(comp.power || 0, 'W')}</div>
        </div>
        <div class="telemetry-box">
          <div class="telemetry-label">Estado Térmico</div>
          <div class="telemetry-value ${comp.burned ? 'danger' : ''}" id="telCompStatus">
            ${comp.burned ? 'QUEMADO' : `${Math.round((comp.heat || 0) * 100)}%`}
          </div>
        </div>
      </div>
      ${this.renderDynamicCircuitMetricsHTML(comp)}
    `;

    if (comp.type !== 'gnd') {
      html += `
        <div style="display:flex;gap:6px;">
          <button class="btn ${isPinnedRight ? 'btn-active' : ''}" id="btnAddRightGraph" style="flex:1;" title="Mantener este gráfico fijo para compararlo al seleccionar otro elemento (Tecla G)">
            ${isPinnedRight ? 'Gráfico Fijado (Quitar)' : 'Fijar para comparar (G)'}
          </button>
        </div>
      `;
    }

    if (comp.burned) {
      html += `
        <div class="prop-group" style="border-color:#ef4444;background:rgba(127,29,29,0.25);">
          <div style="color:#fca5a5;font-size:11.5px;"><b>Causa del fallo:</b> ${comp.burnReason}</div>
          <button class="btn btn-primary" id="btnRepairSingle" style="margin-top:4px;">Reparar ${comp.name}</button>
        </div>
      `;
    }

    html += `
      <div class="prop-group">
        <div class="prop-label-row">
          <span>Identificador</span>
          <span class="prop-val-badge">${comp.name}</span>
        </div>
        <input type="text" class="prop-input" id="compNameInput" value="${comp.name}" />
      </div>
    `;

    // Selector de Modelos Comerciales (Presets reales) para semiconductores y amplificadores operacionales
    const COMMERCIAL_MODELS = {
      diode: [
        { id: 'generic', label: 'Genérico (0.7V)', props: { vf: 0.7, maxCurrent: 1.0 } },
        { id: '1N4148', label: '1N4148 (0.72V, 0.3A)', props: { vf: 0.72, maxCurrent: 0.3 } },
        { id: '1N4007', label: '1N4007 (0.7V, 1A)', props: { vf: 0.7, maxCurrent: 1.0 } },
        { id: '1N5819', label: '1N5819 Schottky (0.32V, 1A)', props: { vf: 0.32, maxCurrent: 1.0 } }
      ],
      npn: [
        { id: 'generic', label: 'Genérico (β=100)', props: { beta: 100, maxPower: 0.65 } },
        { id: '2N2222', label: '2N2222 (β=150)', props: { beta: 150, maxPower: 0.65 } },
        { id: 'BC547', label: 'BC547 (β=250)', props: { beta: 250, maxPower: 0.5 } },
        { id: 'TIP31', label: 'TIP31 (β=50, 5W)', props: { beta: 50, maxPower: 5.0 } }
      ],
      pnp: [
        { id: 'generic', label: 'Genérico (β=100)', props: { beta: 100, maxPower: 0.65 } },
        { id: '2N3906', label: '2N3906 (β=150)', props: { beta: 150, maxPower: 0.65 } },
        { id: 'BC557', label: 'BC557 (β=250)', props: { beta: 250, maxPower: 0.5 } },
        { id: 'TIP32', label: 'TIP32 (β=50, 5W)', props: { beta: 50, maxPower: 5.0 } }
      ],
      nmos: [
        { id: 'generic', label: 'Genérico (Vth=2.0V, Kp=0.5)', props: { vth: 2.0, kp: 0.5, maxPower: 5.0 } },
        { id: '2N7000', label: '2N7000 (Vth=2.1V, Kp=0.1)', props: { vth: 2.1, kp: 0.1, maxPower: 0.4 } },
        { id: 'IRFZ44N', label: 'IRFZ44N (Vth=3.0V, Kp=1.2, 15W)', props: { vth: 3.0, kp: 1.2, maxPower: 15.0 } }
      ],
      pmos: [
        { id: 'generic', label: 'Genérico (|Vth|=2.0V, Kp=0.5)', props: { vth: 2.0, kp: 0.5, maxPower: 5.0 } },
        { id: 'BS250', label: 'BS250 (|Vth|=2.2V, Kp=0.1)', props: { vth: 2.2, kp: 0.1, maxPower: 0.5 } },
        { id: 'IRF9540N', label: 'IRF9540N (|Vth|=3.0V, Kp=1.0, 15W)', props: { vth: 3.0, kp: 1.0, maxPower: 15.0 } }
      ],
      opamp: [
        { id: 'generic', label: 'Genérico (gain=10000, ±15V)', props: { gain: 10000, vsat: 15 } },
        { id: 'LM741', label: 'LM741 (gain=100000, vsat=15V)', props: { gain: 100000, vsat: 15 } },
        { id: 'TL071', label: 'TL071 (gain=200000, vsat=15V)', props: { gain: 200000, vsat: 15 } }
      ]
    };

    const modelsForType = COMMERCIAL_MODELS[comp.type];
    if (modelsForType) {
      let currentModelId = comp.props.commercialModel || '';
      if (!currentModelId) {
        const matched = modelsForType.find((m) =>
          Object.entries(m.props).every(([k, v]) => Math.abs((Number(comp.props[k]) || 0) - v) < 1e-4)
        );
        currentModelId = matched ? matched.id : 'custom';
      }
      html += `
        <div class="prop-group">
          <div class="prop-label-row">
            <span>Modelo comercial</span>
            <span class="prop-val-badge">${currentModelId === 'custom' || currentModelId === 'generic' ? 'Estándar' : currentModelId}</span>
          </div>
          <select class="select-input" id="commercialModelSelect" style="width:100%;">
            ${modelsForType
              .map((m) => `<option value="${m.id}" ${currentModelId === m.id ? 'selected' : ''}>${m.label}</option>`)
              .join('')}
            ${currentModelId === 'custom' ? `<option value="custom" selected>Personalizado</option>` : ''}
          </select>
        </div>
      `;
    }

    for (const prop of def.props) {
      const curVal = comp.props[prop.key];
      if (prop.type === 'text') {
        const textPresets = prop.presets
          ? `<div class="prop-unit-btns" style="flex-wrap:wrap;margin-top:4px;">
              ${prop.presets
                .map((pr) => `<button class="unit-btn" data-preset-text-key="${prop.key}" data-preset-text-val="${this.escapeHtml(pr)}">${this.escapeHtml(pr)}</button>`)
                .join('')}
             </div>`
          : '';
        html += `
          <div class="prop-group">
            <div class="prop-label-row"><span>${prop.label}</span></div>
            <input type="text" class="prop-input" data-prop-text="${prop.key}" maxlength="16" value="${this.escapeHtml(curVal ?? '')}" />
            ${textPresets}
          </div>
        `;
        continue;
      }
      if (prop.type === 'select') {
        html += `
          <div class="prop-group">
            <div class="prop-label-row"><span>${prop.label}</span></div>
            <select class="select-input" data-prop-select="${prop.key}" style="width:100%;">
              ${prop.options
                .map((opt) => `<option value="${opt.value}" ${String(curVal) === String(opt.value) ? 'selected' : ''}>${opt.label}</option>`)
                .join('')}
            </select>
          </div>
        `;
      } else {
        const displayVal = prop.unit ? f(curVal, prop.unit) : `${Math.round(curVal * 100)}%`;
        const presetsHtml = prop.presets
          ? `<div class="prop-unit-btns" style="flex-wrap:wrap;margin-top:4px;">
              ${prop.presets
                .map((pr) => `<button class="unit-btn" data-preset-key="${prop.key}" data-preset-val="${pr}">${f(pr, prop.unit, 1)}</button>`)
                .join('')}
             </div>`
          : '';

        let sliderMin = prop.min;
        let sliderMax = prop.max;
        let sliderStep = prop.step;
        let sliderVal = curVal;
        if (prop.log) {
          sliderMin = Math.log10(prop.min);
          sliderMax = Math.log10(prop.max);
          sliderStep = 0.01;
          sliderVal = Math.log10(Math.max(prop.min, curVal));
        }

        html += `
          <div class="prop-group">
            <div class="prop-label-row">
              <span>${prop.label}</span>
              <span class="prop-val-badge" id="badge_${prop.key}">${displayVal}</span>
            </div>
            <input type="range" class="prop-slider"
              data-prop-slider="${prop.key}"
              data-is-log="${prop.log ? '1' : '0'}"
              min="${sliderMin}" max="${sliderMax}" step="${sliderStep}" value="${sliderVal}" />
            <div class="prop-number-row">
              <input type="number" class="prop-input" data-prop-num="${prop.key}" step="any" value="${curVal}" />
              <span style="color:var(--text-muted);font-size:11px;">${prop.unit || ''}</span>
            </div>
            ${presetsHtml}
          </div>
        `;
      }
    }

    html += `
      <div style="display:flex;gap:6px;margin-top:auto;">
        <button class="btn" id="btnInspRotate" style="flex:1;">Rotar (R)</button>
        <button class="btn" id="btnInspDup" style="flex:1;">Duplicar</button>
        <button class="btn btn-danger" id="btnInspDelete">Borrar</button>
      </div>
    `;

    body.innerHTML = html;

    document.getElementById('btnAddRightGraph')?.addEventListener('click', () => {
      if (this.pinnedMonitors.includes(comp.id)) {
        this.removePinnedMonitor(comp.id);
      } else {
        this.addPinnedMonitor(comp.id, false);
      }
    });

    document.getElementById('btnOnlyThisGraph')?.addEventListener('click', () => {
      this.addPinnedMonitor(comp.id, true);
    });

    const nameInput = document.getElementById('compNameInput');
    if (nameInput) {
      nameInput.addEventListener('input', (e) => {
        comp.name = e.target.value || def.prefix;
        this.renderPinnedMonitorsDOM();
        this.renderCircuitFinder();
      });
    }

    const commercialModelSelect = document.getElementById('commercialModelSelect');
    if (commercialModelSelect && modelsForType) {
      commercialModelSelect.addEventListener('change', (e) => {
        const chosen = modelsForType.find((m) => m.id === e.target.value);
        if (chosen) {
          comp.props.commercialModel = chosen.id;
          Object.assign(comp.props, chosen.props);
          this.updateInspector();
          this.updateDynamicMetricsDOM(comp);
        }
      });
    }

    const btnRepairSingle = document.getElementById('btnRepairSingle');
    if (btnRepairSingle) {
      btnRepairSingle.addEventListener('click', () => {
        comp.burned = false;
        comp.heat = 0;
        comp.burnReason = '';
        this.updateBurnBanner();
        this.updateInspector();
      });
    }

    const clearCommercialModel = () => {
      if (comp.props && comp.props.commercialModel) {
        delete comp.props.commercialModel;
      }
      if (commercialModelSelect) {
        if (!commercialModelSelect.querySelector('option[value="custom"]')) {
          const opt = document.createElement('option');
          opt.value = 'custom';
          opt.textContent = 'Personalizado';
          commercialModelSelect.appendChild(opt);
        }
        commercialModelSelect.value = 'custom';
      }
    };

    body.querySelectorAll('[data-prop-select]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const key = sel.dataset.propSelect;
        let val = e.target.value;
        if (val === 'true') val = true;
        else if (val === 'false') val = false;
        else if (!isNaN(Number(val))) val = Number(val);
        comp.props[key] = val;
        clearCommercialModel();
        this.updateDynamicMetricsDOM(comp);
      });
    });

    body.querySelectorAll('[data-prop-slider]').forEach((slider) => {
      slider.addEventListener('input', (e) => {
        const key = slider.dataset.propSlider;
        const isLog = slider.dataset.isLog === '1';
        const propDef = def.props.find((p) => p.key === key);
        let val = parseFloat(e.target.value);
        if (isLog) {
          val = Math.pow(10, val);
          const mag = Math.pow(10, Math.floor(Math.log10(val)) - 1);
          val = Math.round(val / mag) * mag;
        }
        comp.props[key] = val;
        clearCommercialModel();
        const numInput = body.querySelector(`[data-prop-num="${key}"]`);
        if (numInput) numInput.value = Number(val.toPrecision(4));
        const badge = document.getElementById(`badge_${key}`);
        if (badge && propDef) {
          badge.textContent = propDef.unit ? f(val, propDef.unit) : `${Math.round(val * 100)}%`;
        }
        this.updateDynamicMetricsDOM(comp);
      });
    });

    body.querySelectorAll('[data-prop-num]').forEach((numInput) => {
      numInput.addEventListener('change', (e) => {
        const key = numInput.dataset.propNum;
        const propDef = def.props.find((p) => p.key === key);
        const val = parseFloat(e.target.value);
        const minAllowed = propDef && propDef.min !== undefined ? propDef.min : 0;
        if (!isNaN(val) && (propDef && propDef.min !== undefined ? val >= minAllowed : val > 0)) {
          comp.props[key] = val;
          clearCommercialModel();
          const badge = document.getElementById(`badge_${key}`);
          if (badge && propDef) {
            badge.textContent = propDef.unit ? f(val, propDef.unit) : `${Math.round(val * 100)}%`;
          }
          this.updateDynamicMetricsDOM(comp);
        }
      });
    });

    body.querySelectorAll('[data-prop-text]').forEach((input) => {
      input.addEventListener('input', (e) => {
        const clean = e.target.value.replace(/[^\w+\-.]/g, '').slice(0, 16);
        if (clean !== e.target.value) e.target.value = clean;
        comp.props[input.dataset.propText] = clean || 'NET';
      });
    });

    body.querySelectorAll('[data-preset-text-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        comp.props[btn.dataset.presetTextKey] = btn.dataset.presetTextVal;
        this.updateInspector();
      });
    });

    body.querySelectorAll('[data-preset-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.presetKey;
        const val = parseFloat(btn.dataset.presetVal);
        comp.props[key] = val;
        delete comp.props.commercialModel;
        this.updateInspector();
      });
    });

    document.getElementById('btnInspRotate')?.addEventListener('click', () => this.rotateSelectedOrTool());
    document.getElementById('btnInspDup')?.addEventListener('click', () => this.duplicateSelected());
    document.getElementById('btnInspDelete')?.addEventListener('click', () => this.deleteSelected());
  }

  updateLiveTelemetryDOM() {
    const f = window.ProtoSim.formatSI;
    if (this.simTimeLabel) {
      this.simTimeLabel.textContent = `t = ${f(this.solver.simTime, 's', 3)}`;
    }

    if (this.selectedComponent) {
      const c = this.selectedComponent;
      const elV = document.getElementById('telCompV');
      const elI = document.getElementById('telCompI');
      const elP = document.getElementById('telCompP');
      const elS = document.getElementById('telCompStatus');
      if (elV) elV.textContent = f(c.vDiff || 0, 'V');
      if (elI) elI.textContent = f(c.current || 0, 'A');
      if (elP) elP.textContent = f(c.power || 0, 'W');
      if (elS) {
        elS.textContent = c.burned ? 'QUEMADO' : `${Math.round((c.heat || 0) * 100)}%`;
      }
      this.updateDynamicMetricsDOM(c);
    } else if (this.selectedWire) {
      const w = this.selectedWire;
      const elV = document.getElementById('telWireV');
      const elI = document.getElementById('telWireI');
      if (elV) elV.textContent = f(w.v1 || 0, 'V');
      if (elI) elI.textContent = f(w.current || 0, 'A');
      this.updateDynamicMetricsDOM(null);
    } else if (this.selectedNodeKey) {
      const elNodeV = document.getElementById('telNodeV');
      if (elNodeV) {
        const v = this.solver.nodeVoltages.get(this.selectedNodeKey) || 0;
        elNodeV.textContent = f(v, 'V');
      }
      this.updateDynamicMetricsDOM(null);
    }
  }

  exportCircuitJSON() {
    const payload = {
      version: '1.0',
      timestamp: new Date().toISOString(),
      components: this.components.map((c) => ({
        id: c.id,
        type: c.type,
        name: c.name,
        gx: c.gx,
        gy: c.gy,
        rotation: c.rotation,
        props: c.props
      })),
      wires: this.wires.map((w) => ({
        gx1: w.gx1,
        gy1: w.gy1,
        gx2: w.gx2,
        gy2: w.gy2
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'circuito_proto.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  exportCanvasPNG() {
    if (!this.canvas || !this.renderer) return;
    this.renderer.render(this);
    if (typeof this.canvas.toDataURL !== 'function') {
      this.showToast('Captura PNG no disponible en este entorno');
      return null;
    }
    const dataUrl = this.canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'circuito_ncircuitos.png';
    if (typeof a.click === 'function') a.click();
    this.showToast('Captura PNG del esquemático descargada');
    return dataUrl;
  }

  importCircuitJSON(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!this.applyCircuitData(data)) {
          alert('El archivo no contiene un circuito válido.');
        }
      } catch (err) {
        alert('Archivo JSON inválido: ' + err.message);
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  showToast(message, durationMs = 2600) {
    let el = document.getElementById('appToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'appToast';
      el.className = 'app-toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('visible'), durationMs);
  }

  // Acepta el formato de exportación (.json) o el formato compacto de los links compartidos
  normalizeCircuitData(data) {
    if (data && Array.isArray(data.c) && Array.isArray(data.w)) {
      return {
        components: data.c.map((a) => ({
          type: a[0],
          name: a[1],
          gx: a[2],
          gy: a[3],
          rotation: a[4],
          props: a[5] || {}
        })),
        wires: data.w.map((a) => ({ gx1: a[0], gy1: a[1], gx2: a[2], gy2: a[3] }))
      };
    }
    return data;
  }

  // Valida y limpia un circuito externo (archivo o link): solo tipos conocidos, números acotados y textos seguros
  sanitizeCircuitData(data) {
    if (!data || !Array.isArray(data.components) || !Array.isArray(data.wires)) return null;
    const lib = window.ProtoSim.COMPONENT_LIBRARY;
    const cleanText = (s, fallback, maxLen = 24) => {
      const t = String(s ?? '')
        .replace(/[^\w\-+.() /#]/g, '')
        .trim()
        .slice(0, maxLen);
      return t || fallback;
    };
    const toGrid = (v) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.max(-600, Math.min(600, n)) : null;
    };

    let counter = 100;
    const components = [];
    for (const raw of data.components.slice(0, 400)) {
      const def = raw && lib[raw.type];
      if (!def) continue;
      const gx = toGrid(raw.gx);
      const gy = toGrid(raw.gy);
      if (gx === null || gy === null) continue;
      const rot = ((Math.round(Number(raw.rotation) / 90) * 90) % 360 + 360) % 360 || 0;

      const props = {};
      const src = raw.props && typeof raw.props === 'object' ? raw.props : {};
      for (const [key, defVal] of Object.entries(def.defaults || {})) {
        const val = src[key];
        if (val === undefined) {
          props[key] = defVal;
        } else if (typeof defVal === 'number') {
          const n = Number(val);
          props[key] = Number.isFinite(n) ? n : defVal;
        } else if (typeof defVal === 'boolean') {
          props[key] = val === true || val === 'true';
        } else {
          props[key] = cleanText(val, String(defVal), 16);
        }
      }

      counter++;
      components.push({
        id: `comp_${counter}`,
        type: raw.type,
        name: cleanText(raw.name, `${def.prefix}${components.length + 1}`),
        gx,
        gy,
        rotation: rot,
        props,
        pinVoltages: {}
      });
    }

    const wires = [];
    for (const raw of data.wires.slice(0, 1500)) {
      if (!raw) continue;
      const gx1 = toGrid(raw.gx1);
      const gy1 = toGrid(raw.gy1);
      const gx2 = toGrid(raw.gx2);
      const gy2 = toGrid(raw.gy2);
      if ([gx1, gy1, gx2, gy2].some((v) => v === null)) continue;
      if (gx1 === gx2 && gy1 === gy2) continue;
      wires.push({ gx1, gy1, gx2, gy2, current: 0 });
    }

    return { components, wires, idCounter: counter };
  }

  applyCircuitData(rawData) {
    const data = this.sanitizeCircuitData(this.normalizeCircuitData(rawData));
    if (!data || data.components.length === 0) return false;

    this.saveUndoSnapshot();
    this.components = data.components;
    this.wires = data.wires;
    this.idCounter = Math.max(this.idCounter, data.idCounter);
    this.trimWiresThroughComponents();

    this.probedComponents.clear();
    this.pinnedMonitors = [];
    this.selectedComponents.clear();
    this.selectedWires.clear();
    this.selectedComponent = null;
    this.selectedWire = null;
    this.selectedNodeKey = null;
    this.wiringStart = null;
    this.setActiveTool(null);
    this.closeExpandedGraph?.();

    this.solver.resetState(this.components, this.wires);
    this.oscilloscope.clear();
    this.centerCamera();
    this.updateBurnBanner();
    this.renderPinnedMonitorsDOM();
    this.renderCircuitFinder();
    this.updateInspector();
    return true;
  }

  // ---------------- Compartir circuito por link ----------------
  serializeCircuit() {
    return {
      v: 1,
      c: this.components.map((c) => [c.type, c.name, c.gx, c.gy, c.rotation || 0, c.props || {}]),
      w: this.wires.map((w) => [w.gx1, w.gy1, w.gx2, w.gy2])
    };
  }

  bytesToBase64Url(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  base64UrlToBytes(str) {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async encodeCircuitToken() {
    const bytes = new TextEncoder().encode(JSON.stringify(this.serializeCircuit()));
    if (typeof CompressionStream === 'function') {
      try {
        const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        const packed = new Uint8Array(await new Response(stream).arrayBuffer());
        return 'z' + this.bytesToBase64Url(packed);
      } catch (err) {
        /* continuar sin compresión */
      }
    }
    return 'j' + this.bytesToBase64Url(bytes);
  }

  async decodeCircuitToken(token) {
    const kind = token[0];
    let bytes = this.base64UrlToBytes(token.slice(1));
    if (kind === 'z') {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (kind !== 'j') {
      throw new Error('Formato de link desconocido');
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async shareCircuitLink() {
    if (this.components.length === 0) {
      this.showToast('No hay ningún circuito para compartir');
      return;
    }
    try {
      const token = await this.encodeCircuitToken();
      const baseUrl = ((window.location && window.location.href) || 'https://ncircuitos.github.io/circuito-sim/').split('#')[0];
      const url = `${baseUrl}#c=${token}`;
      let copied = false;
      try {
        await navigator.clipboard.writeText(url);
        copied = true;
      } catch (err) {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          copied = document.execCommand('copy');
        } catch (e2) {
          copied = false;
        }
        ta.remove?.();
      }
      if (copied) {
        this.showToast(`Link copiado al portapapeles (${url.length} caracteres)`);
      } else {
        window.prompt('Copiá este link para compartir tu circuito:', url);
      }
    } catch (err) {
      this.showToast('No se pudo generar el link: ' + err.message);
    }
  }

  async loadCircuitFromHash() {
    const hash = (window.location && window.location.hash) || '';
    const match = hash.match(/^#c=([A-Za-z0-9_-]+)$/);
    if (!match) return false;
    try {
      const data = await this.decodeCircuitToken(match[1]);
      if (this.applyCircuitData(data)) {
        this.undoStack = [];
        this.showToast('Circuito cargado desde el link compartido');
        return true;
      }
    } catch (err) {
      this.showToast('El link compartido no es válido');
    }
    return false;
  }

  // ---------------- Tabla de Punto de Operación (.op) ----------------
  buildOperatingPointData() {
    const lib = window.ProtoSim.COMPONENT_LIBRARY;
    const topo = this.solver.buildTopology(this.components, this.wires);
    if (!topo) return null;

    const idxGroup = new Map();
    topo.netGroupsList.forEach((g, gi) => g.nodes.forEach((n) => idxGroup.set(n, gi)));
    const nets = topo.netGroupsList.map((g) => ({
      hasGnd: g.hasGnd,
      voltage: this.solver.nodeVoltages.get(topo.indexKeyMap[g.nodes[0]]) || 0,
      labels: new Set(),
      pins: []
    }));

    for (const c of this.components) {
      const pm = topo.compPinNodes.get(c.id);
      const def = lib[c.type];
      if (!pm || !def) continue;
      for (const p of def.pins) {
        const gi = idxGroup.get(pm[p.id]);
        if (gi === undefined) continue;
        if (c.type === 'net_label') {
          nets[gi].labels.add(String(c.props?.netName || 'NET').toUpperCase());
        } else if (c.type === 'gnd') {
          nets[gi].hasGnd = true;
        } else if (c.type !== 'osc_probe') {
          nets[gi].pins.push(`${c.name}.${p.name}`);
        }
      }
    }

    const visible = nets.filter((n) => n.pins.length > 0 || n.hasGnd);
    visible.sort((a, b) => {
      if (a.hasGnd !== b.hasGnd) return a.hasGnd ? -1 : 1;
      return b.voltage - a.voltage;
    });
    let auto = 0;
    for (const n of visible) {
      const names = Array.from(n.labels);
      if (n.hasGnd && !names.includes('GND')) names.unshift('GND');
      n.name = names.length ? names.join(' = ') : `N${++auto}`;
    }

    const sourceTypes = new Set(['dc_voltage', 'ac_voltage', 'pulse_source', 'current_source']);
    const skipTypes = new Set(['gnd', 'net_label', 'osc_probe']);
    const rows = [];
    let pSources = 0;
    let pDissipated = 0;
    for (const c of this.components) {
      if (skipTypes.has(c.type)) continue;
      const def = lib[c.type];
      const power = c.power || 0;
      if (sourceTypes.has(c.type)) pSources += power;
      else pDissipated += power;
      rows.push({
        name: c.name,
        kind: def?.name || c.type,
        v: c.vDiff || 0,
        i: c.current || 0,
        p: power,
        isSource: sourceTypes.has(c.type),
        burned: Boolean(c.burned)
      });
    }

    return { nets: visible, rows, pSources, pDissipated, time: this.solver.simTime };
  }

  renderOperatingPoint() {
    const body = document.getElementById('opModalBody');
    if (!body) return;
    const f = window.ProtoSim.formatSI;
    const esc = (s) => this.escapeHtml(s);
    const data = this.buildOperatingPointData();
    if (!data || (data.nets.length === 0 && data.rows.length === 0)) {
      body.innerHTML = `<div class="pinned-graphs-empty">Colocá componentes en el lienzo para ver su punto de operación.</div>`;
      return;
    }
    this._opData = data;

    const timeEl = document.getElementById('opModalTime');
    if (timeEl) timeEl.textContent = `Instantánea en t = ${f(data.time, 's', 3)}${this.isRunning ? ' (simulación en curso)' : ' (pausado)'}`;

    const netRows = data.nets
      .map(
        (n) => `
        <tr>
          <td><strong>${esc(n.name)}</strong></td>
          <td class="num">${esc(f(n.voltage, 'V', 3))}</td>
          <td class="pins">${esc(n.pins.join(', ') || '—')}</td>
        </tr>`
      )
      .join('');

    const compRows = data.rows
      .map(
        (r) => `
        <tr class="${r.burned ? 'op-burned' : ''}">
          <td><strong>${esc(r.name)}</strong></td>
          <td class="kind">${esc(r.kind)}</td>
          <td class="num">${esc(f(r.v, 'V', 3))}</td>
          <td class="num">${esc(f(r.i, 'A', 3))}</td>
          <td class="num">${esc(f(r.p, 'W', 3))}</td>
        </tr>`
      )
      .join('');

    body.innerHTML = `
      <div class="op-section-title">Tensiones de nodo (respecto a GND)</div>
      <table class="op-table">
        <thead><tr><th>Nodo</th><th class="num">Tensión</th><th>Terminales conectados</th></tr></thead>
        <tbody>${netRows}</tbody>
      </table>

      <div class="op-section-title">Componentes (tensión, corriente y potencia)</div>
      <table class="op-table">
        <thead><tr><th>Nombre</th><th>Tipo</th><th class="num">V</th><th class="num">I</th><th class="num">P</th></tr></thead>
        <tbody>${compRows}</tbody>
      </table>

      <div class="op-totals">
        <div><span>Potencia entregada por fuentes (valor instantáneo)</span><strong>${esc(f(data.pSources, 'W', 3))}</strong></div>
        <div><span>Potencia disipada en el circuito (valor instantáneo)</span><strong>${esc(f(data.pDissipated, 'W', 3))}</strong></div>
      </div>
    `;
  }

  openOperatingPoint() {
    this.renderOperatingPoint();
    document.getElementById('opModal')?.classList.add('visible');
  }

  closeOperatingPoint() {
    document.getElementById('opModal')?.classList.remove('visible');
  }

  toggleOperatingPoint() {
    const modal = document.getElementById('opModal');
    if (modal?.classList.contains('visible')) this.closeOperatingPoint();
    else this.openOperatingPoint();
  }

  async copyOperatingPointCSV() {
    this.renderOperatingPoint();
    const d = this._opData;
    if (!d) return;
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = ['Nodo,Tension (V),Terminales'];
    for (const n of d.nets) lines.push([q(n.name), n.voltage.toPrecision(6), q(n.pins.join(' '))].join(','));
    lines.push('', 'Componente,Tipo,V (V),I (A),P (W)');
    for (const r of d.rows) {
      lines.push([q(r.name), q(r.kind), r.v.toPrecision(6), r.i.toPrecision(6), r.p.toPrecision(6)].join(','));
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      this.showToast('Tabla copiada en formato CSV');
    } catch (err) {
      window.prompt('Copiá la tabla CSV:', lines.join('\n'));
    }
  }

  initBodeModalEvents() {
    const bodeModal = document.getElementById('bodeModal');
    const closeBtn = document.getElementById('btnCloseBodeModal');
    const recalcBtn = document.getElementById('btnRecalcBode');
    const fMinInput = document.getElementById('bodeFMin');
    const fMaxInput = document.getElementById('bodeFMax');
    const ptsSelect = document.getElementById('bodePtsDec');
    const yAxisSelect = document.getElementById('bodeYAxisMode');
    const bodeCanvas = document.getElementById('bodeCanvas');

    closeBtn?.addEventListener('click', () => this.closeBodeModal());
    bodeModal?.addEventListener('click', (e) => {
      if (e.target === bodeModal) this.closeBodeModal();
    });

    const triggerRecalc = () => {
      const fMin = Math.max(0.01, parseFloat(fMinInput?.value) || 1);
      const fMax = Math.max(fMin * 2, parseFloat(fMaxInput?.value) || 100000);
      const pts = Math.max(5, parseInt(ptsSelect?.value, 10) || 20);
      this.runBodePlotSweep(fMin, fMax, pts);
    };

    recalcBtn?.addEventListener('click', triggerRecalc);
    document.getElementById('btnExportBodeCsv')?.addEventListener('click', () => this.exportBodeCSV());
    fMinInput?.addEventListener('change', triggerRecalc);
    fMaxInput?.addEventListener('change', triggerRecalc);
    ptsSelect?.addEventListener('change', triggerRecalc);
    yAxisSelect?.addEventListener('change', () => {
      const readout = document.getElementById('bodeCursorReadout');
      if (readout && typeof this._bodeHoverX !== 'number') {
        const isLin = yAxisSelect.value === 'linear';
        readout.textContent = isLin
          ? 'Pasá el mouse sobre el gráfico para inspeccionar Frecuencia, Tensión (V) y Fase (°)'
          : 'Pasá el mouse sobre el gráfico para inspeccionar Frecuencia, Magnitud (dB) y Fase (°)';
      }
      this.renderBodePlot();
    });

    if (bodeCanvas) {
      bodeCanvas.addEventListener('mousemove', (e) => {
        const rect = bodeCanvas.getBoundingClientRect();
        this._bodeHoverX = e.clientX - rect.left;
        this._bodeHoverY = e.clientY - rect.top;
        this.renderBodePlot();
      });

      bodeCanvas.addEventListener('mouseleave', () => {
        this._bodeHoverX = null;
        this._bodeHoverY = null;
        const readout = document.getElementById('bodeCursorReadout');
        if (readout) {
          const isLin = document.getElementById('bodeYAxisMode')?.value === 'linear';
          readout.textContent = isLin
            ? 'Pasá el mouse sobre el gráfico para inspeccionar Frecuencia, Tensión (V) y Fase (°)'
            : 'Pasá el mouse sobre el gráfico para inspeccionar Frecuencia, Magnitud (dB) y Fase (°)';
        }
        this.renderBodePlot();
      });
    }
  }

  openBodeModal() {
    const bodeModal = document.getElementById('bodeModal');
    if (!bodeModal) return;
    bodeModal.classList.add('visible');
    requestAnimationFrame(() => {
      this.renderBodePlot();
    });
  }

  closeBodeModal() {
    document.getElementById('bodeModal')?.classList.remove('visible');
  }

  exportBodeCSV() {
    let sweep = this._lastBodeSweep;
    if (!sweep || sweep.length === 0) {
      sweep = this.runBodePlotSweep();
    }
    if (!sweep || sweep.length === 0) {
      this.showToast('No hay datos de Bode AC para exportar');
      return '';
    }
    const probes = sweep.probes || [];
    const freqs = sweep.frequencies || sweep.map((r) => r.freqHz);
    const headers = ['Frecuencia_Hz'];
    for (const p of probes) {
      const safeLbl = String(p.label || p.id || 'CH').replace(/[,;\r\n"]/g, '_');
      headers.push(`${safeLbl}_Magnitud_dB`, `${safeLbl}_Fase_deg`);
    }
    const lines = [headers.join(',')];
    for (let i = 0; i < freqs.length; i++) {
      const cols = [Number(freqs[i]).toPrecision(6)];
      for (const p of probes) {
        const mag = p.magnitudesDb && p.magnitudesDb[i] !== undefined ? Number(p.magnitudesDb[i]).toFixed(4) : '0';
        const ph = p.phasesDeg && p.phasesDeg[i] !== undefined ? Number(p.phasesDeg[i]).toFixed(2) : '0';
        cols.push(mag, ph);
      }
      lines.push(cols.join(','));
    }
    const csvContent = lines.join('\n');
    try {
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bode_ac_ncircuitos.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (_) {
      // Fallback en entornos de prueba sin Blob/URL
    }
    this.showToast('CSV de Diagrama de Bode exportado');
    return csvContent;
  }

  runBodePlotSweep(fMin = null, fMax = null, pointsPerDecade = null) {
    const fMinEl = document.getElementById('bodeFMin');
    const fMaxEl = document.getElementById('bodeFMax');
    const ptsEl = document.getElementById('bodePtsDec');

    const effFMin = fMin !== null ? fMin : Math.max(0.01, parseFloat(fMinEl?.value) || 1);
    const effFMax = fMax !== null ? fMax : Math.max(effFMin * 2, parseFloat(fMaxEl?.value) || 100000);
    const effPts = pointsPerDecade !== null ? pointsPerDecade : Math.max(5, parseInt(ptsEl?.value, 10) || 20);

    if (fMinEl) fMinEl.value = String(effFMin);
    if (fMaxEl) fMaxEl.value = String(effFMax);
    if (ptsEl) ptsEl.value = String(effPts);

    const extraTargets = this.getDisplayedMonitorIds ? this.getDisplayedMonitorIds() : this.pinnedMonitors || [];
    const sweep = this.solver.runACSweep(this.components, this.wires, effFMin, effFMax, effPts, extraTargets);
    this._lastBodeSweep = sweep;

    if (!sweep || sweep.length === 0) {
      console.warn('[Bode Plot AC] No se pudo ejecutar el barrido AC: circuito vacío o sin nodos activos.');
      this.showToast('Agregá una fuente AC y una sonda para correr el Análisis AC');
      return sweep;
    }

    const probes = sweep.probes || [];
    const firstProbe = probes[0];
    console.log(
      `%c=== ANÁLISIS AC (BODE SWEEP): ${effFMin} Hz → ${effFMax} Hz (${effPts} pts/década) ===`,
      'color:#38bdf8;font-weight:bold;font-size:12px;'
    );
    console.log('Fuente de estímulo AC (1∠0° V):', sweep.stimulus || 'Auto');
    for (const p of probes) {
      const fcInfo = p.cutoffHz ? ` | Frecuencia de corte (-3 dB): ${p.cutoffHz.toFixed(2)} Hz` : '';
      console.log(`Sonda / Nodo medido: ${p.label} [Nodo ${p.nodeKey}]${fcInfo}`);
    }
    console.table(sweep);

    // Actualizar encabezados del modal y abrir el Diagrama de Bode interactivo
    const stimBadge = document.getElementById('bodeStimulusBadge');
    if (stimBadge) {
      stimBadge.textContent = `Estímulo AC: ${sweep.stimulus || 'Auto'} (1∠0° V)`;
    }
    const summaryEl = document.getElementById('bodeTraceSummary');
    if (summaryEl) {
      if (probes.length > 0) {
        const desc = probes
          .map((p) => {
            const fcTxt = p.cutoffHz ? ` [fc ≈ ${window.ProtoSim.formatSI(p.cutoffHz, 'Hz', 2)}]` : '';
            return `${p.label} (Nodo ${p.nodeKey})${fcTxt}`;
          })
          .join(' • ');
        summaryEl.textContent = `Trazas: ${desc}`;
      } else {
        summaryEl.textContent = 'Sin sondas activas';
      }
    }

    this.openBodeModal();

    if (firstProbe && firstProbe.cutoffHz) {
      this.showToast(
        `Diagrama de Bode AC • fc (-3dB) ≈ ${window.ProtoSim.formatSI(firstProbe.cutoffHz, 'Hz', 2)}`
      );
    } else {
      this.showToast(`Diagrama de Bode AC (${sweep.length} puntos calculados)`);
    }

    return sweep;
  }

  renderBodePlot() {
    const canvas = document.getElementById('bodeCanvas');
    if (!canvas) return;
    const rect = canvas.parentElement?.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect?.width || 800));
    const height = Math.max(240, Math.floor(rect?.height || 460));

    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    // Fondo oscuro estilo analizador de espectro / Bode
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, width, height);

    const sweep = this._lastBodeSweep;
    const freqs = sweep?.frequencies || [];
    const probes = sweep?.probes || [];

    if (!sweep || freqs.length < 2 || probes.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        'No hay datos de barrido AC para graficar. Colocá una Fuente AC y una Sonda o componente en el circuito.',
        width / 2,
        height / 2
      );
      ctx.restore();
      return;
    }

    // Márgenes del área de trazado
    const padLeft = 66;
    const padRight = 66;
    const padTop = 36;
    const padBottom = 46;
    const plotW = Math.max(100, width - padLeft - padRight);
    const plotH = Math.max(100, height - padTop - padBottom);

    const fMin = freqs[0];
    const fMax = freqs[freqs.length - 1];
    const logMin = Math.log10(fMin);
    const logMax = Math.log10(fMax);
    const logSpan = Math.max(1e-6, logMax - logMin);

    const yAxisMode = document.getElementById('bodeYAxisMode')?.value || 'db';
    const isLinearMode = yAxisMode === 'linear';

    // Determinar rango del eje Y izquierdo: Magnitud (dB) o Tensión Lineal (V)
    let minDbData = 0;
    let maxDbData = 0;
    let maxLinData = 0;
    for (const tr of probes) {
      for (const db of tr.magnitudesDb || []) {
        if (Number.isFinite(db)) {
          if (db < minDbData) minDbData = db;
          if (db > maxDbData) maxDbData = db;
        }
      }
      for (const v of tr.magnitudesLinear || []) {
        if (Number.isFinite(v) && v > maxLinData) {
          maxLinData = v;
        }
      }
    }

    let dbMax = Math.ceil((maxDbData + 4) / 10) * 10;
    let dbMin = Math.floor((minDbData - 4) / 10) * 10;
    if (dbMax < 10) dbMax = 10;
    if (dbMin > -40) dbMin = -40;
    if (dbMin < -100) dbMin = -100;
    if (dbMax - dbMin < 30) dbMin = dbMax - 40;
    const dbSpan = Math.max(10, dbMax - dbMin);

    // Escala para modo Tensión Lineal (V)
    const vMin = 0;
    const rawVMax = maxLinData > 1e-6 ? maxLinData * 1.12 : 1.0;
    let vStep = 0.2;
    if (rawVMax <= 0.12) vStep = 0.02;
    else if (rawVMax <= 0.3) vStep = 0.05;
    else if (rawVMax <= 0.6) vStep = 0.1;
    else if (rawVMax <= 1.5) vStep = 0.2;
    else if (rawVMax <= 3.0) vStep = 0.5;
    else if (rawVMax <= 7.0) vStep = 1.0;
    else if (rawVMax <= 15.0) vStep = 2.0;
    else vStep = Math.ceil(rawVMax / 6);
    const vMax = Math.max(vStep * 2, Math.ceil(rawVMax / vStep) * vStep);
    const vSpan = Math.max(1e-6, vMax - vMin);

    // Determinar rango del eje Y derecho: Fase (grados)
    let minPhData = 0;
    let maxPhData = 0;
    for (const tr of probes) {
      for (const ph of tr.phasesDeg || []) {
        if (Number.isFinite(ph)) {
          if (ph < minPhData) minPhData = ph;
          if (ph > maxPhData) maxPhData = ph;
        }
      }
    }
    const useFullPhase = minPhData < -95 || maxPhData > 95;
    const phMin = useFullPhase ? -180 : -90;
    const phMax = useFullPhase ? 180 : 90;
    const phStep = useFullPhase ? 45 : 30;
    const phSpan = phMax - phMin;

    // Funciones de mapeo a coordenadas de pantalla
    const freqToX = (f) => padLeft + ((Math.log10(Math.max(fMin, f)) - logMin) / logSpan) * plotW;
    const xToFreq = (x) => Math.pow(10, logMin + ((x - padLeft) / plotW) * logSpan);
    const dbToY = (db) => {
      const clamped = Math.max(dbMin, Math.min(dbMax, db));
      return padTop + ((dbMax - clamped) / dbSpan) * plotH;
    };
    const linToY = (v) => {
      const clamped = Math.max(vMin, Math.min(vMax, v));
      return padTop + ((vMax - clamped) / vSpan) * plotH;
    };
    const phaseToY = (deg) => {
      const clamped = Math.max(phMin, Math.min(phMax, deg));
      return padTop + ((phMax - clamped) / phSpan) * plotH;
    };

    const formatFreq = (hz) => {
      if (hz >= 1e6) return `${+(hz / 1e6).toPrecision(3)} MHz`;
      if (hz >= 1e3) return `${+(hz / 1e3).toPrecision(3)} kHz`;
      if (hz >= 1) return `${+hz.toPrecision(3)} Hz`;
      return `${hz.toFixed(2)} Hz`;
    };

    // 1. GRILLA LOGARÍTMICA VERTICAL (Eje X: Frecuencia)
    const startExp = Math.floor(logMin);
    const endExp = Math.ceil(logMax);

    ctx.lineWidth = 1;
    for (let exp = startExp; exp <= endExp; exp++) {
      const baseFreq = Math.pow(10, exp);
      // Líneas secundarias (2..9 * 10^exp)
      for (let m = 2; m <= 9; m++) {
        const subFreq = m * baseFreq;
        if (subFreq < fMin || subFreq > fMax) continue;
        const x = freqToX(subFreq);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.stroke();
      }

      // Línea principal de década (10^exp)
      if (baseFreq >= fMin * 0.999 && baseFreq <= fMax * 1.001) {
        const x = freqToX(baseFreq);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.stroke();

        // Etiqueta de década en el eje X
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '11px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(formatFreq(baseFreq), x, padTop + plotH + 18);
      }
    }

    // 2. GRILLA HORIZONTAL Y EJES Y (Izquierdo: Magnitud dB o Tensión V | Derecho: Fase °)
    if (!isLinearMode) {
      const dbStep = dbSpan <= 50 ? 10 : 20;
      for (let db = dbMin; db <= dbMax + 0.001; db += dbStep) {
        const y = dbToY(db);
        ctx.strokeStyle = Math.abs(db) < 0.01 ? 'rgba(226, 232, 240, 0.28)' : 'rgba(148, 163, 184, 0.12)';
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();

        // Etiqueta eje Y izquierdo (Magnitud dB)
        ctx.fillStyle = '#38bdf8';
        ctx.font = '11px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${db > 0 ? '+' : ''}${Math.round(db)} dB`, padLeft - 8, y + 4);
      }

      // Línea horizontal tenue de referencia en -3 dB (si cae dentro del rango)
      const refDb = (probes[0]?.magnitudesDb?.[0] || 0) - 3.0103;
      if (refDb >= dbMin && refDb <= dbMax) {
        const y3dB = dbToY(refDb);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.beginPath();
        ctx.moveTo(padLeft, y3dB);
        ctx.lineTo(padLeft + plotW, y3dB);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const decimals = vStep < 0.1 ? 2 : vStep < 1 ? 1 : 0;
      for (let v = vMin; v <= vMax + vStep * 0.01; v += vStep) {
        const y = linToY(v);
        ctx.strokeStyle = Math.abs(v) < 1e-6 ? 'rgba(226, 232, 240, 0.28)' : 'rgba(148, 163, 184, 0.12)';
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();

        // Etiqueta eje Y izquierdo (Tensión Lineal V)
        ctx.fillStyle = '#38bdf8';
        ctx.font = '11px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${v.toFixed(decimals)} V`, padLeft - 8, y + 4);
      }

      // Línea horizontal tenue de referencia en Vmax / √2 (0.707 Vmax, punto de -3 dB en tensión lineal)
      const firstLinArr = probes[0]?.magnitudesLinear || [];
      const maxFirstV = firstLinArr.length > 0 ? Math.max(...firstLinArr) : 0;
      const refV = maxFirstV * Math.SQRT1_2;
      if (refV > vMin && refV <= vMax) {
        const yRefV = linToY(refV);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.beginPath();
        ctx.moveTo(padLeft, yRefV);
        ctx.lineTo(padLeft + plotW, yRefV);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Etiquetas eje Y derecho (Fase en grados)
    for (let ph = phMin; ph <= phMax + 0.001; ph += phStep) {
      const y = phaseToY(ph);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${ph > 0 ? '+' : ''}${Math.round(ph)}°`, padLeft + plotW + 8, y + 4);
    }

    // Títulos de los ejes
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Frecuencia (Escala Logarítmica)', padLeft + plotW / 2, height - 8);

    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'left';
    ctx.fillText(
      isLinearMode ? 'Tensión Lineal (V) — Línea Continua' : 'Magnitud (dB) — Línea Continua',
      padLeft,
      padTop - 12
    );

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('Fase (°) — Línea Punteada', padLeft + plotW, padTop - 12);

    // Marco del gráfico
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    // 3. DIBUJAR CURVAS DE PROBETRACES (Magnitud en dB o Tensión en V, y Fase en grados)
    const palette = [
      { mag: '#38bdf8', phase: 'rgba(125, 211, 252, 0.58)' },
      { mag: '#34d399', phase: 'rgba(110, 231, 183, 0.58)' },
      { mag: '#f472b6', phase: 'rgba(249, 168, 212, 0.58)' },
      { mag: '#facc15', phase: 'rgba(253, 224, 71, 0.58)' }
    ];

    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotW, plotH);
    ctx.clip();

    probes.forEach((tr, idx) => {
      const col = palette[idx % palette.length];
      const magsDb = tr.magnitudesDb || [];
      const magsLin = tr.magnitudesLinear || [];
      const phases = tr.phasesDeg || [];

      // Curva de Fase (grados) — punteada y color más apagado
      ctx.save();
      ctx.strokeStyle = col.phase;
      ctx.lineWidth = 1.75;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      for (let i = 0; i < freqs.length; i++) {
        const x = freqToX(freqs[i]);
        const y = phaseToY(phases[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // Curva principal (Magnitud en dB o Tensión Lineal en V) — continua y vibrante
      ctx.save();
      ctx.strokeStyle = col.mag;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < freqs.length; i++) {
        const x = freqToX(freqs[i]);
        const y = isLinearMode ? linToY(magsLin[i]) : dbToY(magsDb[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // Marca y etiqueta en la Frecuencia de Corte (-3 dB / 0.707 Vmax) si existe
      if (tr.cutoffHz && tr.cutoffHz >= fMin && tr.cutoffHz <= fMax) {
        const xc = freqToX(tr.cutoffHz);
        let yc;
        let labelTxt;
        if (isLinearMode) {
          const maxVTrace = Math.max(...magsLin);
          const cutV = maxVTrace * Math.SQRT1_2;
          yc = linToY(cutV);
          labelTxt = `fc = ${formatFreq(tr.cutoffHz)} (${cutV.toFixed(2)} V)`;
        } else {
          const maxDbTrace = Math.max(...magsDb);
          yc = dbToY(maxDbTrace - 3.0103);
          labelTxt = `fc = ${formatFreq(tr.cutoffHz)} (-3 dB)`;
        }

        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(xc, padTop);
        ctx.lineTo(xc, padTop + plotH);
        ctx.stroke();
        ctx.restore();

        // Punto destacado en fc
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(xc, yc, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#050811';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Etiqueta de frecuencia de corte fc
        ctx.font = 'bold 11px "JetBrains Mono", Consolas, monospace';
        const tw = ctx.measureText(labelTxt).width + 12;
        const lx = xc + 8 + tw < padLeft + plotW ? xc + 8 : xc - tw - 8;
        const ly = Math.max(padTop + 18, Math.min(padTop + plotH - 12, yc - 8));

        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
        ctx.lineWidth = 1;
        ctx.fillRect(lx, ly - 13, tw, 20);
        ctx.strokeRect(lx, ly - 13, tw, 20);

        ctx.fillStyle = '#fbbf24';
        ctx.textAlign = 'left';
        ctx.fillText(labelTxt, lx + 6, ly + 1);
      }
    });

    ctx.restore();

    // 4. CURSOR INTERACTIVO Y TOOLTIP EN MOUSEMOVE
    if (
      typeof this._bodeHoverX === 'number' &&
      this._bodeHoverX >= padLeft &&
      this._bodeHoverX <= padLeft + plotW
    ) {
      const hoverFreq = xToFreq(this._bodeHoverX);

      // Buscar el índice más cercano en freqs
      let nearestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < freqs.length; i++) {
        const d = Math.abs(Math.log10(freqs[i]) - Math.log10(hoverFreq));
        if (d < bestDist) {
          bestDist = d;
          nearestIdx = i;
        }
      }

      const snapFreq = freqs[nearestIdx];
      const cx = freqToX(snapFreq);

      // Línea vertical del cursor
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + plotH);
      ctx.stroke();
      ctx.restore();

      const tooltipLines = [`Frecuencia: ${formatFreq(snapFreq)}`];

      probes.forEach((tr, idx) => {
        const col = palette[idx % palette.length];
        const phVal = tr.phasesDeg[nearestIdx];
        const yp = phaseToY(phVal);

        let ym;
        let valText;
        if (isLinearMode) {
          const linVal = tr.magnitudesLinear[nearestIdx];
          ym = linToY(linVal);
          valText = `${linVal.toFixed(3)} V`;
        } else {
          const magVal = tr.magnitudesDb[nearestIdx];
          ym = dbToY(magVal);
          valText = `${magVal >= 0 ? '+' : ''}${magVal.toFixed(2)} dB`;
        }

        // Punto sobre la curva principal (Magnitud dB o Tensión V)
        ctx.fillStyle = col.mag;
        ctx.beginPath();
        ctx.arc(cx, ym, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#050811';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Punto sobre la curva de Fase
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(cx, yp, 3.2, 0, Math.PI * 2);
        ctx.fill();

        tooltipLines.push(
          `${tr.label}: ${valText}  |  ∠ ${phVal >= 0 ? '+' : ''}${phVal.toFixed(1)}°`
        );
      });

      const readout = document.getElementById('bodeCursorReadout');
      if (readout) {
        readout.textContent = tooltipLines.join('   •   ');
      }

      // Dibujar recuadro flotante (tooltip) en el canvas
      ctx.font = '11.5px "JetBrains Mono", Consolas, monospace';
      let maxW = 0;
      for (const line of tooltipLines) {
        const w = ctx.measureText(line).width;
        if (w > maxW) maxW = w;
      }
      const boxW = maxW + 18;
      const boxH = tooltipLines.length * 18 + 10;
      const boxX = cx + 14 + boxW < padLeft + plotW ? cx + 14 : cx - boxW - 14;
      const boxY = Math.max(
        padTop + 8,
        Math.min(padTop + plotH - boxH - 8, (this._bodeHoverY || padTop + 30) - boxH / 2)
      );

      ctx.fillStyle = 'rgba(11, 17, 30, 0.94)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      tooltipLines.forEach((line, i) => {
        ctx.fillStyle = i === 0 ? '#f8fafc' : palette[(i - 1) % palette.length].mag;
        ctx.textAlign = 'left';
        ctx.fillText(line, boxX + 9, boxY + 17 + i * 18);
      });
    }

    ctx.restore();
  }

  loop() {
    if (this.isRunning) {
      const newlyBurned = this.solver.stepFrame(this.components, this.wires, (t) => {
        this.oscilloscope.recordSample(t, this);
      });
      if (newlyBurned) {
        this.updateBurnBanner();
        if (this.selectedComponent === newlyBurned) {
          this.updateInspector();
        }
      }
    }

    this.renderer.render(this);
    this.oscilloscope.render(this);

    this._uiTick = ((this._uiTick || 0) + 1) % 4;
    if (this._uiTick === 0) {
      this.updateLiveTelemetryDOM();
    }

    requestAnimationFrame(this.loop);
  }
}
for (const _k of Object.getOwnPropertyNames(_MixinApp16.prototype)) { if (_k !== 'constructor') Object.defineProperty(ProtoSimApp.prototype, _k, Object.getOwnPropertyDescriptor(_MixinApp16.prototype, _k)); } // [B1-WRAP]

window.addEventListener('DOMContentLoaded', () => {
  window.protoApp = new ProtoSimApp();
});


