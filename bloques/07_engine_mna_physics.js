class _MixinSolver07 { // [B1-WRAP]
  computeLdrResistance(p) {
    const light = Math.max(0, Math.min(100, Number(p.lightLevel !== undefined ? p.lightLevel : 60))) / 100;
    const rDark = Math.max(100, Number(p.rDark) || 100000);
    const rLight = Math.max(10, Math.min(rDark, Number(p.rLight) || 400));
    return Math.max(1, rDark * Math.pow(rLight / rDark, light));
  }

  computeNtcResistance(p) {
    const tempC = Number(p.temperature !== undefined ? p.temperature : 25);
    const r25 = Math.max(10, Number(p.r25) || 10000);
    const beta = Math.max(500, Number(p.betaNtc) || 3950);
    const tK = Math.max(200, tempC + 273.15);
    return Math.max(1, r25 * Math.exp(beta * (1 / tK - 1 / 298.15)));
  }

  stepPhysics(components, wires, dt, topo = null) {
    if (components.length === 0) return null;

    const activeTopo = topo || this.getTopology(components, wires);
    if (!activeTopo || activeTopo.numNodes === 0) return null;

    const {
      numNodes,
      stride,
      indexKeyMap,
      compPinNodes,
      compPinEntries,
      wireEndNodes,
      subSegments,
      netLinks,
      groundNodes,
      netGroupsList,
      A,
      staticA,
      baseA,
      V,
      solvedV,
      equiV
    } = activeTopo;

    // Vector de voltajes de nodo V[1..numNodes] inicializado con estado previo
    V[0] = 0;
    for (let i = 1; i <= numNodes; i++) {
      const key = indexKeyMap[i];
      V[i] = this.nodeVoltages.get(key) || 0;
      if (groundNodes.has(i)) V[i] = 0;
    }

    // Detectar si hay semiconductores no lineales o contadores síncronos para decidir número de iteraciones Newton-Raphson
    let hasNonlinear = false;
    let hasCounter = false;
    for (let ci = 0; ci < components.length; ci++) {
      const c = components[ci];
      if (c.burned) continue;
      if (c.type === 'counter_4bit') {
        hasCounter = true;
      }
      if (
        c.type === 'diode' ||
        c.type === 'led' ||
        c.type === 'zener' ||
        c.type === 'diode_bridge' ||
        c.type === 'optocoupler' ||
        c.type === 'voltage_regulator' ||
        c.type === 'npn' ||
        c.type === 'pnp' ||
        c.type === 'nmos' ||
        c.type === 'pmos'
      ) {
        hasNonlinear = true;
      }
    }
    const maxIter = hasNonlinear ? 10 : hasCounter ? 2 : 1;

    const G_WIRE = 100000.0; // 10 uOhm por segmento de cable (conductor ideal)

    // Pre-estampar en baseA una sola vez por sub-paso los cables (staticA) y todos los componentes lineales (invariantes durante las iteraciones de Newton-Raphson)
    baseA.set(staticA);

    const stampBaseConductance = (n1, n2, g) => {
      if (n1 > 0) baseA[n1 * stride + n1] += g;
      if (n2 > 0) baseA[n2 * stride + n2] += g;
      if (n1 > 0 && n2 > 0) {
        baseA[n1 * stride + n2] -= g;
        baseA[n2 * stride + n1] -= g;
      }
    };
    const stampBaseCurrentSource = (n1, n2, cur) => {
      if (n1 > 0) baseA[n1 * stride + (numNodes + 1)] -= cur;
      if (n2 > 0) baseA[n2 * stride + (numNodes + 1)] += cur;
    };
    const stampBaseVoltageNorton = (nPos, nNeg, vSrc, rInt = 0.002) => {
      const g = 1.0 / rInt;
      stampBaseConductance(nPos, nNeg, g);
      stampBaseCurrentSource(nNeg, nPos, vSrc * g);
    };

    const iterComps = [];
    for (let ci = 0; ci < components.length; ci++) {
      const c = components[ci];
      if (c.burned) continue;
      const pm = compPinNodes.get(c.id);
      if (!pm) continue;
      const p = c.props;

      switch (c.type) {
        case 'gnd':
        case 'net_label':
        case 'osc_probe':
          break;
        case 'dc_voltage':
          stampBaseVoltageNorton(pm.pos, pm.neg, Number(p.voltage) || 0, 0.002);
          break;
        case 'ac_voltage': {
          const amp = Number(p.amplitude) || 10;
          const freq = Number(p.frequency) || 60;
          const offset = Number(p.offset) || 0;
          const phase = 2 * Math.PI * freq * this.simTime;
          let wave = 0;
          if (p.waveform === 'square') {
            wave = Math.sin(phase) >= 0 ? 1 : -1;
          } else if (p.waveform === 'triangle') {
            wave = (2 / Math.PI) * Math.asin(Math.sin(phase));
          } else {
            wave = Math.sin(phase);
          }
          const vInst = offset + amp * wave;
          c._lastSourceV = vInst;
          stampBaseVoltageNorton(pm.pos, pm.neg, vInst, 0.005);
          break;
        }
        case 'current_source':
          stampBaseCurrentSource(pm.in, pm.out, Number(p.current) || 0.01);
          break;
        case 'pulse_source': {
          const vLow = Number(p.vLow ?? 0);
          const vHigh = Number(p.vHigh !== undefined ? p.vHigh : 5);
          const freq = Math.max(0.01, Number(p.frequency) || 50);
          const duty = Math.max(0.01, Math.min(0.99, Number(p.dutyCycle !== undefined ? p.dutyCycle : 50) / 100));
          const delaySec = Math.max(0, Number(p.delay || 0)) * 0.001;
          let vInst = vLow;
          if (this.simTime >= delaySec) {
            const period = 1.0 / freq;
            const phase = ((this.simTime - delaySec) % period) / period;
            vInst = phase < duty ? vHigh : vLow;
          }
          c._lastSourceV = vInst;
          stampBaseVoltageNorton(pm.pos, pm.neg, vInst, 0.005);
          break;
        }
        case 'transformer': {
          const a = Math.max(0.01, Number(p.ratio) || 0.5);
          const rW = Math.max(0.005, Number(p.rWinding) || 0.05);
          const gS = 1.0 / rW;
          const gMag = 0.0005;
          const ag = a * gS;
          stampBaseConductance(pm.p1, pm.p2, a * a * gS + gMag);
          stampBaseConductance(pm.s1, pm.s2, gS);
          stampBaseConductance(pm.s2, 0, 1e-7);
          if (pm.p1 > 0 && pm.s1 > 0) {
            baseA[pm.p1 * stride + pm.s1] -= ag;
            baseA[pm.s1 * stride + pm.p1] -= ag;
          }
          if (pm.p1 > 0 && pm.s2 > 0) {
            baseA[pm.p1 * stride + pm.s2] += ag;
            baseA[pm.s2 * stride + pm.p1] += ag;
          }
          if (pm.p2 > 0 && pm.s1 > 0) {
            baseA[pm.p2 * stride + pm.s1] += ag;
            baseA[pm.s1 * stride + pm.p2] += ag;
          }
          if (pm.p2 > 0 && pm.s2 > 0) {
            baseA[pm.p2 * stride + pm.s2] -= ag;
            baseA[pm.s2 * stride + pm.p2] -= ag;
          }
          break;
        }
        case 'resistor':
          stampBaseConductance(pm.a, pm.b, 1.0 / Math.max(0.01, Number(p.resistance) || 220));
          break;
        case 'potentiometer': {
          const rTot = Math.max(1, Number(p.resistance) || 10000);
          const pos = Math.min(0.999, Math.max(0.001, Number(p.position) || 0.5));
          const r1 = Math.max(0.1, rTot * pos);
          const r2 = Math.max(0.1, rTot * (1 - pos));
          stampBaseConductance(pm.a, pm.wiper, 1.0 / r1);
          stampBaseConductance(pm.wiper, pm.b, 1.0 / r2);
          break;
        }
        case 'lamp': {
          const vNom = Math.max(1, Number(p.nominalVoltage) || 12);
          const pNom = Math.max(0.1, Number(p.nominalPower) || 6);
          stampBaseConductance(pm.a, pm.b, pNom / (vNom * vNom));
          break;
        }
        case 'ldr': {
          const rLdr = this.computeLdrResistance(p);
          c._effR = rLdr;
          stampBaseConductance(pm.a, pm.b, 1.0 / rLdr);
          break;
        }
        case 'thermistor': {
          const rNtc = this.computeNtcResistance(p);
          c._effR = rNtc;
          stampBaseConductance(pm.a, pm.b, 1.0 / rNtc);
          break;
        }
        case 'buzzer':
          stampBaseConductance(pm.pos, pm.neg, 1.0 / Math.max(10, Number(p.resistance) || 150));
          break;
        case 'capacitor': {
          const cap = Math.max(1e-12, Number(p.capacitance) || 47e-6);
          const gEq = cap / dt;
          const vPrev = c._capV || 0;
          stampBaseConductance(pm.a, pm.b, gEq);
          stampBaseCurrentSource(pm.b, pm.a, gEq * vPrev);
          break;
        }
        case 'inductor': {
          const ind = Math.max(1e-6, Number(p.inductance) || 0.05);
          const rWinding = 0.05;
          const gEq = 1.0 / (rWinding + ind / dt);
          const iPrev = c._indI || 0;
          const iHist = gEq * (ind / dt) * iPrev;
          stampBaseConductance(pm.a, pm.b, gEq);
          stampBaseCurrentSource(pm.a, pm.b, iHist);
          break;
        }
        case 'switch_spst':
        case 'push_button': {
          const closed = p.closed === true || p.closed === 'true';
          stampBaseConductance(pm.a, pm.b, closed ? 50000.0 : 1e-12);
          break;
        }
        case 'switch_spdt': {
          const pos = Number(p.position) === 1 ? 1 : 0;
          stampBaseConductance(pm.com, pm.b1, pos === 0 ? 50000.0 : 1e-12);
          stampBaseConductance(pm.com, pm.b2, pos === 1 ? 50000.0 : 1e-12);
          break;
        }
        case 'voltmeter':
          stampBaseConductance(pm.pos, pm.neg, 1e-7);
          break;
        case 'ammeter':
          stampBaseConductance(pm.pos, pm.neg, 1000.0);
          break;
        case 'logic_in': {
          const vHigh = Number(p.highVoltage) || 5.0;
          const isHigh = Number(p.state) === 1;
          stampBaseVoltageNorton(pm.out, 0, isHigh ? vHigh : 0.0, 5.0);
          break;
        }
        case 'logic_clock': {
          const vHigh = Number(p.highVoltage) || 5.0;
          const freq = Number(p.frequency) || 5.0;
          const isHigh = Math.sin(2 * Math.PI * freq * this.simTime) >= 0;
          c._clockState = isHigh ? 1 : 0;
          stampBaseVoltageNorton(pm.out, 0, isHigh ? vHigh : 0.0, 5.0);
          break;
        }
        case 'logic_probe':
          stampBaseConductance(pm.in, 0, 1e-6);
          break;
        case 'seven_seg':
          stampBaseConductance(pm.b0, 0, 1e-6);
          stampBaseConductance(pm.b1, 0, 1e-6);
          stampBaseConductance(pm.b2, 0, 1e-6);
          stampBaseConductance(pm.b3, 0, 1e-6);
          break;
        default:
          iterComps.push(c);
          break;
      }
    }

    const stampConductance = (n1, n2, g) => {
      if (n1 > 0) A[n1 * stride + n1] += g;
      if (n2 > 0) A[n2 * stride + n2] += g;
      if (n1 > 0 && n2 > 0) {
        A[n1 * stride + n2] -= g;
        A[n2 * stride + n1] -= g;
      }
    };
    const stampCurrentSource = (n1, n2, cur) => {
      if (n1 > 0) A[n1 * stride + (numNodes + 1)] -= cur;
      if (n2 > 0) A[n2 * stride + (numNodes + 1)] += cur;
    };
    const stampVoltageNorton = (nPos, nNeg, vSrc, rInt = 0.002) => {
      const g = 1.0 / rInt;
      stampConductance(nPos, nNeg, g);
      stampCurrentSource(nNeg, nPos, vSrc * g);
    };

    // 3. Iteración de Newton-Raphson para el sub-paso actual
    for (let iter = 0; iter < maxIter; iter++) {
      // Restaurar la matriz base (cables + elementos lineales) con copia nativa tipada
      A.set(baseA);

      // Estampar únicamente los componentes dependientes de voltaje en cada iteración
      for (let ci = 0; ci < iterComps.length; ci++) {
        const c = iterComps[ci];
        const pm = compPinNodes.get(c.id);
        const p = c.props;

        switch (c.type) {

          case 'diode':
          case 'led': {
            let vf = Number(p.vf) || 0.7;
            if (c.type === 'led') {
              const colorVf = { red: 2.0, yellow: 2.1, green: 2.2, cyan: 2.9, blue: 3.0, white: 3.1 };
              vf = colorVf[p.color] || 2.0;
            }
            const vdRaw = V[pm.anode] - V[pm.cathode];
            const { gEq, iEq } = this.computeDiodeCompanion(vdRaw, vf);
            stampConductance(pm.anode, pm.cathode, gEq);
            stampCurrentSource(pm.anode, pm.cathode, iEq);
            break;
          }

          case 'zener': {
            const vz = Number(p.vz) || 5.1;
            const vdRaw = V[pm.anode] - V[pm.cathode];
            // Rama directa (vf = 0.7V)
            const fwd = this.computeDiodeCompanion(vdRaw, 0.7);
            // Rama inversa Zener (conduce cuando V(cathode) - V(anode) > vz)
            const rev = this.computeDiodeCompanion(-vdRaw, vz);
            const gEq = fwd.gEq + rev.gEq;
            const iEq = fwd.iEq - rev.iEq;
            stampConductance(pm.anode, pm.cathode, gEq);
            stampCurrentSource(pm.anode, pm.cathode, iEq);
            break;
          }

          case 'npn': {
            const beta = Math.max(10, Number(p.beta) || 100);
            const vbe = V[pm.base] - V[pm.emitter];
            const vbc = V[pm.base] - V[pm.collector];
            const vce = V[pm.collector] - V[pm.emitter];

            // Unión Base-Emisor
            const be = this.computeDiodeCompanion(vbe, 0.68);
            stampConductance(pm.base, pm.emitter, be.gEq);
            stampCurrentSource(pm.base, pm.emitter, be.iEq);

            // Unión Base-Colector
            const bc = this.computeDiodeCompanion(vbc, 0.68);
            stampConductance(pm.base, pm.collector, bc.gEq);
            stampCurrentSource(pm.base, pm.collector, bc.iEq);

            // Corriente de base activa
            const ib = Math.max(0, be.id);
            // Modelo de transferencia Colector-Emisor con saturación suave
            const gCeMax = beta * (ib / Math.max(0.15, Math.abs(vce) + 0.1));
            const gCe = Math.min(200.0, Math.max(1e-8, gCeMax));
            stampConductance(pm.collector, pm.emitter, gCe);
            break;
          }

          case 'pnp': {
            const beta = Math.max(10, Number(p.beta) || 100);
            const veb = V[pm.emitter] - V[pm.base];
            const vcb = V[pm.collector] - V[pm.base];
            const vec = V[pm.emitter] - V[pm.collector];

            const eb = this.computeDiodeCompanion(veb, 0.68);
            stampConductance(pm.emitter, pm.base, eb.gEq);
            stampCurrentSource(pm.emitter, pm.base, eb.iEq);

            const cb = this.computeDiodeCompanion(vcb, 0.68);
            stampConductance(pm.collector, pm.base, cb.gEq);
            stampCurrentSource(pm.collector, pm.base, cb.iEq);

            const ib = Math.max(0, eb.id);
            const gEcMax = beta * (ib / Math.max(0.15, Math.abs(vec) + 0.1));
            const gEc = Math.min(200.0, Math.max(1e-8, gEcMax));
            stampConductance(pm.emitter, pm.collector, gEc);
            break;
          }

          case 'nmos': {
            const vth = Number(p.vth) || 2.0;
            const kp = Number(p.kp) || 0.5;
            const vgs = V[pm.gate] - V[pm.source];
            const vds = V[pm.drain] - V[pm.source];

            // Alta impedancia de Gate
            stampConductance(pm.gate, pm.source, 1e-8);

            if (vgs > vth) {
              const vov = vgs - vth;
              // Conductancia canal D-S controlada por tensión de compuerta
              const gDs = Math.min(250.0, kp * vov * 4.0);
              stampConductance(pm.drain, pm.source, gDs);
            } else {
              stampConductance(pm.drain, pm.source, 1e-8);
            }
            // Diodo parásito (Body diode S -> D)
            const bodyD = this.computeDiodeCompanion(-vds, 0.7);
            stampConductance(pm.source, pm.drain, bodyD.gEq);
            stampCurrentSource(pm.source, pm.drain, bodyD.iEq);
            break;
          }

          case 'pmos': {
            const vth = Math.abs(Number(p.vth) || 2.0);
            const kp = Number(p.kp) || 0.5;
            const vsg = (V[pm.source] || 0) - (V[pm.gate] || 0);
            const vsd = (V[pm.source] || 0) - (V[pm.drain] || 0);

            // Alta impedancia de Gate
            stampConductance(pm.source, pm.gate, 1e-8);

            if (vsg > vth) {
              const vov = vsg - vth;
              // Conductancia canal S-D controlada por V_SG > |V_th|
              const gSd = Math.min(250.0, kp * vov * 4.0);
              stampConductance(pm.source, pm.drain, gSd);
            } else {
              stampConductance(pm.source, pm.drain, 1e-8);
            }
            // Diodo parásito (Body diode D -> S)
            const bodyD = this.computeDiodeCompanion(-vsd, 0.7);
            stampConductance(pm.drain, pm.source, bodyD.gEq);
            stampCurrentSource(pm.drain, pm.source, bodyD.iEq);
            break;
          }

          case 'opamp': {
            const vsat = Number(p.vsat) || 15;
            const gain = Number(p.gain) || 10000;
            stampConductance(pm.in_pos, pm.in_neg, 1e-7);
            const vDiffIn = V[pm.in_pos] - V[pm.in_neg];
            const vOutTarget = Math.max(-vsat, Math.min(vsat, vsat * Math.tanh((gain * vDiffIn) / vsat)));
            stampVoltageNorton(pm.out, 0, vOutTarget, 1.0);
            break;
          }

          case 'logic_in': {
            const vHigh = Number(p.highVoltage) || 5.0;
            const isHigh = Number(p.state) === 1;
            stampVoltageNorton(pm.out, 0, isHigh ? vHigh : 0.0, 5.0);
            break;
          }

          case 'logic_clock': {
            const vHigh = Number(p.highVoltage) || 5.0;
            const freq = Number(p.frequency) || 5.0;
            const isHigh = Math.sin(2 * Math.PI * freq * this.simTime) >= 0;
            c._clockState = isHigh ? 1 : 0;
            stampVoltageNorton(pm.out, 0, isHigh ? vHigh : 0.0, 5.0);
            break;
          }

          case 'logic_probe': {
            stampConductance(pm.in, 0, 1e-6);
            break;
          }

          case 'gate_and':
          case 'gate_or':
          case 'gate_not':
          case 'gate_nand':
          case 'gate_xor': {
            const vHigh = Number(p.highVoltage) || 5.0;
            const vth = vHigh * 0.45;
            const a = V[pm.in1] >= vth ? 1 : 0;
            const b = pm.in2 ? (V[pm.in2] >= vth ? 1 : 0) : 0;
            // Impedancia de entrada CMOS + pulldown débil para entradas desconectadas
            stampConductance(pm.in1, 0, 1e-6);
            if (pm.in2) stampConductance(pm.in2, 0, 1e-6);

            let y = 0;
            if (c.type === 'gate_and') y = a & b;
            else if (c.type === 'gate_or') y = a | b;
            else if (c.type === 'gate_not') y = a ? 0 : 1;
            else if (c.type === 'gate_nand') y = (a & b) ? 0 : 1;
            else if (c.type === 'gate_xor') y = a ^ b;

            c._logicOut = y;
            stampVoltageNorton(pm.out, 0, y ? vHigh : 0.0, 10.0);
            break;
          }

          case 'diode_bridge': {
            const vf = Number(p.vf) || 0.7;
            // D1: ac1 -> pos, D2: ac2 -> pos, D3: neg -> ac1, D4: neg -> ac2
            const d1 = this.computeDiodeCompanion(V[pm.ac1] - V[pm.pos], vf);
            stampConductance(pm.ac1, pm.pos, d1.gEq);
            stampCurrentSource(pm.ac1, pm.pos, d1.iEq);

            const d2 = this.computeDiodeCompanion(V[pm.ac2] - V[pm.pos], vf);
            stampConductance(pm.ac2, pm.pos, d2.gEq);
            stampCurrentSource(pm.ac2, pm.pos, d2.iEq);

            const d3 = this.computeDiodeCompanion(V[pm.neg] - V[pm.ac1], vf);
            stampConductance(pm.neg, pm.ac1, d3.gEq);
            stampCurrentSource(pm.neg, pm.ac1, d3.iEq);

            const d4 = this.computeDiodeCompanion(V[pm.neg] - V[pm.ac2], vf);
            stampConductance(pm.neg, pm.ac2, d4.gEq);
            stampCurrentSource(pm.neg, pm.ac2, d4.iEq);
            break;
          }

          case 'voltage_regulator': {
            const vReg = Math.max(1.2, Number(p.regVoltage) || 5.0);
            const vDrop = Math.max(0.2, Number(p.dropout) || 1.5);
            const vGnd = V[pm.gnd] || 0;
            const vInRel = (V[pm.vin] || 0) - vGnd;

            // Consumo de reposo interno entre IN y GND
            stampConductance(pm.vin, pm.gnd, 1.0 / 2500.0);

            c._regActive = vInRel >= vReg + vDrop;
            if (c._regActive) {
              // Regulación activa: fuente de baja impedancia en OUT y transferencia de corriente desde IN
              stampVoltageNorton(pm.vout, pm.gnd, vReg, 0.04);
              const iLoadEst = Math.max(0, (vReg - ((V[pm.vout] || 0) - vGnd)) / 0.04);
              if (iLoadEst > 0) {
                stampCurrentSource(pm.vin, pm.gnd, Math.min(10.0, iLoadEst));
              }
            } else if (vInRel > vDrop) {
              // Región de dropout: el transistor serie conduce con resistencia reducida entre IN y OUT
              stampConductance(pm.vin, pm.vout, 1.0 / 2.0);
            } else {
              stampConductance(pm.vout, pm.gnd, 1e-6);
            }
            break;
          }

          case 'optocoupler': {
            const ctrRatio = Math.max(0.1, (Number(p.ctr) || 100) / 100.0);
            const vdLed = (V[pm.anode] || 0) - (V[pm.cathode] || 0);
            const ledComp = this.computeDiodeCompanion(vdLed, 1.25);
            stampConductance(pm.anode, pm.cathode, ledComp.gEq);
            stampCurrentSource(pm.anode, pm.cathode, ledComp.iEq);

            const ifLed = Math.max(0, ledComp.id);
            const vce = (V[pm.collector] || 0) - (V[pm.emitter] || 0);
            const gCeMax = ctrRatio * (ifLed / Math.max(0.12, Math.abs(vce) + 0.08));
            const gCe = Math.min(120.0, Math.max(1e-8, gCeMax));
            stampConductance(pm.collector, pm.emitter, gCe);
            break;
          }

          case 'relay_spdt': {
            const rCoil = Math.max(10, Number(p.coilResistance) || 100);
            const vPull = Math.max(1.0, Number(p.pullInVoltage) || 5.0);
            stampConductance(pm.coil1, pm.coil2, 1.0 / rCoil);

            if (iter === 0) {
              const vCoil = Math.abs((V[pm.coil1] || 0) - (V[pm.coil2] || 0));
              c._energized = c._energized ? vCoil >= vPull * 0.72 : vCoil >= vPull * 0.94;
            }
            const onG = 50000.0;
            const offG = 1e-12;
            stampConductance(pm.com, pm.no, c._energized ? onG : offG);
            stampConductance(pm.com, pm.nc, c._energized ? offG : onG);
            break;
          }

          case 'ne555': {
            const vGnd = V[pm.gnd] || 0;
            const vPinVcc = (V[pm.vcc] || 0) - vGnd;
            const vSupply = vPinVcc > 1.5 ? vPinVcc : (Number(p.supplyVoltage) || 9.0);

            // Divisor interno 5k-5k-5k (15 kOhm total entre VCC y GND) + alta impedancia en THR y TRIG
            stampConductance(pm.vcc, pm.gnd, 1.0 / 15000.0);
            stampConductance(pm.thr, pm.gnd, 1e-7);
            stampConductance(pm.trig, pm.gnd, 1e-7);

            if (iter === 0) {
              if (c._timerState === undefined) c._timerState = 1;
              const vTrig = (V[pm.trig] || 0) - vGnd;
              const vThr = (V[pm.thr] || 0) - vGnd;
              if (vTrig < vSupply / 3.0) {
                c._timerState = 1;
              } else if (vThr > (2.0 * vSupply) / 3.0) {
                c._timerState = 0;
              }
            }

            // Salida totem-pole OUT referenciada a GND y colector abierto DIS hacia GND
            stampVoltageNorton(pm.out, pm.gnd, c._timerState ? vSupply : 0.0, 12.0);
            stampConductance(pm.dis, pm.gnd, c._timerState ? 1e-8 : 1.0 / 10.0);
            break;
          }

          case 'seven_seg': {
            stampConductance(pm.b0, 0, 1e-6);
            stampConductance(pm.b1, 0, 1e-6);
            stampConductance(pm.b2, 0, 1e-6);
            stampConductance(pm.b3, 0, 1e-6);
            break;
          }

          case 'counter_4bit': {
            const vHigh = Number(p.highVoltage) || 5.0;
            const vth = Number(p.threshold) || vHigh * 0.45;
            stampConductance(pm.clk, 0, 1e-6);
            stampConductance(pm.rst, 0, 1e-6);

            if (c._count === undefined) c._count = 0;
            if (c._prevClk === undefined) {
              c._prevClk = (V[pm.clk] || 0) >= vth ? 1 : 0;
            }
            if (iter === 1 && c._clkStepTime !== this.simTime) {
              c._clkStepTime = this.simTime;
              const clkHigh = (V[pm.clk] || 0) >= vth ? 1 : 0;
              const rstHigh = (V[pm.rst] || 0) >= vth ? 1 : 0;
              if (rstHigh) {
                c._count = 0;
              } else if (clkHigh === 1 && c._prevClk === 0) {
                c._count = (c._count + 1) & 0x0f;
              }
              c._prevClk = clkHigh;
            }

            const cnt = c._count & 0x0f;
            stampVoltageNorton(pm.q0, 0, cnt & 1 ? vHigh : 0.0, 10.0);
            stampVoltageNorton(pm.q1, 0, cnt & 2 ? vHigh : 0.0, 10.0);
            stampVoltageNorton(pm.q2, 0, cnt & 4 ? vHigh : 0.0, 10.0);
            stampVoltageNorton(pm.q3, 0, cnt & 8 ? vHigh : 0.0, 10.0);
            break;
          }
        }
      }

      // Fijar nodos de tierra a 0V exacto en la matriz
      for (const gIdx of groundNodes) {
        for (let col = 1; col <= numNodes + 1; col++) {
          A[gIdx * stride + col] = 0;
        }
        A[gIdx * stride + gIdx] = 1.0;
      }

      // Resolver el sistema lineal A * V = b mediante eliminación Gaussiana con pivoteo parcial
      this.solveLinearSystem(A, numNodes, stride, solvedV);
      let maxDelta = 0;
      for (let i = 1; i <= numNodes; i++) {
        const nextV = isFinite(solvedV[i]) ? solvedV[i] : 0;
        const delta = Math.abs(nextV - V[i]);
        if (delta > maxDelta) maxDelta = delta;
        // Amortiguamiento suave si hay saltos grandes en iteración no lineal
        if (hasNonlinear && iter > 0 && delta > 2.0) {
          V[i] = V[i] + 0.6 * (nextV - V[i]);
        } else {
          V[i] = nextV;
        }
      }
      if (maxDelta < 1e-4 && (!hasCounter || iter >= 1)) break;
    }

    // 4. Actualizar corrientes en sub-segmentos de cables (usando la micro-caída física sobre G_WIRE)
    for (const seg of subSegments) {
      const v1 = V[seg.n1] || 0;
      const v2 = V[seg.n2] || 0;
      seg.current = (v1 - v2) * G_WIRE;
    }

    // 5. Unificar equipotencialmente todos los nodos que pertenecen al mismo cable / red conductora
    // utilizando los grupos precalculados (netGroupsList) en la topología del frame
    this.nodeVoltages.clear();
    for (let gi = 0; gi < netGroupsList.length; gi++) {
      const g = netGroupsList[gi];
      let vEqui = 0;
      if (!g.hasGnd) {
        const pNodes = g.pinNodes;
        if (pNodes.length > 0) {
          let sum = 0;
          for (let k = 0; k < pNodes.length; k++) sum += V[pNodes[k]];
          vEqui = sum / pNodes.length;
        } else {
          const allNodes = g.nodes;
          let sum = 0;
          for (let k = 0; k < allNodes.length; k++) sum += V[allNodes[k]];
          vEqui = sum / allNodes.length;
        }
        if (Math.abs(vEqui) < 1e-11) vEqui = 0;
      }
      const allNodes = g.nodes;
      for (let k = 0; k < allNodes.length; k++) {
        const nIdx = allNodes[k];
        equiV[nIdx] = vEqui;
        this.nodeVoltages.set(indexKeyMap[nIdx], vEqui);
      }
    }

    for (let wi = 0; wi < wires.length; wi++) {
      const w = wires[wi];
      const n1 = wireEndNodes[wi * 2];
      const n2 = wireEndNodes[wi * 2 + 1];
      w.v1 = n1 > 0 ? equiV[n1] : 0;
      w.v2 = n2 > 0 ? equiV[n2] : 0;
      const subs = w._subSegments;
      if (subs && subs.length > 0) {
        let sumI = 0;
        for (let si = 0; si < subs.length; si++) sumI += subs[si].current;
        w.current = sumI / subs.length;
      } else {
        w.current = 0;
      }
    }

    // 6. Actualizar telemetría y estados dinámicos (C, L, Sobrecarga) de cada componente
    let newlyBurned = null;

    for (let ci = 0; ci < components.length; ci++) {
      const c = components[ci];
      const pm = compPinNodes.get(c.id);
      if (!pm) continue;
      const pv = c.pinVoltages || (c.pinVoltages = {});
      const entries = compPinEntries.get(c.id);
      if (entries) {
        for (let pi = 0; pi < entries.length; pi++) {
          const entry = entries[pi];
          pv[entry[0]] = V[entry[1]] || 0;
        }
      }

      if (c.burned) {
        c.current = 0;
        c.power = 0;
        continue;
      }

      const p = c.props;
      switch (c.type) {
        case 'gnd':
          c.vDiff = 0;
          c.current = 0;
          c.power = 0;
          break;

        case 'dc_voltage': {
          const v1 = V[pm.pos];
          const v2 = V[pm.neg];
          const vTarget = Number(p.voltage) || 0;
          c.vDiff = v1 - v2;
          c.current = (vTarget - c.vDiff) / 0.002;
          c.power = c.vDiff * c.current;
          break;
        }

        case 'ac_voltage': {
          const v1 = V[pm.pos];
          const v2 = V[pm.neg];
          const vTarget = c._lastSourceV || 0;
          c.vDiff = v1 - v2;
          c.current = (vTarget - c.vDiff) / 0.005;
          c.power = c.vDiff * c.current;
          break;
        }

        case 'current_source': {
          c.vDiff = V[pm.out] - V[pm.in];
          c.current = Number(p.current) || 0.01;
          c.power = c.vDiff * c.current;
          break;
        }

        case 'pulse_source': {
          const v1 = V[pm.pos];
          const v2 = V[pm.neg];
          const vTarget = c._lastSourceV !== undefined ? c._lastSourceV : (Number(p.vLow) || 0);
          c.vDiff = v1 - v2;
          c.current = (vTarget - c.vDiff) / 0.005;
          c.power = c.vDiff * c.current;
          break;
        }

        case 'transformer': {
          const a = Math.max(0.01, Number(p.ratio) || 0.5);
          const rW = Math.max(0.005, Number(p.rWinding) || 0.05);
          const gS = 1.0 / rW;
          const vPri = (V[pm.p1] || 0) - (V[pm.p2] || 0);
          const vSec = (V[pm.s1] || 0) - (V[pm.s2] || 0);
          const iSecOut = gS * (a * vPri - vSec);
          c._vPri = vPri;
          c._vSec = vSec;
          c._iPri = a * iSecOut + vPri * 0.0005;
          c.vDiff = vSec;
          c.current = iSecOut;
          c.power = Math.abs(iSecOut * iSecOut * rW);
          break;
        }

        case 'resistor': {
          const r = Math.max(0.01, Number(p.resistance) || 220);
          c.vDiff = V[pm.a] - V[pm.b];
          c.current = c.vDiff / r;
          c.power = Math.abs(c.vDiff * c.current);
          break;
        }

        case 'potentiometer': {
          const rTot = Math.max(1, Number(p.resistance) || 10000);
          const pos = Math.min(0.999, Math.max(0.001, Number(p.position) || 0.5));
          const r1 = Math.max(0.1, rTot * pos);
          const r2 = Math.max(0.1, rTot * (1 - pos));
          const i1 = (V[pm.a] - V[pm.wiper]) / r1;
          const i2 = (V[pm.wiper] - V[pm.b]) / r2;
          c.vDiff = V[pm.a] - V[pm.b];
          c.current = (Math.abs(i1) + Math.abs(i2)) * 0.5;
          c.power = i1 * i1 * r1 + i2 * i2 * r2;
          break;
        }

        case 'lamp': {
          const vNom = Math.max(1, Number(p.nominalVoltage) || 12);
          const pNom = Math.max(0.1, Number(p.nominalPower) || 6);
          const rLamp = (vNom * vNom) / pNom;
          c.vDiff = V[pm.a] - V[pm.b];
          c.current = c.vDiff / rLamp;
          c.power = Math.abs(c.vDiff * c.current);
          break;
        }

        case 'ldr': {
          const rLdr = c._effR || this.computeLdrResistance(p);
          c._effR = rLdr;
          c.vDiff = V[pm.a] - V[pm.b];
          c.current = c.vDiff / rLdr;
          c.power = Math.abs(c.vDiff * c.current);
          break;
        }

        case 'thermistor': {
          const rNtc = c._effR || this.computeNtcResistance(p);
          c._effR = rNtc;
          c.vDiff = V[pm.a] - V[pm.b];
          c.current = c.vDiff / rNtc;
          c.power = Math.abs(c.vDiff * c.current);
          break;
        }

        case 'buzzer': {
          const rBz = Math.max(10, Number(p.resistance) || 150);
          c.vDiff = V[pm.pos] - V[pm.neg];
          c.current = c.vDiff / rBz;
          c.power = Math.abs(c.vDiff * c.current);
          c._buzzActive = c.vDiff >= (Number(p.minVoltage) || 3.0);
          break;
        }

        case 'capacitor': {
          const cap = Math.max(1e-12, Number(p.capacitance) || 47e-6);
          const vNew = V[pm.a] - V[pm.b];
          const vPrev = c._capV || 0;
          c.current = (cap / dt) * (vNew - vPrev);
          c._capV = vNew;
          c.vDiff = vNew;
          c.power = Math.abs(vNew * c.current);
          break;
        }

        case 'inductor': {
          const ind = Math.max(1e-6, Number(p.inductance) || 0.05);
          const rWinding = 0.05;
          const gEq = 1.0 / (rWinding + ind / dt);
          const iPrev = c._indI || 0;
          const vNew = V[pm.a] - V[pm.b];
          const iNew = gEq * vNew + gEq * (ind / dt) * iPrev;
          c._indI = iNew;
          c.vDiff = vNew;
          c.current = iNew;
          c.power = Math.abs(vNew * iNew);
          break;
        }

        case 'switch_spst':
        case 'push_button': {
          const closed = p.closed === true || p.closed === 'true';
          c.vDiff = V[pm.a] - V[pm.b];
          c.current = closed ? c.vDiff * 50000.0 : 0;
          c.power = 0;
          break;
        }

        case 'switch_spdt': {
          const pos = Number(p.position) === 1 ? 1 : 0;
          const targetNode = pos === 0 ? pm.b1 : pm.b2;
          c.vDiff = V[pm.com] - V[targetNode];
          c.current = c.vDiff * 50000.0;
          c.power = 0;
          break;
        }

        case 'diode':
        case 'led': {
          let vf = Number(p.vf) || 0.7;
          if (c.type === 'led') {
            const colorVf = { red: 2.0, yellow: 2.1, green: 2.2, cyan: 2.9, blue: 3.0, white: 3.1 };
            vf = colorVf[p.color] || 2.0;
          }
          c.vDiff = V[pm.anode] - V[pm.cathode];
          const comp = this.computeDiodeCompanion(c.vDiff, vf);
          c.current = comp.id;
          c.power = Math.abs(c.vDiff * c.current);
          break;
        }

        case 'zener': {
          const vz = Number(p.vz) || 5.1;
          c.vDiff = V[pm.anode] - V[pm.cathode];
          const fwd = this.computeDiodeCompanion(c.vDiff, 0.7);
          const rev = this.computeDiodeCompanion(-c.vDiff, vz);
          c.current = fwd.id - rev.id;
          c.power = Math.abs(c.vDiff * c.current);
          break;
        }

        case 'npn': {
          const beta = Math.max(10, Number(p.beta) || 100);
          const vbe = V[pm.base] - V[pm.emitter];
          const vce = V[pm.collector] - V[pm.emitter];
          const be = this.computeDiodeCompanion(vbe, 0.68);
          const ib = Math.max(0, be.id);
          const gCeMax = beta * (ib / Math.max(0.15, Math.abs(vce) + 0.1));
          const gCe = Math.min(200.0, Math.max(1e-8, gCeMax));
          const ic = vce * gCe;
          c.vDiff = vce;
          c.current = ic;
          c.power = Math.abs(vce * ic + vbe * ib);
          break;
        }

        case 'pnp': {
          const beta = Math.max(10, Number(p.beta) || 100);
          const veb = V[pm.emitter] - V[pm.base];
          const vec = V[pm.emitter] - V[pm.collector];
          const eb = this.computeDiodeCompanion(veb, 0.68);
          const ib = Math.max(0, eb.id);
          const gEcMax = beta * (ib / Math.max(0.15, Math.abs(vec) + 0.1));
          const gEc = Math.min(200.0, Math.max(1e-8, gEcMax));
          const ic = vec * gEc;
          c.vDiff = vec;
          c.current = ic;
          c.power = Math.abs(vec * ic + veb * ib);
          break;
        }

        case 'nmos': {
          const vth = Number(p.vth) || 2.0;
          const kp = Number(p.kp) || 0.5;
          const vgs = V[pm.gate] - V[pm.source];
          const vds = V[pm.drain] - V[pm.source];
          let id = 0;
          if (vgs > vth) {
            const gDs = Math.min(250.0, kp * (vgs - vth) * 4.0);
            id = vds * gDs;
          }
          c.vDiff = vds;
          c.current = id;
          c.power = Math.abs(vds * id);
          break;
        }

        case 'pmos': {
          const vth = Math.abs(Number(p.vth) || 2.0);
          const kp = Number(p.kp) || 0.5;
          const vsg = (V[pm.source] || 0) - (V[pm.gate] || 0);
          const vsd = (V[pm.source] || 0) - (V[pm.drain] || 0);
          let id = 0;
          if (vsg > vth) {
            const gSd = Math.min(250.0, kp * (vsg - vth) * 4.0);
            id = vsd * gSd;
          }
          const bodyD = this.computeDiodeCompanion(-vsd, 0.7);
          id -= bodyD.id;
          c.vDiff = vsd;
          c.current = id;
          c.power = Math.abs(vsd * id);
          break;
        }

        case 'voltmeter': {
          c.vDiff = V[pm.pos] - V[pm.neg];
          c.current = 0;
          c.power = 0;
          break;
        }

        case 'ammeter': {
          c.vDiff = V[pm.pos] - V[pm.neg];
          c.current = c.vDiff * 1000.0;
          c.power = 0;
          break;
        }

        case 'osc_probe': {
          c.vDiff = V[pm.tip] || 0;
          c.current = 0;
          c.power = 0;
          break;
        }

        case 'net_label': {
          c.vDiff = V[pm.p0] || 0;
          c.current = 0;
          c.power = 0;
          break;
        }

        case 'diode_bridge': {
          const vf = Number(p.vf) || 0.7;
          const d1 = this.computeDiodeCompanion(V[pm.ac1] - V[pm.pos], vf);
          const d2 = this.computeDiodeCompanion(V[pm.ac2] - V[pm.pos], vf);
          c.vDiff = (V[pm.pos] || 0) - (V[pm.neg] || 0);
          c.current = d1.id + d2.id;
          c.power = Math.abs(c.current * vf * 2);
          break;
        }

        case 'voltage_regulator': {
          const vGnd = V[pm.gnd] || 0;
          const vIn = (V[pm.vin] || 0) - vGnd;
          const vOut = (V[pm.vout] || 0) - vGnd;
          const vReg = Math.max(1.2, Number(p.regVoltage) || 5.0);
          const iOut = c._regActive
            ? Math.max(0, (vReg - vOut) / 0.04)
            : Math.max(0, (vIn - vOut) / 2.0);
          c.vDiff = vOut;
          c.current = iOut;
          c.power = Math.max(0, (vIn - vOut) * iOut);
          break;
        }

        case 'optocoupler': {
          const ctrRatio = Math.max(0.1, (Number(p.ctr) || 100) / 100.0);
          const vdLed = (V[pm.anode] || 0) - (V[pm.cathode] || 0);
          const ledComp = this.computeDiodeCompanion(vdLed, 1.25);
          const ifLed = Math.max(0, ledComp.id);
          const vce = (V[pm.collector] || 0) - (V[pm.emitter] || 0);
          const gCeMax = ctrRatio * (ifLed / Math.max(0.12, Math.abs(vce) + 0.08));
          const gCe = Math.min(120.0, Math.max(1e-8, gCeMax));
          const ic = vce * gCe;
          c._ledCurrent = ifLed;
          c.vDiff = vce;
          c.current = ic;
          c.power = Math.abs(vdLed * ifLed + vce * ic);
          break;
        }

        case 'relay_spdt': {
          const rCoil = Math.max(10, Number(p.coilResistance) || 100);
          const vCoil = (V[pm.coil1] || 0) - (V[pm.coil2] || 0);
          c.vDiff = vCoil;
          c.current = vCoil / rCoil;
          c.power = Math.abs(vCoil * c.current);
          break;
        }

        case 'ne555': {
          const vGnd = V[pm.gnd] || 0;
          const vPinVcc = (V[pm.vcc] || 0) - vGnd;
          const vSupply = vPinVcc > 1.5 ? vPinVcc : (Number(p.supplyVoltage) || 9.0);
          const vOut = (V[pm.out] || 0) - vGnd;
          const vTarget = c._timerState ? vSupply : 0;
          c.vDiff = vOut;
          c.current = (vTarget - vOut) / 12.0;
          c.power = Math.abs(vOut * c.current);
          break;
        }

        case 'seven_seg': {
          const vth = Number(p.threshold) || 2.5;
          const b0 = (V[pm.b0] || 0) >= vth ? 1 : 0;
          const b1 = (V[pm.b1] || 0) >= vth ? 1 : 0;
          const b2 = (V[pm.b2] || 0) >= vth ? 1 : 0;
          const b3 = (V[pm.b3] || 0) >= vth ? 1 : 0;
          c._hexDigit = b0 | (b1 << 1) | (b2 << 2) | (b3 << 3);
          c.vDiff = V[pm.b0] || 0;
          c.current = 0;
          c.power = 0;
          break;
        }

        case 'counter_4bit': {
          c.vDiff = V[pm.q0] || 0;
          c.current = 0;
          c.power = 0;
          break;
        }

        default: {
          const firstPin = Object.values(pm)[0];
          c.vDiff = V[firstPin] || 0;
          c.current = c.current || 0;
          c.power = c.power || 0;
          break;
        }
      }

      // Verificar sobrecarga / calentamiento si está activado
      if (this.overloadEnabled && !c.burned) {
        const burned = this.checkOverload(c, dt);
        if (burned && !newlyBurned) {
          newlyBurned = c;
        }
      } else {
        c.heat = Math.max(0, (c.heat || 0) - dt * 2.0);
      }
    }

    return newlyBurned;
  }

  // Modelo exponencial suave + resistencia serie para diodo/LED/Zener
  computeDiodeCompanion(vd, vf = 0.7) {
    const vt = 0.035; // Voltaje térmico efectivo suavizado
    const vKnee = vf - 0.12;
    let id = 0;
    let gEq = 1e-8;

    if (vd < vKnee - 0.3) {
      // Corte inverso
      gEq = 1e-8;
      id = vd * gEq;
    } else if (vd <= vf + 0.15) {
      // Región exponencial Shockley alrededor de la rodilla
      const arg = Math.min(18, (vd - vKnee) / vt);
      const expVal = Math.exp(arg);
      const i0 = 0.0005;
      id = i0 * (expVal - 1);
      gEq = Math.max(1e-8, (i0 / vt) * expVal);
    } else {
      // Conducción fuerte limitada por resistencia serie dinámica (~1.2 Ohm)
      const argMax = (vf + 0.15 - vKnee) / vt;
      const expMax = Math.exp(Math.min(18, argMax));
      const i0 = 0.0005;
      const idAtKnee = i0 * (expMax - 1);
      const gSlope = Math.min(50.0, Math.max(1.2, (i0 / vt) * expMax));
      gEq = gSlope;
      id = idAtKnee + gSlope * (vd - (vf + 0.15));
    }

    const iEq = id - gEq * vd;
    return { id, gEq, iEq };
  }

  checkOverload(c, dt) {
    const p = c.props;
    let overloadRatio = 0;
    let reason = '';

    if (
      c.type === 'resistor' ||
      c.type === 'potentiometer' ||
      c.type === 'ldr' ||
      c.type === 'thermistor' ||
      c.type === 'voltage_regulator' ||
      c.type === 'zener' ||
      c.type === 'npn' ||
      c.type === 'pnp' ||
      c.type === 'nmos' ||
      c.type === 'pmos'
    ) {
      const maxP = Number(p.maxPower) || 0.5;
      if (c.power > maxP) {
        overloadRatio = c.power / maxP;
        reason = `Potencia excesiva: ${window.ProtoSim.formatSI(c.power, 'W')} (Máx: ${window.ProtoSim.formatSI(maxP, 'W')})`;
      }
    } else if (
      c.type === 'led' ||
      c.type === 'diode' ||
      c.type === 'diode_bridge' ||
      c.type === 'optocoupler' ||
      c.type === 'inductor' ||
      c.type === 'dc_voltage'
    ) {
      const maxI = Number(p.maxCurrent) || (c.type === 'led' ? 0.045 : 1.0);
      const absI = Math.abs(c.type === 'optocoupler' ? c._ledCurrent || 0 : c.current);
      if (absI > maxI) {
        overloadRatio = absI / maxI;
        reason = `Corriente excesiva: ${window.ProtoSim.formatSI(absI, 'A')} (Máx: ${window.ProtoSim.formatSI(maxI, 'A')})`;
      }
    } else if (c.type === 'capacitor') {
      const maxV = Number(p.maxVoltage) || 35;
      const absV = Math.abs(c.vDiff);
      if (absV > maxV) {
        overloadRatio = absV / maxV;
        reason = `Sobretensión en dieléctrico: ${window.ProtoSim.formatSI(absV, 'V')} (Máx: ${window.ProtoSim.formatSI(maxV, 'V')})`;
      }
    } else if (c.type === 'lamp') {
      const maxV = (Number(p.nominalVoltage) || 12) * 1.65;
      const absV = Math.abs(c.vDiff);
      if (absV > maxV) {
        overloadRatio = absV / maxV;
        reason = `Filamento fundido por sobretensión: ${window.ProtoSim.formatSI(absV, 'V')}`;
      }
    }

    if (overloadRatio > 1.0) {
      // Calentamiento proporcional al exceso
      const rate = Math.min(25.0, (overloadRatio - 0.85) * 4.5);
      c.heat = (c.heat || 0) + dt * rate;
      if (c.heat >= 1.0) {
        c.heat = 1.0;
        c.burned = true;
        c.burnReason = reason;
        c._burnTimestamp = performance.now();
        return true;
      }
    } else {
      c.heat = Math.max(0, (c.heat || 0) - dt * 1.8);
    }
    return false;
  }

} // [B1-WRAP]
for (const _k of Object.getOwnPropertyNames(_MixinSolver07.prototype)) { if (_k !== 'constructor') Object.defineProperty(CircuitSolver.prototype, _k, Object.getOwnPropertyDescriptor(_MixinSolver07.prototype, _k)); } // [B1-WRAP]
