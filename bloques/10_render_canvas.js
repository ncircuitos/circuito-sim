// === renderer.js ===
// ============================================================================
// PROTO-SIM: Renderizador Canvas de Alta Precisión estilo PROTO
// ============================================================================

window.ProtoSim = window.ProtoSim || {};

const GRID_SIZE = 20;

function voltageToColor(v, maxScale = 10) {
  if (v === undefined || v === null || isNaN(v)) return '#64748b';
  const ratio = Math.max(-1, Math.min(1, v / maxScale));
  if (Math.abs(ratio) < 0.015) {
    return '#64748b'; // 0V neutral slate
  }
  if (ratio > 0) {
    // Interpolación de #64748b (100,116,139) a #00f59b (0,245,155)
    const t = Math.pow(ratio, 0.65);
    const r = Math.round(100 * (1 - t) + 0 * t);
    const g = Math.round(116 * (1 - t) + 240 * t);
    const b = Math.round(139 * (1 - t) + 150 * t);
    return `rgb(${r},${g},${b})`;
  } else {
    // Interpolación de #64748b (100,116,139) a #ff3b5c (255,59,92)
    const t = Math.pow(-ratio, 0.65);
    const r = Math.round(100 * (1 - t) + 255 * t);
    const g = Math.round(116 * (1 - t) + 62 * t);
    const b = Math.round(139 * (1 - t) + 92 * t);
    return `rgb(${r},${g},${b})`;
  }
}

function currentToSpeed(current) {
  const absI = Math.abs(current || 0);
  if (absI < 1e-5) return 0; // < 10 uA no mueve partículas
  const dir = Math.sign(current);
  // Escala logarítmica suave para que 1mA y 2A sean ambos agradables visualmente
  const speed = Math.min(3.8, Math.log10(1 + absI * 600) * 0.95);
  return dir * speed;
}

class CircuitRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camX = 0;
    this.camY = 0;
    this.zoom = 1.15;
    this.showValues = true;
    this.showNodeVoltages = false;
    this.showCurrentDots = true;
    this.showConnectorDots = true;
    this.proMode = false;
    this.smokeParticles = [];
    this._sizeDirty = true;
    this._cachedGeomKey = '';
    this._cachedObstacles = null;
    this._cachedJunctionData = null;
    this._cachedNetKey = '';
    this._cachedNetResult = null;
    this._textWidthCache = new Map();
    this._labelPosCache = new Map();
  }

  _computeGeometryKey(appState) {
    const comps = appState.components || [];
    const wires = appState.wires || [];
    let h1 = comps.length | 0;
    let h2 = wires.length | 0;
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i];
      h1 = (Math.imul(h1 ^ (c.gx | 0), 16777619) + (c.gy | 0) * 31 + (c.rotation || 0)) | 0;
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
    return `${comps.length}:${wires.length}:${h1}:${h2}`;
  }

  _measureTextCached(ctx, font, text) {
    const key = `${font}|${text}`;
    let w = this._textWidthCache.get(key);
    if (w === undefined) {
      ctx.font = font;
      w = ctx.measureText(text).width;
      if (this._textWidthCache.size > 2500) {
        this._textWidthCache.clear();
      }
      this._textWidthCache.set(key, w);
    }
    return w;
  }

  syncSize(force = false) {
    if (!force && !this._sizeDirty && this.width > 0 && this.height > 0) {
      return;
    }
    const cRect = this.canvas.getBoundingClientRect();
    const pRect = this.canvas.parentElement ? this.canvas.parentElement.getBoundingClientRect() : cRect;
    const rawW = cRect.width > 10 ? cRect.width : pRect.width;
    const rawH = cRect.height > 10 ? cRect.height : pRect.height;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(100, Math.round(rawW));
    const h = Math.max(100, Math.round(rawH));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (
      this.width !== w ||
      this.height !== h ||
      this.dpr !== dpr ||
      this.canvas.width !== targetW ||
      this.canvas.height !== targetH
    ) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.width = w;
      this.height = h;
      this.dpr = dpr;
    }
    this._sizeDirty = false;
  }

  resize() {
    this._sizeDirty = true;
    this.syncSize(true);
  }

  screenToWorld(sx, sy) {
    this.syncSize();
    const wx = (sx - this.width / 2) / this.zoom + this.camX;
    const wy = (sy - this.height / 2) / this.zoom + this.camY;
    return {
      wx,
      wy,
      gx: Math.round(wx / GRID_SIZE) || 0,
      gy: Math.round(wy / GRID_SIZE) || 0
    };
  }

  worldToScreen(wx, wy) {
    return {
      sx: (wx - this.camX) * this.zoom + this.width / 2,
      sy: (wy - this.camY) * this.zoom + this.height / 2
    };
  }

  render(appState) {
    this.syncSize();
    const geomKey = this._computeGeometryKey(appState);
    if (geomKey !== this._cachedGeomKey) {
      this._cachedGeomKey = geomKey;
      this._cachedObstacles = this.buildLabelObstacles(appState);
      this._cachedJunctionData = null;
      this._cachedNetKey = '';
      this._labelPosCache.clear();
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Fondo oscuro estilo PROTO
    ctx.fillStyle = '#070a10';
    ctx.fillRect(0, 0, this.width, this.height);

    // Transformación de cámara
    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // 2. Grilla infinita de dos niveles
    this.drawGrid(ctx);

    // 3. Dibujar cables y puntos de corriente
    this.drawWires(ctx, appState);

    // 4. Dibujar cable en construcción (si el usuario está cableando)
    if (appState.wiringStart) {
      this.drawActiveWiring(ctx, appState);
    }

    // 5. Preparar obstáculos de colisión cacheados para posicionar etiquetas y dibujar componentes
    this._labelObstacles = this._cachedObstacles;
    this._placedLabelRects = [];

    for (const comp of appState.components) {
      this.drawComponent(ctx, comp, appState);
    }

    // 6. Dibujar vista previa ("fantasma") si hay una herramienta de componente seleccionada
    if (appState.activeTool && appState.activeTool !== 'probe' && appState.hoverGrid && !appState.wiringStart) {
      this.drawGhostComponent(ctx, appState);
    }

    // 7. Dibujar partículas de humo / chispas en componentes quemados
    this.updateAndDrawSmoke(ctx, appState);

    // 8. Nodos de unión (Junction dots donde se conectan >= 3 ramas)
    this.drawJunctionDots(ctx, appState);

    // 9. Dibujar etiquetas de componentes (priorizando la izquierda y esquivando nodos, cables y elementos)
    if (this.showValues) {
      for (const comp of appState.components) {
        if (comp.type === 'gnd') continue;
        const def = window.ProtoSim.COMPONENT_LIBRARY[comp.type];
        if (!def) continue;
        ctx.save();
        ctx.translate(comp.gx * GRID_SIZE, comp.gy * GRID_SIZE);
        this.drawComponentLabels(ctx, comp, def, appState);
        ctx.restore();
      }
    }

    // 10. Recuadro de selección múltiple (Marquee Selection Box)
    if (appState.selectionBox) {
      this.drawSelectionBox(ctx, appState.selectionBox, appState);
    }

    // 11. Superposición de Punta de Prueba (Herramienta Medir / Probe estilo LTSpice)
    if (appState.activeTool === 'probe' && appState.hoverGrid && !appState.wiringStart) {
      this.drawProbeToolOverlay(ctx, appState);
    }

    ctx.restore();
    ctx.restore();
  }

  drawSelectionBox(ctx, box, appState) {
    const x = Math.min(box.wx1, box.wx2);
    const y = Math.min(box.wy1, box.wy2);
    const w = Math.abs(box.wx2 - box.wx1);
    const h = Math.abs(box.wy2 - box.wy1);
    if (w < 2 && h < 2) return;

    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.13)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6 / this.zoom;
    ctx.setLineDash([6 / this.zoom, 4 / this.zoom]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);

    const count =
      (appState.selectedComponents ? appState.selectedComponents.size : 0) +
      (appState.selectedWires ? appState.selectedWires.size : 0);

    if (count > 0) {
      const label = `Seleccionados: ${count}`;
      ctx.font = `bold ${Math.round(11 / this.zoom)}px "JetBrains Mono", monospace`;
      const tw = ctx.measureText(label).width + 12 / this.zoom;
      const th = 18 / this.zoom;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(x, y - th - 4 / this.zoom, tw, th);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(label, x + 6 / this.zoom, y - 8 / this.zoom);
    }
    ctx.restore();
  }

  drawGrid(ctx) {
    const left = this.camX - (this.width / 2) / this.zoom;
    const right = this.camX + (this.width / 2) / this.zoom;
    const top = this.camY - (this.height / 2) / this.zoom;
    const bottom = this.camY + (this.height / 2) / this.zoom;

    const startGx = Math.floor(left / GRID_SIZE) - 1;
    const endGx = Math.ceil(right / GRID_SIZE) + 1;
    const startGy = Math.floor(top / GRID_SIZE) - 1;
    const endGy = Math.ceil(bottom / GRID_SIZE) + 1;

    if (this.proMode) {
      // En Modo PRO / SPICE: grilla drásticamente atenuada (solo líneas principales muy tenues)
      ctx.lineWidth = 0.75 / this.zoom;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.022)';
      ctx.beginPath();
      for (let gx = startGx; gx <= endGx; gx++) {
        if (gx % 5 === 0) {
          const x = gx * GRID_SIZE;
          ctx.moveTo(x, top);
          ctx.lineTo(x, bottom);
        }
      }
      for (let gy = startGy; gy <= endGy; gy++) {
        if (gy % 5 === 0) {
          const y = gy * GRID_SIZE;
          ctx.moveTo(left, y);
          ctx.lineTo(right, y);
        }
      }
      ctx.stroke();
      return;
    }

    // Líneas secundarias cada 1 grilla
    ctx.lineWidth = 1 / this.zoom;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.beginPath();
    for (let gx = startGx; gx <= endGx; gx++) {
      const x = gx * GRID_SIZE;
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
    }
    for (let gy = startGy; gy <= endGy; gy++) {
      const y = gy * GRID_SIZE;
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
    }
    ctx.stroke();

    // Líneas principales cada 5 grillas
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.beginPath();
    for (let gx = startGx; gx <= endGx; gx++) {
      if (gx % 5 === 0) {
        const x = gx * GRID_SIZE;
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
      }
    }
    for (let gy = startGy; gy <= endGy; gy++) {
      if (gy % 5 === 0) {
        const y = gy * GRID_SIZE;
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
      }
    }
    ctx.stroke();
  }

  // Calcula todos los segmentos de cable y coordenadas pertenecientes al mismo Nodo Eléctrico (Net)
  computeConnectedNet(appState, seedKey) {
    const netNodes = new Set();
    const netWires = new Set();
    if (!seedKey) return { netNodes, netWires };

    const pointOnWire = (gx, gy, w) => {
      const dx = w.gx2 - w.gx1;
      const dy = w.gy2 - w.gy1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return gx === w.gx1 && gy === w.gy1;
      const cross = (gx - w.gx1) * dy - (gy - w.gy1) * dx;
      if (Math.abs(cross) > 1e-5) return false;
      const dot = (gx - w.gx1) * dx + (gy - w.gy1) * dy;
      const t = dot / lenSq;
      return t >= -0.001 && t <= 1.001;
    };

    const queue = [seedKey];
    netNodes.add(seedKey);

    while (queue.length > 0) {
      const curKey = queue.shift();
      const [gx, gy] = curKey.split(',').map(Number);

      // Si este nodo tiene una Etiqueta de Red (net_label), propagar el resaltado a todas las etiquetas del mismo nombre
      for (const c of appState.components || []) {
        if (c.type !== 'net_label') continue;
        const def = window.ProtoSim.COMPONENT_LIBRARY.net_label;
        const pos = window.ProtoSim.getPinWorldGrid(c, def.pins[0]);
        if (pos.gx === gx && pos.gy === gy) {
          const targetNet = String(c.props?.netName || 'NET').trim().toUpperCase();
          for (const other of appState.components || []) {
            if (other.type !== 'net_label') continue;
            if (String(other.props?.netName || 'NET').trim().toUpperCase() === targetNet) {
              const oPos = window.ProtoSim.getPinWorldGrid(other, def.pins[0]);
              const oKey = `${oPos.gx},${oPos.gy}`;
              if (!netNodes.has(oKey)) {
                netNodes.add(oKey);
                queue.push(oKey);
              }
            }
          }
        }
      }

      for (const w of appState.wires) {
        if (netWires.has(w)) continue;
        if (pointOnWire(gx, gy, w)) {
          netWires.add(w);
          const k1 = `${w.gx1},${w.gy1}`;
          const k2 = `${w.gx2},${w.gy2}`;
          if (!netNodes.has(k1)) {
            netNodes.add(k1);
            queue.push(k1);
          }
          if (!netNodes.has(k2)) {
            netNodes.add(k2);
            queue.push(k2);
          }
          // También agregar cualquier otro punto de interés que caiga sobre este segmento
          for (const wOther of appState.wires) {
            const ok1 = `${wOther.gx1},${wOther.gy1}`;
            const ok2 = `${wOther.gx2},${wOther.gy2}`;
            if (!netNodes.has(ok1) && pointOnWire(wOther.gx1, wOther.gy1, w)) {
              netNodes.add(ok1);
              queue.push(ok1);
            }
            if (!netNodes.has(ok2) && pointOnWire(wOther.gx2, wOther.gy2, w)) {
              netNodes.add(ok2);
              queue.push(ok2);
            }
          }
        }
      }
    }

    return { netNodes, netWires };
  }

  drawWires(ctx, appState) {
    const isRunning = appState.isRunning;
    const isPro = Boolean(this.proMode);

    // Si el usuario pasa el mouse sobre un nodo/pin o tiene un cable seleccionado, resaltar todo el Nodo Eléctrico!
    let activeNetSeed = appState.hoveredNodeKey || appState.selectedNodeKey || null;
    if (!activeNetSeed && appState.hoveredPin) {
      activeNetSeed = `${appState.hoveredPin.gx},${appState.hoveredPin.gy}`;
    } else if (!activeNetSeed && appState.selectedWire) {
      activeNetSeed = `${appState.selectedWire.gx1},${appState.selectedWire.gy1}`;
    }

    const netCacheKey = `${this._cachedGeomKey}|${activeNetSeed || ''}`;
    if (this._cachedNetKey !== netCacheKey || !this._cachedNetResult) {
      this._cachedNetKey = netCacheKey;
      this._cachedNetResult = this.computeConnectedNet(appState, activeNetSeed);
    }
    const { netNodes, netWires } = this._cachedNetResult;
    this._currentNetNodes = netNodes;
    this._currentNetSeed = activeNetSeed;

    for (const w of appState.wires) {
      const x1 = w.gx1 * GRID_SIZE;
      const y1 = w.gy1 * GRID_SIZE;
      const x2 = w.gx2 * GRID_SIZE;
      const y2 = w.gy2 * GRID_SIZE;

      const isSelected =
        appState.selectedWire === w || Boolean(appState.selectedWires && appState.selectedWires.has(w));
      const isInHighlightedNet = netWires.has(w);
      const vAvg = ((w.v1 || 0) + (w.v2 || 0)) * 0.5;
      const wireColor = isPro ? '#94a3b8' : voltageToColor(vAvg);

      // Halo de selección o resaltado de alcance completo del Nodo Eléctrico
      if (isSelected || isInHighlightedNet) {
        ctx.strokeStyle = isSelected
          ? isPro
            ? 'rgba(56, 189, 248, 0.55)'
            : 'rgba(56, 189, 248, 0.7)'
          : isPro
            ? 'rgba(56, 189, 248, 0.25)'
            : 'rgba(34, 211, 238, 0.36)';
        ctx.lineWidth = isPro ? (isSelected ? 4.5 : 3.6) : (isSelected ? 9 : 7.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Trazo principal del cable (fino y uniforme en Modo PRO / SPICE, o coloreado según voltaje)
      ctx.strokeStyle = isPro && isSelected ? '#38bdf8' : wireColor;
      ctx.lineWidth = isPro ? 1.5 : 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Animación de puntos de corriente estilo PROTO en un único path agrupado (sin shadowBlur costoso)
      if (this.showCurrentDots && !isPro) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len > 1) {
          const speed = isRunning ? currentToSpeed(w.current) : 0;
          w.particleOffset = ((w.particleOffset || 0) + speed) % 22;
          if (w.particleOffset < 0) w.particleOffset += 22;

          if (Math.abs(w.current || 0) > 1e-5) {
            const spacing = 22;
            const invLen = 1 / len;
            // Halo suave exterior agrupado
            ctx.fillStyle = 'rgba(250, 204, 21, 0.26)';
            ctx.beginPath();
            for (let d = w.particleOffset; d < len; d += spacing) {
              const t = d * invLen;
              const px = x1 + dx * t;
              const py = y1 + dy * t;
              ctx.moveTo(px + 4.2, py);
              ctx.arc(px, py, 4.2, 0, Math.PI * 2);
            }
            ctx.fill();

            // Núcleo brillante agrupado
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            for (let d = w.particleOffset; d < len; d += spacing) {
              const t = d * invLen;
              const px = x1 + dx * t;
              const py = y1 + dy * t;
              ctx.moveTo(px + 2.5, py);
              ctx.arc(px, py, 2.5, 0, Math.PI * 2);
            }
            ctx.fill();
          }
        }
      }
    }
  }

  drawActiveWiring(ctx, appState) {
    const start = appState.wiringStart;
    const end = appState. hoveredPin || appState.hoverGrid || start;
    const x1 = start.gx * GRID_SIZE;
    const y1 = start.gy * GRID_SIZE;
    const x2 = end.gx * GRID_SIZE;
    const y2 = end.gy * GRID_SIZE;
    const midX = x2;
    const midY = y1;

    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(midX, midY);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Nodo conector de INICIO (Ancla)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
    ctx.beginPath();
    ctx.arc(x1, y1, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x1, y1, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Nodo conector de FIN (Cursor)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.beginPath();
    ctx.arc(x2, y2, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(x2, y2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  drawJunctionDots(ctx, appState) {
    if (!this._cachedJunctionData) {
      const degreeMap = new Map();
      const wireEndpoints = new Set();
      const userAnchors = new Set();
      const nodeCoords = new Map();

      const inc = (gx, gy) => {
        const k = `${gx},${gy}`;
        degreeMap.set(k, (degreeMap.get(k) || 0) + 1);
        if (!nodeCoords.has(k)) nodeCoords.set(k, { gx, gy });
      };

      for (const w of appState.wires) {
        const k1 = `${w.gx1},${w.gy1}`;
        const k2 = `${w.gx2},${w.gy2}`;
        inc(w.gx1, w.gy1);
        inc(w.gx2, w.gy2);
        wireEndpoints.add(k1);
        wireEndpoints.add(k2);
        if (w.startAnchor) userAnchors.add(w.startAnchor);
        if (w.endAnchor) userAnchors.add(w.endAnchor);
      }

      for (const c of appState.components) {
        const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
        if (!def) continue;
        for (const p of def.pins) {
          const pos = window.ProtoSim.getPinWorldGrid(c, p);
          inc(pos.gx, pos.gy);
        }
      }

      // Detectar uniones T (cuando el extremo de un cable o pin cae en el medio de otro cable)
      for (const [key, pt] of nodeCoords.entries()) {
        const { gx, gy } = pt;
        for (const w of appState.wires) {
          if ((gx === w.gx1 && gy === w.gy1) || (gx === w.gx2 && gy === w.gy2)) continue;
          const dx = w.gx2 - w.gx1;
          const dy = w.gy2 - w.gy1;
          const lenSq = dx * dx + dy * dy;
          if (lenSq === 0) continue;
          const cross = (gx - w.gx1) * dy - (gy - w.gy1) * dx;
          if (Math.abs(cross) < 1e-5) {
            const dot = (gx - w.gx1) * dx + (gy - w.gy1) * dy;
            const t = dot / lenSq;
            if (t > 0.001 && t < 0.999) {
              degreeMap.set(key, (degreeMap.get(key) || 0) + 2);
            }
          }
        }
      }

      this._cachedJunctionData = { degreeMap, wireEndpoints, userAnchors, nodeCoords };
    }

    const { degreeMap, wireEndpoints, userAnchors, nodeCoords } = this._cachedJunctionData;
    const netNodes = this._currentNetNodes || new Set();
    const isPro = Boolean(this.proMode);

    for (const [key, count] of degreeMap.entries()) {
      const pt = nodeCoords.get(key);
      const gx = pt ? pt.gx : 0;
      const gy = pt ? pt.gy : 0;
      const px = gx * GRID_SIZE;
      const py = gy * GRID_SIZE;
      const v = appState.solver.nodeVoltages.get(key) || 0;
      const vCol = isPro ? '#94a3b8' : voltageToColor(v);
      const isWireNode = wireEndpoints.has(key);
      const isUserAnchor = userAnchors.has(key);
      const isJunction = count >= 3;
      const isInNet = netNodes.has(key);
      const isHovered = appState.hoveredNodeKey === key;
      const isSelectedNode = appState.selectedNodeKey === key;

      if (isPro) {
        // En Modo PRO / SPICE: solo dibujar puntos de unión reales (>=3 ramas) o nodos con hover/selección
        if (isJunction || isHovered || isSelectedNode) {
          ctx.save();
          if (isHovered || isSelectedNode) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
            ctx.beginPath();
            ctx.arc(px, py, 8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = isHovered || isSelectedNode ? '#38bdf8' : '#94a3b8';
          ctx.beginPath();
          ctx.arc(px, py, isHovered || isSelectedNode ? 3.8 : 3.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (this.showConnectorDots && (isWireNode || isJunction)) {
        ctx.save();

        // Si pertenece al nodo eléctrico resaltado, está seleccionado o el mouse está encima, dibujar halo externo
        if (isHovered || isSelectedNode || isInNet) {
          ctx.fillStyle =
            isHovered || isSelectedNode ? 'rgba(56, 189, 248, 0.55)' : 'rgba(34, 211, 238, 0.25)';
          ctx.beginPath();
          ctx.arc(px, py, isHovered || isSelectedNode ? 11 : 8, 0, Math.PI * 2);
          ctx.fill();
        }

        // Los puntos de unión (>=3 ramas) o puntos de inicio/fin de cableado tienen un nodo conector más grande y claro
        const radius = isJunction ? 5.6 : (isUserAnchor ? 5.0 : 4.2);

        // Anillo exterior oscuro + borde luminoso para identificar fácilmente cada nodo conector
        ctx.fillStyle = vCol;
        ctx.strokeStyle = isHovered || isSelectedNode ? '#ffffff' : '#070a10';
        ctx.lineWidth = isSelectedNode ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pequeño centro brillante en nodos conectores principales (inicio/fin o uniones múltiples)
        if (isJunction || isUserAnchor) {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(px, py, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      } else if (isJunction) {
        ctx.fillStyle = vCol;
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.showNodeVoltages && count >= 1) {
        ctx.save();
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(window.ProtoSim.formatSI(v, 'V', 1), px + 7, py - 7);
        ctx.restore();
      }
    }

    // Etiqueta flotante informativa al pasar el mouse sobre cualquier Nodo Conector
    if (appState.hoveredNodeKey && degreeMap.has(appState.hoveredNodeKey)) {
      const [hx, hy] = appState.hoveredNodeKey.split(',').map(Number);
      const px = hx * GRID_SIZE;
      const py = hy * GRID_SIZE;
      const v = appState.solver.nodeVoltages.get(appState.hoveredNodeKey) || 0;
      const branches = degreeMap.get(appState.hoveredNodeKey) || 1;
      const label = `Nodo (${window.ProtoSim.formatSI(v, 'V', 2)}) • ${branches} conex.`;

      ctx.save();
      ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
      const textW = ctx.measureText(label).width;
      const boxW = textW + 14;
      const boxH = 22;
      const bx = px - boxW / 2;
      const by = py - 34;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, by + boxH / 2);
      ctx.restore();
    }
  }

  drawGhostComponent(ctx, appState) {
    const ghost = {
      id: 'ghost',
      type: appState.activeTool,
      gx: appState.hoverGrid.gx,
      gy: appState.hoverGrid.gy,
      rotation: appState.toolRotation || 0,
      props: { ...(window.ProtoSim.COMPONENT_LIBRARY[appState.activeTool]?.defaults || {}) },
      pinVoltages: {}
    };
    ctx.save();
    ctx.globalAlpha = 0.55;
    this.drawComponent(ctx, ghost, appState, true);
    ctx.restore();
  }

  drawProbeToolOverlay(ctx, appState) {
    const wx = appState.hoverWorld ? appState.hoverWorld.wx : appState.hoverGrid.gx * GRID_SIZE;
    const wy = appState.hoverWorld ? appState.hoverWorld.wy : appState.hoverGrid.gy * GRID_SIZE;
    const altMode = Boolean(appState.altKeyPressed);

    let tx = wx;
    let ty = wy;
    let badgeText = altMode ? 'Sonda I(t) [Alt]' : 'Sonda V(t)';
    let badgeColor = altMode ? '#facc15' : '#ef4444';

    if (!altMode && (appState.hoveredPin || appState.hoveredNodeKey)) {
      if (appState.hoveredPin) {
        tx = appState.hoveredPin.gx * GRID_SIZE;
        ty = appState.hoveredPin.gy * GRID_SIZE;
      } else {
        const [ngx, ngy] = appState.hoveredNodeKey.split(',').map(Number);
        tx = ngx * GRID_SIZE;
        ty = ngy * GRID_SIZE;
      }
      const key = `${Math.round(tx / GRID_SIZE)},${Math.round(ty / GRID_SIZE)}`;
      const v = appState.solver?.nodeVoltages?.get(key) || 0;
      badgeText = `Medir V(${key}): ${window.ProtoSim.formatSI(v, 'V', 2)}`;
      badgeColor = '#38bdf8';

      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1.8 / this.zoom;
      ctx.beginPath();
      ctx.arc(tx, ty, 9 / this.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (appState.hoveredComponent && appState.hoveredComponent.type !== 'gnd') {
      const c = appState.hoveredComponent;
      const cx = c.gx * GRID_SIZE;
      const cy = c.gy * GRID_SIZE;
      tx = wx;
      ty = wy;
      badgeText = altMode
        ? `Medir I(${c.name || c.id}): ${window.ProtoSim.formatSI(c.current || 0, 'A', 2)}`
        : `Medir V+I (${c.name || c.id})`;
      badgeColor = altMode ? '#facc15' : '#10b981';

      ctx.save();
      ctx.strokeStyle = badgeColor;
      ctx.fillStyle = altMode ? 'rgba(250, 204, 21, 0.08)' : 'rgba(16, 185, 129, 0.08)';
      ctx.lineWidth = 1.6 / this.zoom;
      ctx.setLineDash([4 / this.zoom, 3 / this.zoom]);
      ctx.beginPath();
      ctx.roundRect(cx - 42, cy - 26, 84, 52, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (appState.hoveredWire) {
      const w = appState.hoveredWire;
      badgeText = altMode
        ? `Medir I(cable): ${window.ProtoSim.formatSI(w.current || 0, 'A', 2)}`
        : `Medir V(nodo ${w.gx1},${w.gy1})`;
      badgeColor = altMode ? '#facc15' : '#38bdf8';
    }

    // Dibujar ícono vectorial de Punta de Prueba estilo LTSpice en (tx, ty)
    ctx.save();
    ctx.translate(tx, ty);
    const invZ = 1 / this.zoom;
    ctx.scale(invZ, invZ);

    if (altMode) {
      // Pinza amperimétrica / Sonda de corriente (estilo LTSpice)
      ctx.strokeStyle = '#facc15';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(5, 0);
      ctx.lineTo(2, -3.5);
      ctx.moveTo(5, 0);
      ctx.lineTo(2, 3.5);
      ctx.stroke();
    } else {
      // Punta de prueba de tensión (Lápiz de osciloscopio inclinado a 45°)
      ctx.save();
      ctx.rotate(-Math.PI / 4);
      // Aguja metálica en (0,0)
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(9, 0);
      ctx.stroke();

      // Cuerpo aislante rojo/cyan de la punta
      ctx.fillStyle = badgeColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(9, -3.5);
      ctx.lineTo(26, -4.5);
      ctx.lineTo(26, 4.5);
      ctx.lineTo(9, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Anillo de guarda
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(12, -4.5);
      ctx.lineTo(12, 4.5);
      ctx.stroke();
      ctx.restore();
    }

    // Etiqueta compacta junto a la punta de prueba
    ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
    const tw = ctx.measureText(badgeText).width + 12;
    const th = 19;
    const bx = 14;
    const by = -28;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = badgeColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, th, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, bx + 6, by + th / 2);

    ctx.restore();
  }

  drawComponent(ctx, comp, appState, isGhost = false) {
    const def = window.ProtoSim.COMPONENT_LIBRARY[comp.type];
    if (!def) return;

    const isPro = Boolean(this.proMode);
    const cx = comp.gx * GRID_SIZE;
    const cy = comp.gy * GRID_SIZE;
    const rotRad = ((comp.rotation || 0) * Math.PI) / 180;
    const isSelected =
      appState.selectedComponent === comp ||
      Boolean(appState.selectedComponents && appState.selectedComponents.has(comp));
    const isProbed = appState.probedComponents && appState.probedComponents.has(comp.id);

    ctx.save();
    ctx.translate(cx, cy);

    // 1. Halo de selección o sobrecalentamiento
    if (isSelected && !isGhost) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.fillStyle = isPro ? 'transparent' : 'rgba(56, 189, 248, 0.07)';
      ctx.lineWidth = isPro ? 1.3 : 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.roundRect(-44, -28, 88, 56, 10);
      if (!isPro) ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (!isPro && comp.heat > 0.2 && !comp.burned) {
      ctx.save();
      const alpha = Math.min(0.65, comp.heat * 0.65);
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
      grad.addColorStop(0, `rgba(249, 115, 22, ${alpha})`);
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Rotar para dibujar el símbolo esquemático
    ctx.save();
    ctx.rotate(rotRad);
    this.drawSymbolBody(ctx, comp, def, appState);
    ctx.restore();

    // 3. Si está quemado, mostrar insignia de componente dañado
    if (comp.burned) {
      ctx.save();
      ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-36, -12, 72, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('QUEMADO', 0, -1);
      ctx.restore();
    }

    // 4. Insignia de Osciloscopio si está siendo graficado
    if (isProbed && !isGhost) {
      const chColor = appState.probedComponents.get(comp.id) || '#38bdf8';
      ctx.save();
      ctx.fillStyle = chColor;
      ctx.beginPath();
      ctx.arc(28, -22, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#070a10';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // 6. Dibujar terminales (pines) en coordenadas del mundo
    for (const p of def.pins) {
      const worldPin = window.ProtoSim.getPinWorldGrid(comp, p);
      const px = worldPin.gx * GRID_SIZE;
      const py = worldPin.gy * GRID_SIZE;
      const vPin = comp.pinVoltages?.[p.id] ?? (appState.solver.nodeVoltages.get(`${worldPin.gx},${worldPin.gy}`) || 0);

      const isHoveredPin =
        appState.hoveredPin &&
        appState.hoveredPin.gx === worldPin.gx &&
        appState.hoveredPin.gy === worldPin.gy;

      ctx.save();
      if (isHoveredPin) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
      }

      if (isPro) {
        ctx.fillStyle = isHoveredPin ? '#38bdf8' : '#94a3b8';
        ctx.beginPath();
        ctx.arc(px, py, isHoveredPin ? 4.2 : 2.0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = isHoveredPin ? '#38bdf8' : voltageToColor(vPin);
        ctx.strokeStyle = '#0b0f17';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, isHoveredPin ? 5 : 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawSymbolBody(ctx, comp, def, appState) {
    const isPro = Boolean(this.proMode);
    const vCol = (v) => (isPro ? '#94a3b8' : voltageToColor(v));
    const symStroke = '#cbd5e1';
    const leadWidth = isPro ? 1.5 : 2.6;
    const bodyWidth = isPro ? 1.6 : 2.4;

    const pv = comp.pinVoltages || {};
    const p = comp.props || {};
    const c1 = vCol(pv[def.pins[0]?.id] || 0);
    const c2 = vCol(pv[def.pins[1]?.id] || 0);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = leadWidth;

    // Puntos de corriente internos en componentes de 2 terminales
    const drawInternalDots = (xStart, xEnd) => {
      if (!this.showCurrentDots || isPro || comp.burned) return;
      const cur = comp.current || 0;
      if (Math.abs(cur) < 1e-5) return;
      const speed = appState.isRunning ? currentToSpeed(cur) : 0;
      comp._dotOffset = ((comp._dotOffset || 0) + speed * 0.25) % 20;
      if (comp._dotOffset < 0) comp._dotOffset += 20;

      ctx.save();
      ctx.fillStyle = '#fde047';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 5;
      const len = xEnd - xStart;
      for (let d = comp._dotOffset; d <= len; d += 20) {
        ctx.beginPath();
        ctx.arc(xStart + d, 0, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    switch (comp.type) {
      case 'gnd': {
        ctx.strokeStyle = isPro ? '#94a3b8' : '#64748b';
        ctx.lineWidth = isPro ? 1.5 : 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(0, 0);
        ctx.moveTo(-14, 0);
        ctx.lineTo(14, 0);
        ctx.moveTo(-9, 6);
        ctx.lineTo(9, 6);
        ctx.moveTo(-4, 12);
        ctx.lineTo(4, 12);
        ctx.stroke();
        break;
      }

      case 'dc_voltage': {
        // Patas
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-6, 0);
        ctx.stroke();

        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        // Placa positiva (larga) y negativa (corta y gruesa)
        ctx.strokeStyle = isPro ? symStroke : '#10b981';
        ctx.lineWidth = isPro ? 1.7 : 2.8;
        ctx.beginPath();
        ctx.moveTo(-6, -16);
        ctx.lineTo(-6, 16);
        ctx.stroke();

        ctx.strokeStyle = isPro ? symStroke : '#94a3b8';
        ctx.lineWidth = isPro ? 2.6 : 4.2;
        ctx.beginPath();
        ctx.moveTo(6, -9);
        ctx.lineTo(6, 9);
        ctx.stroke();

        // Signo +
        ctx.fillStyle = isPro ? symStroke : '#10b981';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('+', -20, -8);
        drawInternalDots(-40, 40);
        break;
      }

      case 'ac_voltage': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-18, 0);
        ctx.stroke();

        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Onda interna
        ctx.strokeStyle = isPro ? symStroke : '#22d3ee';
        ctx.lineWidth = isPro ? 1.4 : 2;
        ctx.beginPath();
        if (p.waveform === 'square') {
          ctx.moveTo(-10, 4);
          ctx.lineTo(-10, -4);
          ctx.lineTo(0, -4);
          ctx.lineTo(0, 4);
          ctx.lineTo(10, 4);
          ctx.lineTo(10, -4);
        } else if (p.waveform === 'triangle') {
          ctx.moveTo(-10, 4);
          ctx.lineTo(-5, -5);
          ctx.lineTo(5, 5);
          ctx.lineTo(10, -4);
        } else {
          ctx.moveTo(-10, 0);
          ctx.bezierCurveTo(-5, -10, 0, -10, 0, 0);
          ctx.bezierCurveTo(0, 10, 5, 10, 10, 0);
        }
        ctx.stroke();
        drawInternalDots(-40, 40);
        break;
      }

      case 'current_source': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-16, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : '#a855f7';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Flecha de corriente
        ctx.strokeStyle = isPro ? symStroke : '#e9d5ff';
        ctx.lineWidth = isPro ? 1.5 : 2.2;
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(9, 0);
        ctx.lineTo(4, -5);
        ctx.moveTo(9, 0);
        ctx.lineTo(4, 5);
        ctx.stroke();
        drawInternalDots(-40, 40);
        break;
      }

      case 'pulse_source': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-18, 0);
        ctx.stroke();

        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : '#10b981';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pulso PWM interno con ciclo de trabajo variable
        const duty = Math.max(0.1, Math.min(0.9, Number(p.dutyCycle ?? 50) / 100));
        const pulseW = Math.round(16 * duty);
        ctx.strokeStyle = isPro ? symStroke : '#34d399';
        ctx.lineWidth = isPro ? 1.5 : 2.1;
        ctx.beginPath();
        ctx.moveTo(-11, 5);
        ctx.lineTo(-8, 5);
        ctx.lineTo(-8, -6);
        ctx.lineTo(-8 + pulseW, -6);
        ctx.lineTo(-8 + pulseW, 5);
        ctx.lineTo(11, 5);
        ctx.stroke();

        // Polaridad +
        ctx.fillStyle = isPro ? symStroke : '#10b981';
        ctx.font = 'bold 11px monospace';
        ctx.fillText('+', -27, -7);
        drawInternalDots(-40, 40);
        break;
      }

      case 'transformer': {
        const cP1 = vCol(pv.p1 || 0);
        const cP2 = vCol(pv.p2 || 0);
        const cS1 = vCol(pv.s1 || 0);
        const cS2 = vCol(pv.s2 || 0);

        // Terminales primario (-40,-20) y (-40,20)
        ctx.strokeStyle = cP1;
        ctx.lineWidth = leadWidth;
        ctx.beginPath();
        ctx.moveTo(-40, -20);
        ctx.lineTo(-14, -20);
        ctx.stroke();

        ctx.strokeStyle = cP2;
        ctx.beginPath();
        ctx.moveTo(-40, 20);
        ctx.lineTo(-14, 20);
        ctx.stroke();

        // Terminales secundario (40,-20) y (40,20)
        ctx.strokeStyle = cS1;
        ctx.beginPath();
        ctx.moveTo(40, -20);
        ctx.lineTo(14, -20);
        ctx.stroke();

        ctx.strokeStyle = cS2;
        ctx.beginPath();
        ctx.moveTo(40, 20);
        ctx.lineTo(14, 20);
        ctx.stroke();

        // Bobinado primario (4 arcos verticales a la izquierda)
        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.lineWidth = isPro ? 1.6 : 2.3;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const cy = -15 + i * 10;
          ctx.arc(-14, cy, 5, -Math.PI / 2, Math.PI / 2, false);
        }
        ctx.stroke();

        // Bobinado secundario (4 arcos verticales a la derecha)
        ctx.strokeStyle = isPro ? symStroke : '#a855f7';
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const cy = -15 + i * 10;
          ctx.arc(14, cy, 5, Math.PI / 2, -Math.PI / 2, false);
        }
        ctx.stroke();

        // Núcleo magnético central (2 barras verticales paralelas)
        ctx.strokeStyle = isPro ? symStroke : '#94a3b8';
        ctx.lineWidth = isPro ? 1.4 : 1.9;
        ctx.beginPath();
        ctx.moveTo(-2.5, -20);
        ctx.lineTo(-2.5, 20);
        ctx.moveTo(2.5, -20);
        ctx.lineTo(2.5, 20);
        ctx.stroke();

        // Puntos de fase (dot convention en P1 y S1)
        ctx.fillStyle = isPro ? symStroke : '#facc15';
        ctx.beginPath();
        ctx.arc(-20, -14, 2.2, 0, Math.PI * 2);
        ctx.arc(20, -14, 2.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'resistor': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-22, 0);
        ctx.stroke();

        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        // Zigzag clásico (en Modo PRO sin gradiente y con trazo fino neutro)
        if (isPro) {
          ctx.strokeStyle = symStroke;
          ctx.lineWidth = 1.6;
        } else {
          const grad = ctx.createLinearGradient(-22, 0, 22, 0);
          grad.addColorStop(0, c1);
          grad.addColorStop(1, c2);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.6;
        }
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.lineTo(-18, -9);
        ctx.lineTo(-11, 9);
        ctx.lineTo(-4, -9);
        ctx.lineTo(4, 9);
        ctx.lineTo(11, -9);
        ctx.lineTo(18, 9);
        ctx.lineTo(22, 0);
        ctx.stroke();
        drawInternalDots(-40, 40);
        break;
      }

      case 'potentiometer': {
        const cWiper = vCol(pv.wiper || 0);
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-22, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.strokeStyle = isPro ? symStroke : '#94a3b8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.lineTo(-18, -8);
        ctx.lineTo(-11, 8);
        ctx.lineTo(-4, -8);
        ctx.lineTo(4, 8);
        ctx.lineTo(11, -8);
        ctx.lineTo(18, 8);
        ctx.lineTo(22, 0);
        ctx.stroke();

        // Cursor móvil (wiper en (0, -40))
        const pos = Number(p.position) || 0.5;
        const wiperX = -18 + pos * 36;
        ctx.strokeStyle = cWiper;
        ctx.lineWidth = leadWidth;
        ctx.beginPath();
        ctx.moveTo(0, -40);
        ctx.lineTo(0, -20);
        ctx.lineTo(wiperX, -20);
        ctx.lineTo(wiperX, -9);
        ctx.stroke();

        // Punta de flecha del cursor
        ctx.fillStyle = isPro ? symStroke : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(wiperX, -8);
        ctx.lineTo(wiperX - 4, -14);
        ctx.lineTo(wiperX + 4, -14);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'capacitor': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-5, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        // Placas paralelas
        ctx.strokeStyle = isPro ? symStroke : c1;
        ctx.lineWidth = isPro ? 2.0 : 3.2;
        ctx.beginPath();
        ctx.moveTo(-5, -14);
        ctx.lineTo(-5, 14);
        ctx.stroke();

        ctx.strokeStyle = isPro ? symStroke : c2;
        ctx.beginPath();
        ctx.moveTo(5, -14);
        ctx.lineTo(5, 14);
        ctx.stroke();

        drawInternalDots(-40, 40);
        break;
      }

      case 'inductor': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-24, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        if (isPro) {
          ctx.strokeStyle = symStroke;
          ctx.lineWidth = 1.6;
        } else {
          const grad = ctx.createLinearGradient(-24, 0, 24, 0);
          grad.addColorStop(0, c1);
          grad.addColorStop(1, c2);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.6;
        }
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const centerX = -18 + i * 12;
          ctx.arc(centerX, 0, 6, Math.PI, 0, false);
        }
        ctx.stroke();
        drawInternalDots(-40, 40);
        break;
      }

      case 'lamp': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-16, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        const pNom = Math.max(0.5, Number(p.nominalPower) || 6);
        const brightness = comp.burned ? 0 : Math.min(1.5, (comp.power || 0) / pNom);

        if (!isPro && brightness > 0.02) {
          const glowRadius = 18 + brightness * 28;
          const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, glowRadius);
          grad.addColorStop(0, `rgba(254, 240, 138, ${Math.min(0.95, brightness)})`);
          grad.addColorStop(0.5, `rgba(250, 204, 21, ${Math.min(0.5, brightness * 0.5)})`);
          grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = isPro
          ? '#070a10'
          : brightness > 0.1
            ? `rgba(254, 240, 138, ${Math.min(0.85, brightness * 0.7)})`
            : '#0f172a';
        ctx.strokeStyle = isPro ? symStroke : brightness > 0.1 ? '#facc15' : '#94a3b8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Cruz de filamento
        ctx.beginPath();
        ctx.moveTo(-10, -10);
        ctx.lineTo(10, 10);
        ctx.moveTo(10, -10);
        ctx.lineTo(-10, 10);
        ctx.stroke();
        drawInternalDots(-40, 40);
        break;
      }

      case 'diode':
      case 'zener':
      case 'led': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-12, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        // Si es LED y conduce corriente, dibujar resplandor realista (solo fuera de Modo PRO)
        let ledHex = '#ef4444';
        if (comp.type === 'led') {
          const colorMap = {
            red: '#ef4444',
            green: '#10b981',
            blue: '#3b82f6',
            yellow: '#facc15',
            cyan: '#06b6d4',
            white: '#f8fafc'
          };
          ledHex = colorMap[p.color] || '#ef4444';
          const cur = Math.max(0, comp.current || 0);
          const intensity = comp.burned ? 0 : Math.min(1.3, cur / 0.02); // 20mA = 100% brillo nominal

          if (!isPro && intensity > 0.02) {
            ctx.save();
            ctx.shadowColor = ledHex;
            ctx.shadowBlur = 24 * intensity;
            const rad = 16 + intensity * 24;
            const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rad);
            grad.addColorStop(0, ledHex);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.globalAlpha = Math.min(0.85, intensity * 0.75);
            ctx.beginPath();
            ctx.arc(0, 0, rad, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // Triángulo del ánodo (en Modo PRO trazo esquemático limpio sin relleno brillante)
        ctx.fillStyle = isPro ? 'transparent' : comp.type === 'led' ? ledHex : c1;
        ctx.strokeStyle = isPro ? symStroke : comp.type === 'led' ? ledHex : '#e2e8f0';
        ctx.lineWidth = isPro ? 1.6 : 2.2;
        ctx.beginPath();
        ctx.moveTo(-12, -12);
        ctx.lineTo(-12, 12);
        ctx.lineTo(12, 0);
        ctx.closePath();
        if (!isPro) ctx.fill();
        ctx.stroke();

        // Barra del cátodo
        ctx.strokeStyle = isPro ? symStroke : '#f8fafc';
        ctx.lineWidth = isPro ? 1.8 : 3;
        ctx.beginPath();
        if (comp.type === 'zener') {
          ctx.moveTo(12, -13);
          ctx.lineTo(12, 13);
          ctx.moveTo(12, -13);
          ctx.lineTo(17, -17);
          ctx.moveTo(12, 13);
          ctx.lineTo(7, 17);
        } else {
          ctx.moveTo(12, -13);
          ctx.lineTo(12, 13);
        }
        ctx.stroke();

        // Flechas de luz para el LED
        if (comp.type === 'led') {
          ctx.strokeStyle = isPro ? symStroke : ledHex;
          ctx.lineWidth = isPro ? 1.4 : 1.8;
          ctx.beginPath();
          ctx.moveTo(-2, -15);
          ctx.lineTo(6, -23);
          ctx.moveTo(6, -13);
          ctx.lineTo(14, -21);
          ctx.stroke();
        }

        drawInternalDots(-40, 40);
        break;
      }

      case 'npn':
      case 'pnp': {
        const cB = vCol(pv.base || 0);
        const cC = vCol(pv.collector || 0);
        const cE = vCol(pv.emitter || 0);

        // Carcasa circular
        ctx.fillStyle = isPro ? 'transparent' : 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = isPro ? '#64748b' : '#64748b';
        ctx.lineWidth = isPro ? 1.4 : 2;
        ctx.beginPath();
        ctx.arc(2, 0, 22, 0, Math.PI * 2);
        if (!isPro) ctx.fill();
        ctx.stroke();

        // Terminal Base (-40, 0)
        ctx.strokeStyle = cB;
        ctx.lineWidth = leadWidth;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-8, 0);
        ctx.stroke();

        // Barra vertical de Base
        ctx.strokeStyle = isPro ? symStroke : '#e2e8f0';
        ctx.lineWidth = isPro ? 2.2 : 3.5;
        ctx.beginPath();
        ctx.moveTo(-8, -13);
        ctx.lineTo(-8, 13);
        ctx.stroke();

        // Ramas Colector y Emisor en (20, -40) y (20, 40)
        const topColor = comp.type === 'npn' ? cC : cE;
        const botColor = comp.type === 'npn' ? cE : cC;

        ctx.strokeStyle = topColor;
        ctx.lineWidth = leadWidth;
        ctx.beginPath();
        ctx.moveTo(-8, -6);
        ctx.lineTo(20, -20);
        ctx.lineTo(20, -40);
        ctx.stroke();

        ctx.strokeStyle = botColor;
        ctx.beginPath();
        ctx.moveTo(-8, 6);
        ctx.lineTo(20, 20);
        ctx.lineTo(20, 40);
        ctx.stroke();

        // Flecha de emisor
        ctx.fillStyle = isPro ? symStroke : '#38bdf8';
        ctx.beginPath();
        if (comp.type === 'npn') {
          ctx.moveTo(14, 17);
          ctx.lineTo(5, 17);
          ctx.lineTo(9, 10);
        } else {
          ctx.moveTo(-4, -8);
          ctx.lineTo(5, -8);
          ctx.lineTo(1, -15);
        }
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'nmos':
      case 'pmos': {
        const isPmos = comp.type === 'pmos';
        const cG = vCol(pv.gate || 0);
        const cD = vCol(pv.drain || 0);
        const cS = vCol(pv.source || 0);

        ctx.fillStyle = isPro ? 'transparent' : 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = isPro ? 1.4 : 2;
        ctx.beginPath();
        ctx.arc(2, 0, 22, 0, Math.PI * 2);
        if (!isPro) ctx.fill();
        ctx.stroke();

        // Gate
        ctx.strokeStyle = cG;
        ctx.lineWidth = leadWidth;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(isPmos ? -15 : -10, 0);
        ctx.moveTo(-10, -13);
        ctx.lineTo(-10, 13);
        ctx.stroke();

        if (isPmos) {
          // Burbuja inversora de Gate para PMOS
          ctx.fillStyle = '#070a10';
          ctx.strokeStyle = isPro ? symStroke : cG;
          ctx.lineWidth = isPro ? 1.5 : 1.9;
          ctx.beginPath();
          ctx.arc(-12.5, 0, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Canal aislado
        ctx.strokeStyle = isPro ? symStroke : '#e2e8f0';
        ctx.lineWidth = isPro ? 2.0 : 2.8;
        ctx.beginPath();
        ctx.moveTo(-4, -14);
        ctx.lineTo(-4, 14);
        ctx.stroke();

        // Terminal superior (20, -40) e inferior (20, 40): NMOS tiene D arriba y S abajo; PMOS tiene S arriba y D abajo
        const topCol = isPmos ? cS : cD;
        const botCol = isPmos ? cD : cS;

        ctx.strokeStyle = topCol;
        ctx.lineWidth = leadWidth;
        ctx.beginPath();
        ctx.moveTo(-4, -10);
        ctx.lineTo(20, -10);
        ctx.lineTo(20, -40);
        ctx.stroke();

        ctx.strokeStyle = botCol;
        ctx.beginPath();
        ctx.moveTo(-4, 10);
        ctx.lineTo(20, 10);
        ctx.lineTo(20, 40);
        ctx.stroke();

        // Flecha de canal/sustrato para distinguir visualmente NMOS vs PMOS
        ctx.fillStyle = isPro ? symStroke : isPmos ? '#f472b6' : '#38bdf8';
        ctx.beginPath();
        if (isPmos) {
          // Flecha saliendo del canal en la rama superior (Source)
          ctx.moveTo(11, -10);
          ctx.lineTo(4, -13.5);
          ctx.lineTo(4, -6.5);
        } else {
          // Flecha entrando al canal en la rama inferior (Source)
          ctx.moveTo(2, 10);
          ctx.lineTo(9, 6.5);
          ctx.lineTo(9, 13.5);
        }
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'opamp': {
        const cInP = vCol(pv.in_pos || 0);
        const cInN = vCol(pv.in_neg || 0);
        const cOut = vCol(pv.out || 0);

        ctx.strokeStyle = cInP;
        ctx.beginPath();
        ctx.moveTo(-40, -20);
        ctx.lineTo(-20, -20);
        ctx.stroke();

        ctx.strokeStyle = cInN;
        ctx.beginPath();
        ctx.moveTo(-40, 20);
        ctx.lineTo(-20, 20);
        ctx.stroke();

        ctx.strokeStyle = cOut;
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.moveTo(-20, -28);
        ctx.lineTo(-20, 28);
        ctx.lineTo(24, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isPro ? symStroke : '#34d399';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('+', -16, -15);
        ctx.fillStyle = isPro ? symStroke : '#f87171';
        ctx.fillText('-', -16, 24);
        break;
      }

      case 'switch_spst':
      case 'push_button': {
        const closed = p.closed === true || p.closed === 'true';
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-16, 0);
        ctx.stroke();

        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        // Contactos
        ctx.fillStyle = isPro ? symStroke : '#e2e8f0';
        ctx.beginPath();
        ctx.arc(-16, 0, isPro ? 2.5 : 3.5, 0, Math.PI * 2);
        ctx.arc(16, 0, isPro ? 2.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Palanca / Botón
        ctx.strokeStyle = isPro ? symStroke : closed ? '#10b981' : '#f59e0b';
        ctx.lineWidth = isPro ? 1.8 : 3;
        ctx.beginPath();
        if (comp.type === 'push_button') {
          const yBar = closed ? -2 : -11;
          ctx.moveTo(-18, yBar);
          ctx.lineTo(18, yBar);
          ctx.moveTo(0, yBar);
          ctx.lineTo(0, yBar - 8);
          ctx.moveTo(-8, yBar - 8);
          ctx.lineTo(8, yBar - 8);
        } else {
          ctx.moveTo(-16, 0);
          if (closed) {
            ctx.lineTo(16, 0);
          } else {
            ctx.lineTo(13, -15);
          }
        }
        ctx.stroke();
        if (closed) drawInternalDots(-40, 40);
        break;
      }

      case 'switch_spdt': {
        const pos = Number(p.position) === 1 ? 1 : 0;
        const cCom = vCol(pv.com || 0);
        const cB1 = vCol(pv.b1 || 0);
        const cB2 = vCol(pv.b2 || 0);

        ctx.strokeStyle = cCom;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-16, 0);
        ctx.stroke();

        ctx.strokeStyle = cB1;
        ctx.beginPath();
        ctx.moveTo(16, -14);
        ctx.lineTo(40, -20);
        ctx.stroke();

        ctx.strokeStyle = cB2;
        ctx.beginPath();
        ctx.moveTo(16, 14);
        ctx.lineTo(40, 20);
        ctx.stroke();

        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.lineWidth = isPro ? 1.8 : 3;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(16, pos === 0 ? -14 : 14);
        ctx.stroke();
        break;
      }

      case 'logic_in':
      case 'logic_clock':
      case 'logic_probe': {
        const isProbe = comp.type === 'logic_probe';
        const isClock = comp.type === 'logic_clock';
        const vPin = isProbe ? (pv.in || 0) : (pv.out || 0);
        const isHigh = isClock ? comp._clockState === 1 : (isProbe ? vPin >= (p.threshold || 2.5) : Number(p.state) === 1);

        ctx.strokeStyle = vCol(vPin);
        ctx.beginPath();
        if (isProbe) {
          ctx.moveTo(-20, 0);
          ctx.lineTo(-12, 0);
        } else {
          ctx.moveTo(12, 0);
          ctx.lineTo(20, 0);
        }
        ctx.stroke();

        ctx.fillStyle = isPro ? '#070a10' : isHigh ? 'rgba(16, 185, 129, 0.25)' : '#0f172a';
        ctx.strokeStyle = isPro ? symStroke : isHigh ? '#10b981' : '#64748b';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-14, -14, 28, 28, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isPro ? symStroke : isHigh ? '#34d399' : '#94a3b8';
        ctx.font = 'bold 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isClock ? '⎍' : (isHigh ? '1' : '0'), 0, 1);
        break;
      }

      case 'gate_and':
      case 'gate_or':
      case 'gate_not':
      case 'gate_nand':
      case 'gate_xor': {
        const isHigh = comp._logicOut === 1;
        // Entradas
        if (comp.type === 'gate_not') {
          ctx.strokeStyle = vCol(pv.in1 || 0);
          ctx.beginPath();
          ctx.moveTo(-40, 0);
          ctx.lineTo(-18, 0);
          ctx.stroke();
        } else {
          ctx.strokeStyle = vCol(pv.in1 || 0);
          ctx.beginPath();
          ctx.moveTo(-40, -20);
          ctx.lineTo(-18, -20);
          ctx.stroke();
          ctx.strokeStyle = vCol(pv.in2 || 0);
          ctx.beginPath();
          ctx.moveTo(-40, 20);
          ctx.lineTo(-18, 20);
          ctx.stroke();
        }

        // Salida
        ctx.strokeStyle = vCol(pv.out || 0);
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        // Cuerpo de la compuerta
        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : isHigh ? '#10b981' : '#38bdf8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-18, -24, 38, 48, 8);
        ctx.fill();
        ctx.stroke();

        const labels = {
          gate_and: '&',
          gate_or: '≥1',
          gate_not: '1',
          gate_nand: '&̅',
          gate_xor: '=1'
        };
        ctx.fillStyle = isPro ? symStroke : '#f1f5f9';
        ctx.font = 'bold 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labels[comp.type] || 'G', 0, 0);

        if (comp.type === 'gate_not' || comp.type === 'gate_nand') {
          ctx.fillStyle = '#070a10';
          ctx.beginPath();
          ctx.arc(23, 0, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'voltmeter':
      case 'ammeter': {
        const isV = comp.type === 'voltmeter';
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-20, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : isV ? '#38bdf8' : '#facc15';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isPro ? symStroke : isV ? '#38bdf8' : '#facc15';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isV ? 'V' : 'A', 0, 0);
        if (!isV) drawInternalDots(-40, 40);
        break;
      }

      case 'osc_probe': {
        const chColor = isPro ? symStroke : (p.channelColor || '#38bdf8');
        ctx.strokeStyle = chColor;
        ctx.lineWidth = isPro ? 1.5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 20);
        ctx.lineTo(0, 4);
        ctx.stroke();

        ctx.fillStyle = isPro ? '#070a10' : chColor;
        ctx.beginPath();
        ctx.roundRect(-18, -16, 36, 20, 6);
        ctx.fill();
        if (isPro) ctx.stroke();

        ctx.fillStyle = isPro ? symStroke : '#070a10';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(comp.name || 'CH', 0, -6);
        break;
      }

      case 'net_label': {
        const netName = String(p.netName || 'VCC').trim().toUpperCase();
        const vPin = pv.p0 || 0;
        const flagCol = vCol(vPin);

        ctx.strokeStyle = flagCol;
        ctx.lineWidth = isPro ? 1.5 : 2.4;
        ctx.beginPath();
        ctx.moveTo(0, 20);
        ctx.lineTo(0, 5);
        ctx.stroke();

        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        const tw = Math.max(28, ctx.measureText(netName).width + 12);
        const hw = tw / 2;

        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = flagCol;
        ctx.lineWidth = isPro ? 1.4 : 1.9;
        ctx.beginPath();
        ctx.moveTo(0, 6);
        ctx.lineTo(-hw, -1);
        ctx.lineTo(-hw, -16);
        ctx.lineTo(hw, -16);
        ctx.lineTo(hw, -1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isPro ? symStroke : '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(netName, 0, -8);
        break;
      }

      case 'ldr': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-20, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        const lightRatio = Math.max(0, Math.min(1, Number(p.lightLevel ?? 60) / 100));
        if (!isPro && lightRatio > 0.05) {
          const gRad = 18 + lightRatio * 14;
          const grad = ctx.createRadialGradient(0, 0, 3, 0, 0, gRad);
          grad.addColorStop(0, `rgba(250, 204, 21, ${0.42 * lightRatio})`);
          grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, gRad, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = isPro ? 'transparent' : 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = isPro ? '#64748b' : lightRatio > 0.2 ? '#facc15' : '#64748b';
        ctx.lineWidth = isPro ? 1.4 : 1.9;
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        if (!isPro) ctx.fill();
        ctx.stroke();

        // Zigzag interno
        ctx.strokeStyle = isPro ? symStroke : '#10b981';
        ctx.lineWidth = isPro ? 1.5 : 2.2;
        ctx.beginPath();
        ctx.moveTo(-15, 0);
        ctx.lineTo(-11, -6);
        ctx.lineTo(-5, 6);
        ctx.lineTo(0, -6);
        ctx.lineTo(5, 6);
        ctx.lineTo(11, -6);
        ctx.lineTo(15, 0);
        ctx.stroke();

        // Flechas de luz incidentes
        ctx.strokeStyle = isPro ? symStroke : '#facc15';
        ctx.lineWidth = isPro ? 1.3 : 1.7;
        ctx.beginPath();
        ctx.moveTo(-16, -24);
        ctx.lineTo(-8, -16);
        ctx.moveTo(-6, -24);
        ctx.lineTo(2, -16);
        ctx.stroke();
        drawInternalDots(-40, 40);
        break;
      }

      case 'thermistor': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-20, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        const temp = Number(p.temperature ?? 25);
        const bodyCol = isPro ? symStroke : temp >= 50 ? '#fb923c' : temp <= 5 ? '#38bdf8' : '#10b981';

        ctx.strokeStyle = bodyCol;
        ctx.lineWidth = isPro ? 1.6 : 2.5;
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(-15, -8);
        ctx.lineTo(-9, 8);
        ctx.lineTo(-3, -8);
        ctx.lineTo(3, 8);
        ctx.lineTo(9, -8);
        ctx.lineTo(15, 8);
        ctx.lineTo(20, 0);
        ctx.stroke();

        // Línea diagonal característica de termistor (-t°)
        ctx.strokeStyle = isPro ? '#94a3b8' : '#cbd5e1';
        ctx.lineWidth = isPro ? 1.3 : 1.8;
        ctx.beginPath();
        ctx.moveTo(-14, 14);
        ctx.lineTo(-6, 14);
        ctx.lineTo(12, -14);
        ctx.stroke();
        drawInternalDots(-40, 40);
        break;
      }

      case 'buzzer': {
        ctx.strokeStyle = c1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-16, 0);
        ctx.stroke();
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        const active = Boolean(comp._buzzActive && !comp.burned);
        ctx.fillStyle = isPro ? '#070a10' : active ? 'rgba(56, 189, 248, 0.2)' : '#0f172a';
        ctx.strokeStyle = isPro ? symStroke : active ? '#38bdf8' : '#94a3b8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.stroke();

        if (!isPro && active) {
          const pulse = ((performance.now() * 0.01) % 1);
          ctx.strokeStyle = `rgba(56, 189, 248, ${1 - pulse})`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, 18 + pulse * 12, -Math.PI * 0.75, -Math.PI * 0.25);
          ctx.stroke();
        }
        drawInternalDots(-40, 40);
        break;
      }

      case 'diode_bridge': {
        // Rombo entre (-40,0), (0,40), (40,0), (0,-40)
        const cAc1 = vCol(pv.ac1 || 0);
        const cAc2 = vCol(pv.ac2 || 0);
        const cPos = vCol(pv.pos || 0);
        const cNeg = vCol(pv.neg || 0);

        ctx.fillStyle = isPro ? '#070a10' : 'rgba(15, 23, 42, 0.88)';
        ctx.strokeStyle = isPro ? symStroke : '#475569';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.moveTo(-36, 0);
        ctx.lineTo(0, -36);
        ctx.lineTo(36, 0);
        ctx.lineTo(0, 36);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Patas a los 4 pines
        ctx.strokeStyle = cAc1;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-32, 0);
        ctx.stroke();

        ctx.strokeStyle = cAc2;
        ctx.beginPath();
        ctx.moveTo(0, -40);
        ctx.lineTo(0, -32);
        ctx.stroke();

        ctx.strokeStyle = cPos;
        ctx.beginPath();
        ctx.moveTo(32, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.strokeStyle = cNeg;
        ctx.beginPath();
        ctx.moveTo(0, 40);
        ctx.lineTo(0, 32);
        ctx.stroke();

        // Símbolo de diodo central y marcas ~ / + / -
        ctx.fillStyle = isPro ? symStroke : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(-8, -8);
        ctx.lineTo(-8, 8);
        ctx.lineTo(8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = isPro ? symStroke : '#f8fafc';
        ctx.lineWidth = isPro ? 1.6 : 2.2;
        ctx.beginPath();
        ctx.moveTo(8, -8);
        ctx.lineTo(8, 8);
        ctx.stroke();

        ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isPro ? symStroke : '#10b981';
        ctx.fillText('+', 23, 0);
        ctx.fillStyle = isPro ? symStroke : '#f87171';
        ctx.fillText('-', 0, 23);
        ctx.fillStyle = isPro ? symStroke : '#38bdf8';
        ctx.fillText('~', -23, 0);
        ctx.fillText('~', 0, -23);
        break;
      }

      case 'voltage_regulator': {
        const cIn = vCol(pv.vin || 0);
        const cOut = vCol(pv.vout || 0);
        const cGnd = vCol(pv.gnd || 0);

        ctx.strokeStyle = cIn;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(-24, 0);
        ctx.stroke();

        ctx.strokeStyle = cOut;
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();

        ctx.strokeStyle = cGnd;
        ctx.beginPath();
        ctx.moveTo(0, 20);
        ctx.lineTo(0, 40);
        ctx.stroke();

        // Encapsulado TO-220
        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-24, -18, 48, 38, 6);
        ctx.fill();
        ctx.stroke();

        // Aleta disipadora superior
        ctx.fillStyle = '#334155';
        ctx.fillRect(-18, -23, 36, 5);

        ctx.fillStyle = isPro ? symStroke : '#f8fafc';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Number(p.regVoltage) || 5}V`, 0, -4);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '8px "JetBrains Mono", monospace';
        ctx.fillText('IN  GND  OUT', 0, 10);
        break;
      }

      case 'optocoupler': {
        const cA = vCol(pv.anode || 0);
        const cK = vCol(pv.cathode || 0);
        const cC = vCol(pv.collector || 0);
        const cE = vCol(pv.emitter || 0);

        ctx.strokeStyle = cA;
        ctx.beginPath();
        ctx.moveTo(-40, -20);
        ctx.lineTo(-24, -20);
        ctx.stroke();
        ctx.strokeStyle = cK;
        ctx.beginPath();
        ctx.moveTo(-40, 20);
        ctx.lineTo(-24, 20);
        ctx.stroke();
        ctx.strokeStyle = cC;
        ctx.beginPath();
        ctx.moveTo(24, -20);
        ctx.lineTo(40, -20);
        ctx.stroke();
        ctx.strokeStyle = cE;
        ctx.beginPath();
        ctx.moveTo(24, 20);
        ctx.lineTo(40, 20);
        ctx.stroke();

        const activeOpto = (comp._ledCurrent || 0) > 0.0005;
        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : activeOpto ? '#10b981' : '#64748b';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-24, -26, 48, 52, 7);
        ctx.fill();
        ctx.stroke();

        // LED interno izquierdo + flechas ópticas + fototransistor derecho
        ctx.strokeStyle = isPro ? symStroke : activeOpto ? '#34d399' : '#94a3b8';
        ctx.lineWidth = isPro ? 1.4 : 1.8;
        ctx.beginPath();
        ctx.moveTo(-14, -8);
        ctx.lineTo(-14, 8);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = isPro ? '#94a3b8' : activeOpto ? '#facc15' : '#475569';
        ctx.beginPath();
        ctx.moveTo(-4, -5);
        ctx.lineTo(4, -5);
        ctx.moveTo(-4, 5);
        ctx.lineTo(4, 5);
        ctx.stroke();

        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(8, -10);
        ctx.lineTo(8, 10);
        ctx.moveTo(8, -5);
        ctx.lineTo(16, -14);
        ctx.moveTo(8, 5);
        ctx.lineTo(16, 14);
        ctx.stroke();
        break;
      }

      case 'relay_spdt': {
        const energized = Boolean(comp._energized);
        const cCoil1 = vCol(pv.coil1 || 0);
        const cCoil2 = vCol(pv.coil2 || 0);
        const cCom = vCol(pv.com || 0);
        const cNo = vCol(pv.no || 0);
        const cNc = vCol(pv.nc || 0);

        // Terminales
        ctx.strokeStyle = cCoil1;
        ctx.beginPath();
        ctx.moveTo(-40, -20);
        ctx.lineTo(-26, -20);
        ctx.stroke();
        ctx.strokeStyle = cCoil2;
        ctx.beginPath();
        ctx.moveTo(-40, 20);
        ctx.lineTo(-26, 20);
        ctx.stroke();
        ctx.strokeStyle = cCom;
        ctx.beginPath();
        ctx.moveTo(0, 40);
        ctx.lineTo(0, 26);
        ctx.stroke();
        ctx.strokeStyle = cNo;
        ctx.beginPath();
        ctx.moveTo(26, -20);
        ctx.lineTo(40, -20);
        ctx.stroke();
        ctx.strokeStyle = cNc;
        ctx.beginPath();
        ctx.moveTo(26, 20);
        ctx.lineTo(40, 20);
        ctx.stroke();

        // Carcasa del relé
        ctx.fillStyle = isPro ? '#070a10' : energized ? 'rgba(16, 185, 129, 0.12)' : 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = isPro ? symStroke : energized ? '#10b981' : '#64748b';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-26, -26, 52, 52, 7);
        ctx.fill();
        ctx.stroke();

        // Bobina izquierda
        ctx.strokeStyle = isPro ? symStroke : energized ? '#34d399' : '#94a3b8';
        ctx.lineWidth = isPro ? 1.5 : 2;
        ctx.beginPath();
        ctx.rect(-20, -14, 12, 28);
        ctx.moveTo(-20, -10);
        ctx.lineTo(-8, 10);
        ctx.stroke();

        // Conmutador móvil derecho desde COM (0, 20) hacia NO (18, -14) o NC (18, 14)
        ctx.strokeStyle = isPro ? symStroke : '#facc15';
        ctx.lineWidth = isPro ? 1.8 : 2.6;
        ctx.beginPath();
        ctx.moveTo(4, 18);
        if (energized) {
          ctx.lineTo(18, -14);
        } else {
          ctx.lineTo(18, 14);
        }
        ctx.stroke();

        ctx.fillStyle = isPro ? symStroke : '#e2e8f0';
        ctx.beginPath();
        ctx.arc(18, -14, 2.5, 0, Math.PI * 2);
        ctx.arc(18, 14, 2.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'ne555': {
        const isHigh = comp._timerState === 1;
        // Patas en (-40,-20), (-40,0), (-40,20), (0,-40), (0,40), (40,0)
        for (const pin of def.pins) {
          const px = pin.x * GRID_SIZE;
          const py = pin.y * GRID_SIZE;
          ctx.strokeStyle = vCol(pv[pin.id] || 0);
          ctx.lineWidth = leadWidth;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(Math.sign(px) * Math.min(Math.abs(px), 26), Math.sign(py) * Math.min(Math.abs(py), 28));
          ctx.stroke();
        }

        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : isHigh ? '#10b981' : '#38bdf8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-26, -28, 52, 56, 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isPro ? symStroke : '#f8fafc';
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('NE555', 2, 0);

        ctx.font = '7.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'left';
        ctx.fillText('DIS', -22, -18);
        ctx.fillText('THR', -22, 0);
        ctx.fillText('TRG', -22, 18);
        ctx.textAlign = 'right';
        ctx.fillStyle = isPro ? symStroke : isHigh ? '#34d399' : '#38bdf8';
        ctx.fillText('OUT', 22, 0);
        break;
      }

      case 'seven_seg': {
        for (const pin of def.pins) {
          const px = pin.x * GRID_SIZE;
          const py = pin.y * GRID_SIZE;
          ctx.strokeStyle = vCol(pv[pin.id] || 0);
          ctx.lineWidth = leadWidth;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(Math.sign(px) * Math.min(Math.abs(px), 22), Math.sign(py) * Math.min(Math.abs(py), 28));
          ctx.stroke();
        }

        ctx.fillStyle = '#050811';
        ctx.strokeStyle = isPro ? symStroke : '#475569';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-22, -28, 44, 56, 6);
        ctx.fill();
        ctx.stroke();

        const segColorMap = {
          red: '#ef4444',
          green: '#10b981',
          cyan: '#06b6d4',
          yellow: '#facc15'
        };
        const activeCol = isPro ? symStroke : (segColorMap[p.color] || '#ef4444');
        const offCol = 'rgba(148, 163, 184, 0.14)';

        // Tabla de 7 segmentos [a,b,c,d,e,f,g] para dígitos 0..15 (0..F)
        const masks = [
          0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07,
          0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71
        ];
        const digit = (comp._hexDigit || 0) & 0x0f;
        const m = masks[digit];

        const segCoords = [
          [-9, -18, 9, -18], // a (top)
          [10, -16, 10, -2], // b (top-right)
          [10, 2, 10, 16],   // c (bot-right)
          [-9, 18, 9, 18],   // d (bottom)
          [-10, 2, -10, 16], // e (bot-left)
          [-10, -16, -10, -2], // f (top-left)
          [-9, 0, 9, 0]      // g (middle)
        ];

        ctx.lineCap = 'round';
        ctx.lineWidth = isPro ? 2.2 : 3.2;
        for (let s = 0; s < 7; s++) {
          const on = (m & (1 << s)) !== 0;
          ctx.strokeStyle = on ? activeCol : offCol;
          ctx.shadowColor = !isPro && on ? activeCol : 'transparent';
          ctx.shadowBlur = !isPro && on ? 6 : 0;
          ctx.beginPath();
          ctx.moveTo(segCoords[s][0], segCoords[s][1]);
          ctx.lineTo(segCoords[s][2], segCoords[s][3]);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
        break;
      }

      case 'counter_4bit': {
        for (const pin of def.pins) {
          const px = pin.x * GRID_SIZE;
          const py = pin.y * GRID_SIZE;
          ctx.strokeStyle = vCol(pv[pin.id] || 0);
          ctx.lineWidth = leadWidth;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(Math.sign(px) * Math.min(Math.abs(px), 24), Math.sign(py) * Math.min(Math.abs(py), 28));
          ctx.stroke();
        }

        const cnt = (comp._count || 0) & 0x0f;
        ctx.fillStyle = '#070a10';
        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.lineWidth = bodyWidth;
        ctx.beginPath();
        ctx.roundRect(-24, -28, 48, 56, 6);
        ctx.fill();
        ctx.stroke();

        // Símbolo de entrada de reloj por flanco '>' en CLK (-24, -20)
        ctx.strokeStyle = isPro ? symStroke : '#38bdf8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-24, -23);
        ctx.lineTo(-19, -20);
        ctx.lineTo(-24, -17);
        ctx.stroke();

        ctx.font = '7.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('CLK', -17, -20);
        ctx.fillText('RST', -21, 20);

        ctx.textAlign = 'right';
        ctx.fillStyle = isPro ? symStroke : cnt & 1 ? '#34d399' : '#64748b';
        ctx.fillText('Q0', 21, -20);
        ctx.fillStyle = isPro ? symStroke : cnt & 2 ? '#34d399' : '#64748b';
        ctx.fillText('Q1', 21, 0);
        ctx.fillStyle = isPro ? symStroke : cnt & 4 ? '#34d399' : '#64748b';
        ctx.fillText('Q2', 21, 20);

        ctx.textAlign = 'center';
        ctx.fillStyle = isPro ? symStroke : cnt & 8 ? '#34d399' : '#64748b';
        ctx.fillText('Q3', 0, 22);

        // Valor hexadecimal actual en el centro del contador
        ctx.fillStyle = isPro ? symStroke : '#facc15';
        ctx.font = 'bold 12px "JetBrains Mono", monospace';
        ctx.fillText(cnt.toString(16).toUpperCase(), -1, -2);
        break;
      }
    }
  }

  buildLabelObstacles(appState) {
    const nodeBoxes = [];
    const seenNodes = new Set();
    const segments = [];
    const compBoxes = [];

    const addNodeBox = (px, py, r = 10) => {
      const key = `${Math.round(px)},${Math.round(py)}`;
      if (seenNodes.has(key)) return;
      seenNodes.add(key);
      nodeBoxes.push({ x1: px - r, y1: py - r, x2: px + r, y2: py + r });
    };

    for (const c of appState.components || []) {
      const def = window.ProtoSim.COMPONENT_LIBRARY[c.type];
      if (!def) continue;
      const cx = c.gx * GRID_SIZE;
      const cy = c.gy * GRID_SIZE;
      compBoxes.push({
        id: c.id,
        x1: cx - 21,
        y1: cy - 21,
        x2: cx + 21,
        y2: cy + 21
      });
      for (const p of def.pins) {
        const wp = window.ProtoSim.getPinWorldGrid(c, p);
        const px = wp.gx * GRID_SIZE;
        const py = wp.gy * GRID_SIZE;
        addNodeBox(px, py, 10);
        segments.push({ x1: cx, y1: cy, x2: px, y2: py });
      }
    }

    for (const w of appState.wires || []) {
      const x1 = w.gx1 * GRID_SIZE;
      const y1 = w.gy1 * GRID_SIZE;
      const x2 = w.gx2 * GRID_SIZE;
      const y2 = w.gy2 * GRID_SIZE;
      addNodeBox(x1, y1, 9);
      addNodeBox(x2, y2, 9);
      segments.push({ x1, y1, x2, y2 });
    }

    return { nodeBoxes, segments, compBoxes };
  }

  drawComponentLabels(ctx, comp, def, appState) {
    const p = comp.props || {};
    const f = window.ProtoSim.formatSI;
    let line1 = comp.name || def.prefix;
    let line2 = '';

    switch (comp.type) {
      case 'dc_voltage':
        line2 = f(p.voltage, 'V');
        break;
      case 'ac_voltage':
        line2 = `${f(p.amplitude, 'V')} @ ${f(p.frequency, 'Hz', 0)}`;
        break;
      case 'pulse_source':
        line2 = `${f(p.vHigh, 'V')} @ ${f(p.frequency, 'Hz', 0)} (${Math.round(Number(p.dutyCycle ?? 50))}%)`;
        break;
      case 'transformer':
        line2 = `N2/N1 = ${Number(p.ratio || 0.5)}x`;
        break;
      case 'current_source':
        line2 = f(p.current, 'A');
        break;
      case 'resistor':
        line2 = f(p.resistance, 'Ω');
        break;
      case 'potentiometer':
        line2 = `${f(p.totalResistance || p.resistance || 1000, 'Ω')} (${Math.round((p.wiper !== undefined ? p.wiper : p.position || 0.5) * 100)}%)`;
        break;
      case 'capacitor':
        line2 = f(p.capacitance, 'F');
        break;
      case 'inductor':
        line2 = f(p.inductance, 'H');
        break;
      case 'zener':
        line2 = `Vz=${f(p.vz, 'V', 1)}`;
        break;
      case 'voltmeter':
        line1 = f(comp.vDiff || 0, 'V');
        line2 = 'Voltímetro';
        break;
      case 'ammeter':
        line1 = f(comp.current || 0, 'A');
        line2 = 'Amperímetro';
        break;
      case 'osc_probe':
        line1 = f(comp.vDiff || 0, 'V');
        line2 = '';
        break;
      case 'net_label':
        return; // La etiqueta de red ya dibuja su propia bandera con el nombre
      case 'ldr':
        line2 = `${f(comp._effR || 6320, 'Ω')} (${Math.round(Number(p.lightLevel ?? 60))}%)`;
        break;
      case 'thermistor':
        line2 = `${f(comp._effR || 10000, 'Ω')} (${Number(p.temperature ?? 25)}°C)`;
        break;
      case 'buzzer':
        line2 = comp._buzzActive ? 'SONANDO' : `Umbral ${f(p.minVoltage || 3, 'V', 1)}`;
        break;
      case 'diode_bridge':
        line2 = `Puente 4D`;
        break;
      case 'voltage_regulator':
        line2 = `Salida ${f(p.regVoltage || 5, 'V', 1)}`;
        break;
      case 'optocoupler':
        line2 = `CTR ${Number(p.ctr) || 100}%`;
        break;
      case 'relay_spdt':
        line2 = comp._energized ? 'ACTIVO (NO)' : `Reposo (NC)`;
        break;
      case 'ne555':
        line2 = comp._timerState ? 'OUT: HIGH' : 'OUT: LOW';
        break;
      case 'seven_seg':
        line2 = `HEX: ${(comp._hexDigit || 0).toString(16).toUpperCase()}`;
        break;
      case 'counter_4bit':
        line2 = `Cuenta: ${comp._count || 0} (0x${((comp._count || 0) & 0x0f).toString(16).toUpperCase()})`;
        break;
    }

    ctx.save();
    const font1 = 'bold 11px "JetBrains Mono", monospace';
    const font2 = '500 10px "JetBrains Mono", monospace';
    const w1 = this._measureTextCached(ctx, font1, line1);
    let w2 = 0;
    if (line2) {
      w2 = this._measureTextCached(ctx, font2, line2);
    }

    const boxW = Math.ceil(Math.max(w1, w2)) + 10;
    const boxH = line2 ? 26 : 15;
    const cx = comp.gx * GRID_SIZE;
    const cy = comp.gy * GRID_SIZE;

    const placed = this._placedLabelRects || [];
    const posCacheKey = `${comp.id}:${boxW}:${boxH}:${placed.length}`;
    let cachedPos = this._labelPosCache.get(posCacheKey);

    if (!cachedPos) {
      // Candidatos de posición alrededor del componente: prioridad #1 a la IZQUIERDA del elemento
      const candidates = [
        { dx: -(24 + boxW / 2), dy: 0 }, // 1. Izquierda directa
        { dx: -(22 + boxW / 2), dy: -(16 + boxH / 2) }, // 2. Izquierda-Arriba
        { dx: -(22 + boxW / 2), dy: +(16 + boxH / 2) }, // 3. Izquierda-Abajo
        { dx: -(46 + boxW / 2), dy: 0 }, // 4. Izquierda más alejada (tras el pin)
        { dx: 0, dy: -(24 + boxH / 2) }, // 5. Arriba centrado
        { dx: 0, dy: +(24 + boxH / 2) }, // 6. Abajo centrado
        { dx: +(24 + boxW / 2), dy: 0 }, // 7. Derecha directa
        { dx: +(22 + boxW / 2), dy: -(16 + boxH / 2) }, // 8. Derecha-Arriba
        { dx: +(22 + boxW / 2), dy: +(16 + boxH / 2) }, // 9. Derecha-Abajo
        { dx: 0, dy: -(45 + boxH / 2) }, // 10. Arriba alejado
        { dx: 0, dy: +(45 + boxH / 2) }, // 11. Abajo alejado
        { dx: -(44 + boxW / 2), dy: -(24 + boxH / 2) } // 12. Diagonal Izquierda-Arriba alejada
      ];

      const obs = this._labelObstacles || { nodeBoxes: [], segments: [], compBoxes: [] };

      const rectsOverlap = (a, b, pad = 0) =>
        a.x1 - pad < b.x2 && a.x2 + pad > b.x1 && a.y1 - pad < b.y2 && a.y2 + pad > b.y1;

      const segHitsRect = (s, r, pad = 3) => {
        const rx1 = r.x1 - pad;
        const ry1 = r.y1 - pad;
        const rx2 = r.x2 + pad;
        const ry2 = r.y2 + pad;
        if (Math.max(s.x1, s.x2) < rx1 || Math.min(s.x1, s.x2) > rx2) return false;
        if (Math.max(s.y1, s.y2) < ry1 || Math.min(s.y1, s.y2) > ry2) return false;

        // Muestreo a lo largo del segmento para detectar cruce con la caja del texto
        const steps = 6;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const px = s.x1 + (s.x2 - s.x1) * t;
          const py = s.y1 + (s.y2 - s.y1) * t;
          if (px >= rx1 && px <= rx2 && py >= ry1 && py <= ry2) {
            return true;
          }
        }
        return false;
      };

      let bestCand = candidates[0];
      let bestRect = null;
      let bestScore = Infinity;

      for (let i = 0; i < candidates.length; i++) {
        const cand = candidates[i];
        const rect = {
          x1: cx + cand.dx - boxW / 2,
          y1: cy + cand.dy - boxH / 2,
          x2: cx + cand.dx + boxW / 2,
          y2: cy + cand.dy + boxH / 2
        };

        let score = i * 8; // Preferencia natural por la izquierda (índice 0)

        // Penalizar choque con nodos / pines
        for (const nb of obs.nodeBoxes) {
          if (rectsOverlap(rect, nb, 2)) {
            score += 600;
          }
        }

        // Penalizar choque con cuerpos de componentes
        for (const cb of obs.compBoxes) {
          if (rectsOverlap(rect, cb, 2)) {
            score += 750;
          }
        }

        // Penalizar choque con cables o patas de componentes
        for (const seg of obs.segments) {
          if (segHitsRect(seg, rect, 3)) {
            score += 450;
          }
        }

        // Penalizar choque con etiquetas ya ubicadas de otros componentes
        for (const lr of placed) {
          if (rectsOverlap(rect, lr, 3)) {
            score += 500;
          }
        }

        if (score < bestScore) {
          bestScore = score;
          bestCand = cand;
          bestRect = rect;
          if (score < 10) break; // Cero colisiones en posición prioritaria
        }
      }

      cachedPos = { dx: bestCand.dx, dy: bestCand.dy, rect: bestRect };
      this._labelPosCache.set(posCacheKey, cachedPos);
    }

    if (cachedPos.rect && this._placedLabelRects) {
      this._placedLabelRects.push(cachedPos.rect);
    }

    const drawX = cachedPos.dx;
    const drawY = cachedPos.dy;

    // Fondo sutil translúcido para máxima legibilidad sobre la grilla
    ctx.fillStyle = 'rgba(7, 10, 16, 0.78)';
    ctx.beginPath();
    ctx.roundRect(drawX - boxW / 2, drawY - boxH / 2, boxW, boxH, 4);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (line2) {
      ctx.font = 'bold 11px "JetBrains Mono", monospace';
      ctx.fillStyle =
        comp.type === 'voltmeter' || comp.type === 'ammeter' ? '#38bdf8' : '#e2e8f0';
      ctx.fillText(line1, drawX, drawY - 5.5);

      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(line2, drawX, drawY + 6.5);
    } else {
      ctx.font = 'bold 11px "JetBrains Mono", monospace';
      ctx.fillStyle =
        comp.type === 'voltmeter' || comp.type === 'ammeter' ? '#38bdf8' : '#e2e8f0';
      ctx.fillText(line1, drawX, drawY);
    }

    ctx.restore();
  }

  updateAndDrawSmoke(ctx, appState) {
    // Generar nuevas partículas en componentes quemados
    for (const c of appState.components) {
      if (c.burned && Math.random() < 0.35) {
        const cx = c.gx * GRID_SIZE;
        const cy = c.gy * GRID_SIZE;
        this.smokeParticles.push({
          x: cx + (Math.random() - 0.5) * 18,
          y: cy + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 0.5,
          vy: -0.6 - Math.random() * 0.8,
          r: 4 + Math.random() * 5,
          alpha: 0.75,
          isSpark: Math.random() < 0.25
        });
      }
    }

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const pt = this.smokeParticles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.r += 0.15;
      pt.alpha -= 0.018;
      if (pt.alpha <= 0) {
        this.smokeParticles.splice(i, 1);
        continue;
      }

      ctx.save();
      if (pt.isSpark) {
        ctx.fillStyle = `rgba(251, 146, 60, ${pt.alpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(148, 163, 184, ${pt.alpha * 0.55})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

window.ProtoSim.GRID_SIZE = GRID_SIZE;
window.ProtoSim.voltageToColor = voltageToColor;
window.ProtoSim.CircuitRenderer = CircuitRenderer;


