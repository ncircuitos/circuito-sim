class _MixinApp15 { // [B1-WRAP]
  // Calcula parámetros dinámicos dependientes de la topología del circuito (Filtros RC/RL/RLC, Rectificadores, Divisores)
  computeDynamicCircuitMetrics(focusComp = null) {
    const f = window.ProtoSim.formatSI;
    const comps = this.components || [];

    const resistors = comps.filter((c) => c.type === 'resistor' || c.type === 'potentiometer');
    const capacitors = comps.filter((c) => c.type === 'capacitor');
    const inductors = comps.filter((c) => c.type === 'inductor');
    const rectDiodes = comps.filter((c) => c.type === 'diode' || c.type === 'zener');
    const leds = comps.filter((c) => c.type === 'led');
    const acSources = comps.filter((c) => c.type === 'ac_voltage' || c.type === 'pulse_source');
    const dcSources = comps.filter((c) => c.type === 'dc_voltage');

    const getR = (c) => {
      if (!c) return 1000;
      if (c.type === 'potentiometer') return Math.max(1, Number(c.props.totalResistance) || 1000);
      return Math.max(1e-3, Number(c.props.resistance) || 1000);
    };

    // Elegir R, C, L y Fuente prioritarios según el componente seleccionado o los del circuito
    const activeRComp =
      focusComp && (focusComp.type === 'resistor' || focusComp.type === 'potentiometer')
        ? focusComp
        : resistors[0] || null;
    const activeCComp =
      focusComp && focusComp.type === 'capacitor' ? focusComp : capacitors[0] || null;
    const activeLComp =
      focusComp && focusComp.type === 'inductor' ? focusComp : inductors[0] || null;
    const activeACComp =
      focusComp && (focusComp.type === 'ac_voltage' || focusComp.type === 'pulse_source')
        ? focusComp
        : acSources[0] || null;
    const activeDCComp =
      focusComp && focusComp.type === 'dc_voltage' ? focusComp : dcSources[0] || null;

    const R = activeRComp ? getR(activeRComp) : 1000;
    const C = activeCComp ? Math.max(1e-12, Number(activeCComp.props.capacitance) || 10e-6) : 0;
    const L = activeLComp ? Math.max(1e-9, Number(activeLComp.props.inductance) || 10e-3) : 0;
    const freq = activeACComp ? Math.max(0.1, Number(activeACComp.props.frequency) || 60) : 60;
    const vPeakIn = activeACComp
      ? Math.max(0, Number(activeACComp.props.amplitude) || 10)
      : activeDCComp
        ? Math.abs(Number(activeDCComp.props.voltage) || 5)
        : 10;

    // Helper para medir tensión pico a pico real en vivo sobre un componente (ej. capacitor o carga)
    const getLiveVppAndAvg = (targetComp) => {
      if (!targetComp || !this.oscilloscope || !this.oscilloscope.compHistory) return null;
      const hist = this.oscilloscope.compHistory.get(targetComp.id);
      if (!hist || !hist.v || hist.v.length < 15) return null;
      const arr = hist.v;
      const len = arr.length;
      const windowSize = Math.min(len, 180);
      let minV = Infinity;
      let maxV = -Infinity;
      let sumV = 0;
      for (let i = len - windowSize; i < len; i++) {
        const v = arr[i];
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
        sumV += v;
      }
      return {
        vpp: Math.max(0, maxV - minV),
        vAvg: sumV / windowSize,
        vMax: maxV,
        vMin: minV
      };
    };

    // 1) TOPOLOGÍA RECTIFICADOR (Media Onda u Onda Completa, con o sin filtro C)
    if (rectDiodes.length >= 1 && (acSources.length >= 1 || capacitors.length >= 1)) {
      const isFullWave = rectDiodes.length >= 4;
      const diodeDrops = isFullWave ? 1.4 : 0.7;
      const vPeakOut = Math.max(0, vPeakIn - diodeDrops);
      const fRipple = isFullWave ? 2 * freq : freq;

      if (activeCComp && C > 0) {
        const tauDesc = R * C;
        // Ecuación exacta de descarga exponencial del filtro capacitivo: V_r(pp) = V_p * (1 - e^(-1 / (f_r * R * C)))
        const vRippleTheo = vPeakOut * (1 - Math.exp(-1 / Math.max(1e-6, fRipple * R * C)));
        const vDcTheo = Math.max(0, vPeakOut - vRippleTheo / 2);
        const rippleFactorPct =
          vDcTheo > 1e-4 ? ((vRippleTheo / (2 * Math.sqrt(3))) / vDcTheo) * 100 : 0;

        const liveCap = getLiveVppAndAvg(activeCComp) || getLiveVppAndAvg(activeRComp);
        const vRippleLiveStr =
          liveCap && liveCap.vpp > 1e-4 ? f(liveCap.vpp, 'V') : f(vRippleTheo, 'V');

        return {
          title: isFullWave ? 'Rectificador Onda Completa + Filtro' : 'Rectificador Media Onda + Filtro',
          badge: `${activeCComp.name}${activeRComp ? ' · ' + activeRComp.name : ''}`,
          items: [
            {
              id: 'dyn_vripple_theo',
              label: 'Tensión Rizado (Vr pp)',
              value: f(vRippleTheo, 'V'),
              accent: 'accent-amber'
            },
            {
              id: 'dyn_vripple_live',
              label: 'Rizado Medido (ΔVpp)',
              value: vRippleLiveStr,
              accent: 'accent-emerald'
            },
            {
              id: 'dyn_vdc',
              label: 'Tensión Media (Vdc)',
              value: f(liveCap && Math.abs(liveCap.vAvg) > 0.1 ? Math.abs(liveCap.vAvg) : vDcTheo, 'V'),
              accent: ''
            },
            {
              id: 'dyn_rfactor',
              label: 'Factor de Rizado (r%)',
              value: `${rippleFactorPct.toFixed(1)} %`,
              accent: rippleFactorPct < 10 ? 'accent-emerald' : 'accent-rose'
            },
            {
              id: 'dyn_tau_rect',
              label: 'Constante Descarga (τ)',
              value: f(tauDesc, 's'),
              accent: 'accent-purple'
            },
            {
              id: 'dyn_f_ripple',
              label: 'Frec. de Rizado (fr)',
              value: f(fRipple, 'Hz'),
              accent: ''
            }
          ],
          note: `Al subir <b>${activeCComp.name}</b> (${f(C, 'F')})${activeRComp ? ` o <b>${activeRComp.name}</b> (${f(R, 'Ω')})` : ''}, aumenta τ = R·C y disminuye la tensión de rizado.`
        };
      } else {
        // Rectificador sin capacitor de filtro
        const vDcUnfiltered = isFullWave ? (2 * vPeakOut) / Math.PI : vPeakOut / Math.PI;
        const vRmsUnfiltered = isFullWave ? vPeakOut / Math.SQRT2 : vPeakOut / 2;
        return {
          title: isFullWave ? 'Rectificador de Onda Completa' : 'Rectificador de Media Onda',
          badge: `Sin filtro C`,
          items: [
            {
              id: 'dyn_vp_out',
              label: 'Pico Rectificado (Vp)',
              value: f(vPeakOut, 'V'),
              accent: 'accent-emerald'
            },
            {
              id: 'dyn_vdc_unfilt',
              label: 'Tensión Media (Vdc)',
              value: f(vDcUnfiltered, 'V'),
              accent: 'accent-amber'
            },
            {
              id: 'dyn_vrms_unfilt',
              label: 'Tensión Eficaz (Vrms)',
              value: f(vRmsUnfiltered, 'V'),
              accent: ''
            },
            {
              id: 'dyn_f_ripple',
              label: 'Frec. Pulsante (fr)',
              value: f(fRipple, 'Hz'),
              accent: 'accent-purple'
            }
          ],
          note: `Agregá un <b>Capacitor</b> en paralelo con la carga para filtrar el rizado y medir Vr(pp).`
        };
      }
    }

    // 2) TOPOLOGÍA RLC (Resonador / Filtro de 2do Orden)
    if (inductors.length >= 1 && capacitors.length >= 1) {
      const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
      const Z0 = Math.sqrt(L / C);
      const zeta = (R / 2) * Math.sqrt(C / L);
      const Q = zeta > 1e-6 ? 1 / (2 * zeta) : 999;
      const regime =
        zeta < 0.98 ? 'Subamortiguado' : zeta <= 1.02 ? 'Crítico' : 'Sobreamortiguado';
      const xl = 2 * Math.PI * freq * L;
      const xc = 1 / (2 * Math.PI * freq * C);
      const zTot = Math.sqrt(R * R + Math.pow(xl - xc, 2));

      return {
        title: 'Análisis Dinámico Red RLC',
        badge: regime,
        items: [
          {
            id: 'dyn_f0',
            label: 'Frec. Resonancia (f₀)',
            value: f(f0, 'Hz'),
            accent: 'accent-emerald'
          },
          {
            id: 'dyn_q',
            label: 'Factor Calidad (Q)',
            value: Q.toFixed(2),
            accent: 'accent-amber'
          },
          {
            id: 'dyn_zeta',
            label: 'Amortiguamiento (ζ)',
            value: zeta.toFixed(3),
            accent: 'accent-purple'
          },
          {
            id: 'dyn_z0',
            label: 'Impedancia Caract. (Z₀)',
            value: f(Z0, 'Ω'),
            accent: ''
          },
          {
            id: 'dyn_ztot_rlc',
            label: `Impedancia |Z| @ ${f(freq, 'Hz', 0)}`,
            value: f(zTot, 'Ω'),
            accent: ''
          },
          {
            id: 'dyn_tau_rlc',
            label: 'Constante RC (τ)',
            value: f(R * C, 's'),
            accent: ''
          }
        ],
        note: `f₀ = 1/(2π√LC) cambia en vivo al modificar <b>${activeLComp.name}</b> (${f(L, 'H')}) o <b>${activeCComp.name}</b> (${f(C, 'F')}).`
      };
    }

    // 3) TOPOLOGÍA FILTRO PASIVO RC / RED RC (Pasabajos / Pasaaltos / Transitorio RC)
    if (capacitors.length >= 1 && resistors.length >= 1) {
      const tau = R * C;
      const settle5Tau = 5 * tau;
      const fc = 1 / (2 * Math.PI * tau);
      const xc = 1 / (2 * Math.PI * freq * C);
      const zMag = Math.sqrt(R * R + xc * xc);
      // Ganancia en filtro pasabajos a la frecuencia actual de la fuente
      const gainLP = xc / zMag;
      const gainDb = 20 * Math.log10(Math.max(1e-6, gainLP));
      const phaseDeg = -Math.atan(freq / fc) * (180 / Math.PI);

      return {
        title: acSources.length > 0 ? 'Filtro RC / Respuesta en Frecuencia' : 'Red RC / Constante Temporal',
        badge: `${activeRComp.name} · ${activeCComp.name}`,
        items: [
          {
            id: 'dyn_tau',
            label: 'Constante Tau (τ = R·C)',
            value: f(tau, 's'),
            accent: 'accent-amber'
          },
          {
            id: 'dyn_5tau',
            label: 'Establecimiento (5τ)',
            value: f(settle5Tau, 's'),
            accent: 'accent-purple'
          },
          {
            id: 'dyn_fc',
            label: 'Frec. de Corte (fc -3dB)',
            value: f(fc, 'Hz'),
            accent: 'accent-emerald'
          },
          {
            id: 'dyn_xc',
            label: `Reactancia Xc @ ${f(freq, 'Hz', 0)}`,
            value: f(xc, 'Ω'),
            accent: ''
          },
          {
            id: 'dyn_z_rc',
            label: 'Impedancia Total |Z|',
            value: f(zMag, 'Ω'),
            accent: ''
          },
          {
            id: 'dyn_gain_rc',
            label: 'Atenuación / Fase (PB)',
            value: `${gainDb.toFixed(1)} dB (${phaseDeg.toFixed(0)}°)`,
            accent: gainDb < -3 ? 'accent-rose' : 'accent-emerald'
          }
        ],
        note: `Al ajustar <b>${activeCComp.name}</b> (${f(C, 'F')}) o <b>${activeRComp.name}</b> (${f(R, 'Ω')}), se recalculan τ = R·C y fc = 1/(2πRC) en tiempo real.`
      };
    }

    // 4) TOPOLOGÍA RED RL (Inductor + Resistor)
    if (inductors.length >= 1 && resistors.length >= 1) {
      const tauL = L / R;
      const settle5TauL = 5 * tauL;
      const fcL = R / (2 * Math.PI * L);
      const xl = 2 * Math.PI * freq * L;
      const zMagL = Math.sqrt(R * R + xl * xl);

      return {
        title: 'Filtro / Red Inductiva RL',
        badge: `${activeRComp.name} · ${activeLComp.name}`,
        items: [
          {
            id: 'dyn_taul',
            label: 'Constante Tau (τ = L/R)',
            value: f(tauL, 's'),
            accent: 'accent-amber'
          },
          {
            id: 'dyn_5taul',
            label: 'Establecimiento (5τ)',
            value: f(settle5TauL, 's'),
            accent: 'accent-purple'
          },
          {
            id: 'dyn_fcl',
            label: 'Frec. de Corte (fc)',
            value: f(fcL, 'Hz'),
            accent: 'accent-emerald'
          },
          {
            id: 'dyn_xl',
            label: `Reactancia XL @ ${f(freq, 'Hz', 0)}`,
            value: f(xl, 'Ω'),
            accent: ''
          },
          {
            id: 'dyn_z_rl',
            label: 'Impedancia Total |Z|',
            value: f(zMagL, 'Ω'),
            accent: 'span-2'
          }
        ],
        note: `Constante inductiva τ = L/R calculada con <b>${activeLComp.name}</b> (${f(L, 'H')}) y <b>${activeRComp.name}</b> (${f(R, 'Ω')}).`
      };
    }

    // 5) DIVISOR RESISTIVO / RED CON MÚLTIPLES RESISTENCIAS
    if (resistors.length >= 2) {
      const sumR = resistors.reduce((acc, r) => acc + getR(r), 0);
      const invSum = resistors.reduce((acc, r) => acc + 1 / getR(r), 0);
      const reqParallel = invSum > 0 ? 1 / invSum : R;
      const ratioPct = sumR > 0 ? (R / sumR) * 100 : 50;
      const vOutEst = vPeakIn * (R / Math.max(1e-6, sumR));

      return {
        title: 'Red Resistiva / Divisor de Tensión',
        badge: `${resistors.length} resistores`,
        items: [
          {
            id: 'dyn_r_serie',
            label: 'R Equivalente Serie',
            value: f(sumR, 'Ω'),
            accent: 'accent-amber'
          },
          {
            id: 'dyn_r_par',
            label: 'R Equiv. Paralelo',
            value: f(reqParallel, 'Ω'),
            accent: ''
          },
          {
            id: 'dyn_div_ratio',
            label: `Relación (${activeRComp.name}/ΣR)`,
            value: `${ratioPct.toFixed(1)} %`,
            accent: 'accent-purple'
          },
          {
            id: 'dyn_vout_div',
            label: 'Vout Divisor Serie',
            value: f(vOutEst, 'V'),
            accent: 'accent-emerald'
          }
        ],
        note: `Valores calculados sobre <b>${activeRComp.name}</b> (${f(R, 'Ω')}) respecto al total de la red.`
      };
    }

    // 6) CIRCUITO CON LED + RESISTOR LIMITADOR
    if (leds.length >= 1 && resistors.length >= 1) {
      const vf = 2.0;
      const iTeo = Math.max(0, (vPeakIn - vf) / R);
      const rRec20mA = Math.max(10, (vPeakIn - vf) / 0.015);
      return {
        title: 'Polarización de Diodo LED',
        badge: `${leds[0].name} · ${activeRComp.name}`,
        items: [
          {
            id: 'dyn_led_vf',
            label: 'Tensión Umbral (Vf)',
            value: f(vf, 'V'),
            accent: 'accent-amber'
          },
          {
            id: 'dyn_led_i',
            label: 'Corriente Estimada',
            value: f(iTeo, 'A'),
            accent: 'accent-emerald'
          },
          {
            id: 'dyn_led_rrec',
            label: 'R Óptima (~15mA)',
            value: f(rRec20mA, 'Ω'),
            accent: 'accent-purple'
          },
          {
            id: 'dyn_led_r',
            label: `R Actual (${activeRComp.name})`,
            value: f(R, 'Ω'),
            accent: ''
          }
        ],
        note: `Variá <b>${activeRComp.name}</b> para regular el brillo sin superar la corriente máxima del LED (30 mA).`
      };
    }

    return null;
  }

  renderDynamicCircuitMetricsHTML(focusComp = null) {
    const metrics = this.computeDynamicCircuitMetrics(focusComp);
    if (!metrics) return '';

    const itemsHtml = metrics.items
      .map(
        (it) => `
        <div class="dynamic-metric-item ${it.accent === 'span-2' ? 'span-2' : ''}">
          <div class="dynamic-metric-label">${it.label}</div>
          <div class="dynamic-metric-val ${it.accent || ''}" id="${it.id}">${it.value}</div>
        </div>
      `
      )
      .join('');

    return `
      <div class="dynamic-metrics-card" id="dynamicCircuitMetricsCard">
        <div class="dynamic-metrics-header">
          <div class="dynamic-metrics-title">${metrics.title}</div>
          <span class="dynamic-metrics-badge" id="dynamicMetricsBadge">${metrics.badge}</span>
        </div>
        <div class="dynamic-metrics-grid" id="dynamicMetricsGrid">
          ${itemsHtml}
        </div>
        ${metrics.note ? `<div class="dynamic-metrics-note" id="dynamicMetricsNote">${metrics.note}</div>` : ''}
      </div>
    `;
  }

  updateDynamicMetricsDOM(focusComp = null) {
    const card = document.getElementById('dynamicCircuitMetricsCard');
    if (!card) return;
    const metrics = this.computeDynamicCircuitMetrics(focusComp || this.selectedComponent);
    if (!metrics) return;

    const badgeEl = document.getElementById('dynamicMetricsBadge');
    if (badgeEl) badgeEl.textContent = metrics.badge;

    for (const it of metrics.items) {
      const valEl = document.getElementById(it.id);
      if (valEl) {
        valEl.textContent = it.value;
      }
    }

    const noteEl = document.getElementById('dynamicMetricsNote');
    if (noteEl && metrics.note) {
      noteEl.innerHTML = metrics.note;
    }
  }

} // [B1-WRAP]
for (const _k of Object.getOwnPropertyNames(_MixinApp15.prototype)) { if (_k !== 'constructor') Object.defineProperty(ProtoSimApp.prototype, _k, Object.getOwnPropertyDescriptor(_MixinApp15.prototype, _k)); } // [B1-WRAP]
