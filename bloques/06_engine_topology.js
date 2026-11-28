class CircuitSolver {
  constructor() {
    this.simTime = 0;
    this.timeRate = 0.2; // Velocidad del tiempo: 0.2 s simulados por cada 1 s real (200 ms/s)
    this.dt = 1 / 2400; // ~416 us por sub-paso (8 sub-pasos por frame @ 60fps)
    this.subSteps = 8;
    this.sampleStride = 1; // Cada cuántos sub-pasos físicos se graba muestra en los gráficos (1 = máxima resolución de flancos)
    this.overloadEnabled = true;
    this.nodeVoltages = new Map(); // key "gx,gy" -> voltage
  }

  // Configura con qué velocidad pasa el tiempo (en segundos simulados por segundo real, ej: 0.001 = 1ms/s hasta 5 = 5s/s)
  setTimeRate(simSecPerRealSec) {
    const rate = Math.max(0.0001, Math.min(10, Number(simSecPerRealSec) || 0.2));
    this.timeRate = rate;
    const frameSimTime = rate / 60; // Tiempo que avanza en 1 frame a 60 FPS

    // Elegir cantidad de sub-pasos por frame para mantener estabilidad numérica en MNA
    if (rate <= 0.25) {
      this.subSteps = 8;
    } else if (rate <= 1.0) {
      this.subSteps = 12;
    } else {
      this.subSteps = 20;
    }
    this.dt = frameSimTime / this.subSteps;
  }

  resetState(components, wires) {
    this.simTime = 0;
    this.nodeVoltages.clear();
    for (const c of components) {
      c.vDiff = 0;
      c.current = 0;
      c.power = 0;
      c.heat = 0;
      c.burned = false;
      c.burnReason = '';
      c._capV = 0;
      c._indI = 0;
      c._vd = 0;
      c._vbe = 0;
      c._vbc = 0;
      c._vgs = 0;
      c._vds = 0;
      c._count = 0;
      c._prevClk = 0;
      c._clkStepTime = -1;
      c.pinVoltages = {};
      c.pinCurrents = {};
    }
    for (const w of wires) {
      w.current = 0;
      w.v1 = 0;
      w.v2 = 0;
      w.particleOffset = w.particleOffset || 0;
    }
  }

  repairAll(components) {
    for (const c of components) {
      c.burned = false;
      c.heat = 0;
      c.burnReason = '';
    }
  }

  // Calcula una firma estructural rápida para detectar si cambió la topología (componentes, posiciones, rotaciones, cables o etiquetas de red)
  _computeTopologyKey(components, wires) {
    let h1 = components.length | 0;
    let h2 = wires.length | 0;
    for (let i = 0; i < components.length; i++) {
      const c = components[i];
      const rot = c.rotation || 0;
      h1 = (Math.imul(h1 ^ (c.gx | 0), 16777619) + (c.gy | 0) * 31 + rot) | 0;
      const idStr = String(c.id || '');
      for (let k = 0; k < idStr.length; k++) {
        h1 = (Math.imul(h1, 31) + idStr.charCodeAt(k)) | 0;
      }
      if (c.type === 'net_label') {
        const nn = String(c.props?.netName || 'NET');
        for (let k = 0; k < nn.length; k++) {
          h2 = (Math.imul(h2, 31) + nn.charCodeAt(k)) | 0;
        }
      }
    }
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      h2 = (Math.imul(h2, 16777619) ^ ((w.gx1 | 0) + ((w.gy1 | 0) << 8) + ((w.gx2 | 0) << 16) + ((w.gy2 | 0) << 24))) | 0;
    }
    return `${components.length}:${wires.length}:${h1}:${h2}`;
  }

  getTopology(components, wires) {
    if (components.length === 0) return null;
    const key = this._computeTopologyKey(components, wires);
    if (
      this._cachedTopo &&
      this._cachedTopoKey === key &&
      (wires.length === 0 || wires[0]._subSegments !== undefined)
    ) {
      return this._cachedTopo;
    }
    const topo = this.buildTopology(components, wires);
    this._cachedTopo = topo;
    this._cachedTopoKey = key;
    return topo;
  }

  // Avanza la simulación un frame visual (ejecuta N sub-pasos físicos reutilizando la topología estática)
  stepFrame(components, wires, onSubStep = null) {
    if (components.length === 0) return null;
    const topo = this.getTopology(components, wires);
    if (!topo || topo.numNodes === 0) return null;

    let anyNewBurn = null;
    const stride = Math.max(1, this.sampleStride || 1);
    for (let s = 0; s < this.subSteps; s++) {
      const burnedComp = this.stepPhysics(components, wires, this.dt, topo);
      if (burnedComp && !anyNewBurn) {
        anyNewBurn = burnedComp;
      }
      this.simTime += this.dt;
      if (onSubStep && (s + 1) % stride === 0) {
        onSubStep(this.simTime);
      }
    }
    return anyNewBurn;
  }

  // Subdivide cables si un pin o extremo de otro cable cae en el medio de un segmento (Unión T)
  // y recorta automáticamente tramos de cable que atraviesen internamente el cuerpo de un componente entre sus pines (evitando cortocircuitar componentes apoyados sobre un cable)
  buildEffectiveSegments(components, wires) {
    const pointsOfInterest = new Set();
    const coordList = [];

    const addPt = (gx, gy) => {
      const key = `${gx},${gy}`;
      if (!pointsOfInterest.has(key)) {
        pointsOfInterest.add(key);
        coordList.push({ gx, gy, key });
      }
    };

    // Pares de pines de componentes de 2 terminales (o eje principal) cuyo interior no debe ser puenteado por un cable colineal
    const bodySpans = [];
    for (const c of components) {
      const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
      if (!def) continue;
      const worldPins = def.pins.map((p) => window.ProtoSim.getPinWorldGrid(c, p));
      for (const pos of worldPins) {
        addPt(pos.gx, pos.gy);
      }
      if (worldPins.length === 2 && c.type !== 'voltmeter' && c.type !== 'osc_probe') {
        bodySpans.push({
          x1: worldPins[0].gx,
          y1: worldPins[0].gy,
          x2: worldPins[1].gx,
          y2: worldPins[1].gy
        });
      }
    }

    const isInsideComponentBodySpan = (gx1, gy1, gx2, gy2) => {
      const mx = (gx1 + gx2) * 0.5;
      const my = (gy1 + gy2) * 0.5;
      const sdx = gx2 - gx1;
      const sdy = gy2 - gy1;

      for (const sp of bodySpans) {
        const bdx = sp.x2 - sp.x1;
        const bdy = sp.y2 - sp.y1;
        const bLenSq = bdx * bdx + bdy * bdy;
        if (bLenSq === 0) continue;

        // Verificar que el sub-segmento sea paralelo/colineal al eje entre los 2 pines del componente
        const crossDir = sdx * bdy - sdy * bdx;
        if (Math.abs(crossDir) > 1e-6) continue;

        const crossPt = (mx - sp.x1) * bdy - (my - sp.y1) * bdx;
        if (Math.abs(crossPt) > 1e-6) continue;

        const dot = (mx - sp.x1) * bdx + (my - sp.y1) * bdy;
        const t = dot / bLenSq;
        if (t > 0.001 && t < 0.999) {
          return true;
        }
      }
      return false;
    };

    for (const w of wires) {
      addPt(w.gx1, w.gy1);
      addPt(w.gx2, w.gy2);
    }

    const subSegments = [];
    for (const w of wires) {
      const dx = w.gx2 - w.gx1;
      const dy = w.gy2 - w.gy1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) continue;

      // Buscar puntos que caen exactamente sobre el segmento w
      const splits = [{ t: 0, gx: w.gx1, gy: w.gy1 }, { t: 1, gx: w.gx2, gy: w.gy2 }];
      for (const pt of coordList) {
        if ((pt.gx === w.gx1 && pt.gy === w.gy1) || (pt.gx === w.gx2 && pt.gy === w.gy2)) continue;
        // Producto cruzado para colinealidad
        const cross = (pt.gx - w.gx1) * dy - (pt.gy - w.gy1) * dx;
        if (Math.abs(cross) < 1e-6) {
          const dot = (pt.gx - w.gx1) * dx + (pt.gy - w.gy1) * dy;
          const t = dot / lenSq;
          if (t > 0.001 && t < 0.999) {
            splits.push({ t, gx: pt.gx, gy: pt.gy });
          }
        }
      }

      splits.sort((a, b) => a.t - b.t);
      w._subSegments = [];
      for (let i = 0; i < splits.length - 1; i++) {
        const sx1 = splits[i].gx;
        const sy1 = splits[i].gy;
        const sx2 = splits[i + 1].gx;
        const sy2 = splits[i + 1].gy;
        if (sx1 === sx2 && sy1 === sy2) continue;

        // Si este sub-segmento pasa por adentro de un componente puenteando sus 2 terminales, omitirlo
        if (isInsideComponentBodySpan(sx1, sy1, sx2, sy2)) {
          continue;
        }

        const seg = {
          k1: `${sx1},${sy1}`,
          k2: `${sx2},${sy2}`,
          current: 0
        };
        subSegments.push(seg);
        w._subSegments.push(seg);
      }
    }

    return subSegments;
  }

  // Construye una única vez por frame el grafo de nodos, sub-segmentos, grupos equipotenciales (Union-Find) y buffers tipados
  buildTopology(components, wires) {
    if (components.length === 0) return null;

    // 1. Mapear todos los nodos de grilla activos
    const nodeIndexMap = new Map(); // "gx,gy" -> index (1..N)
    const indexKeyMap = [null]; // 1-based

    const getOrAddNode = (key) => {
      if (!nodeIndexMap.has(key)) {
        const idx = indexKeyMap.length;
        nodeIndexMap.set(key, idx);
        indexKeyMap.push(key);
      }
      return nodeIndexMap.get(key);
    };

    // Registrar pines de componentes
    const compPinNodes = new Map(); // comp.id -> { pinId: nodeIdx }
    for (const c of components) {
      const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
      if (!def) continue;
      const pinMap = {};
      for (const p of def.pins) {
        const pos = window.ProtoSim.getPinWorldGrid(c, p);
        const key = `${pos.gx},${pos.gy}`;
        pinMap[p.id] = getOrAddNode(key);
      }
      compPinNodes.set(c.id, pinMap);
    }

    // Registrar cables (y subdivisiones en uniones T)
    const subSegments = this.buildEffectiveSegments(components, wires);
    for (const seg of subSegments) {
      seg.n1 = getOrAddNode(seg.k1);
      seg.n2 = getOrAddNode(seg.k2);
    }

    const numNodes = indexKeyMap.length - 1;
    if (numNodes === 0) return null;

    // 2. Identificar nodos de Tierra (GND = 0V) y agrupar Etiquetas de Red (Net Labels)
    const groundNodes = new Set();
    const netLabelGroups = new Map(); // netName -> [nodeIdx, ...]

    for (const c of components) {
      const pm = compPinNodes.get(c.id);
      if (!pm) continue;
      if (c.type === 'gnd' && pm.p0) {
        groundNodes.add(pm.p0);
      } else if (c.type === 'net_label' && pm.p0) {
        const netName = String(c.props?.netName || 'NET').trim().toUpperCase();
        if (netName === 'GND' || netName === '0V') {
          groundNodes.add(pm.p0);
        } else if (netName) {
          let list = netLabelGroups.get(netName);
          if (!list) {
            list = [];
            netLabelGroups.set(netName, list);
          }
          list.push(pm.p0);
        }
      }
    }

    // Puentes virtuales entre Etiquetas de Red que comparten el mismo nombre
    const netLinks = [];
    for (const nodes of netLabelGroups.values()) {
      if (nodes.length > 1) {
        const first = nodes[0];
        for (let k = 1; k < nodes.length; k++) {
          if (nodes[k] !== first) {
            netLinks.push({ n1: first, n2: nodes[k] });
          }
        }
      }
    }

    // Si el usuario no colocó un bloque GND explícito, tomar como referencia 0V el borne negativo de la primera fuente
    if (groundNodes.size === 0) {
      for (const c of components) {
        const pm = compPinNodes.get(c.id);
        if (!pm) continue;
        if (c.type === 'dc_voltage' || c.type === 'ac_voltage' || c.type === 'pulse_source') {
          groundNodes.add(pm.neg);
          break;
        } else if (c.type === 'current_source') {
          groundNodes.add(pm.in);
          break;
        }
      }
    }

    // 3. Precalcular grupos equipotenciales (Union-Find) de la red de cables y Etiquetas de Red
    const ufParent = new Int32Array(numNodes + 1);
    for (let i = 1; i <= numNodes; i++) ufParent[i] = i;
    const ufFind = (i) => {
      let root = i;
      while (ufParent[root] !== root) root = ufParent[root];
      let curr = i;
      while (curr !== root) {
        const nxt = ufParent[curr];
        ufParent[curr] = root;
        curr = nxt;
      }
      return root;
    };
    const ufUnion = (a, b) => {
      const ra = ufFind(a);
      const rb = ufFind(b);
      if (ra !== rb) ufParent[rb] = ra;
    };

    for (const seg of subSegments) {
      if (seg.n1 && seg.n2) {
        ufUnion(seg.n1, seg.n2);
      }
    }
    for (const link of netLinks) {
      ufUnion(link.n1, link.n2);
    }

    const gndNodeSet = new Set(groundNodes);
    const pinNodeSet = new Set();
    for (const c of components) {
      const pm = compPinNodes.get(c.id);
      if (!pm) continue;
      if (c.type === 'gnd' && pm.p0) {
        gndNodeSet.add(pm.p0);
      } else if (c.type !== 'net_label') {
        for (const nIdx of Object.values(pm)) {
          if (nIdx) pinNodeSet.add(nIdx);
        }
      }
    }

    const netGroupsMap = new Map();
    for (let i = 1; i <= numNodes; i++) {
      const r = ufFind(i);
      let g = netGroupsMap.get(r);
      if (!g) {
        g = { hasGnd: false, nodes: [], pinNodes: [] };
        netGroupsMap.set(r, g);
      }
      g.nodes.push(i);
      if (gndNodeSet.has(i)) g.hasGnd = true;
      if (pinNodeSet.has(i)) g.pinNodes.push(i);
    }
    const netGroupsList = Array.from(netGroupsMap.values());

    // Precalcular pares de pines por componente y nodos de extremos de cables para evitar asignaciones por sub-paso
    const compPinEntries = new Map();
    for (const [cid, pm] of compPinNodes.entries()) {
      compPinEntries.set(cid, Object.entries(pm));
    }
    const wireEndNodes = new Int32Array(wires.length * 2);
    for (let wi = 0; wi < wires.length; wi++) {
      const w = wires[wi];
      wireEndNodes[wi * 2] = nodeIndexMap.get(`${w.gx1},${w.gy1}`) || 0;
      wireEndNodes[wi * 2 + 1] = nodeIndexMap.get(`${w.gx2},${w.gy2}`) || 0;
    }

    const stride = numNodes + 2;
    const A = new Float64Array((numNodes + 1) * stride);
    const staticA = new Float64Array((numNodes + 1) * stride);
    const baseA = new Float64Array((numNodes + 1) * stride);
    const V = new Float64Array(numNodes + 1);
    const solvedV = new Float64Array(numNodes + 1);
    const equiV = new Float64Array(numNodes + 1);

    // Pre-estampar en staticA la red conductora fija (G_MIN + sub-segmentos de cables + puentes de Etiquetas de Red)
    const G_WIRE = 100000.0;
    const G_MIN = 1e-12;
    for (let i = 1; i <= numNodes; i++) {
      staticA[i * stride + i] += G_MIN;
    }
    const stampStaticG = (n1, n2, g) => {
      if (n1 > 0) staticA[n1 * stride + n1] += g;
      if (n2 > 0) staticA[n2 * stride + n2] += g;
      if (n1 > 0 && n2 > 0) {
        staticA[n1 * stride + n2] -= g;
        staticA[n2 * stride + n1] -= g;
      }
    };
    for (let si = 0; si < subSegments.length; si++) {
      const seg = subSegments[si];
      stampStaticG(seg.n1, seg.n2, G_WIRE);
    }
    for (let li = 0; li < netLinks.length; li++) {
      const link = netLinks[li];
      stampStaticG(link.n1, link.n2, G_WIRE);
    }

    return {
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
    };
  }

}; // [B1-WRAP]
