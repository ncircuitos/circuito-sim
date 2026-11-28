// Coordenadas de pines en unidades de grilla (GRID = 20px).
// Un componente de 2 terminales estándar tiene pines en (-2, 0) y (2, 0) -> largo = 80px.
const COMPONENT_LIBRARY = {
  // ================= FUENTES =================
  gnd: {
    type: 'gnd',
    name: 'Tierra (GND)',
    shortTag: '0V Ref',
    category: 'sources',
    prefix: 'GND',
    pins: [
      { id: 'p0', name: 'GND', x: 0, y: -1 }
    ],
    defaults: {},
    props: []
  },

  dc_voltage: {
    type: 'dc_voltage',
    name: 'Fuente DC (Batería)',
    shortTag: 'Tensión DC',
    category: 'sources',
    prefix: 'V',
    pins: [
      { id: 'pos', name: '+', x: -2, y: 0 },
      { id: 'neg', name: '-', x: 2, y: 0 }
    ],
    defaults: {
      voltage: 9,
      maxCurrent: 5.0
    },
    props: [
      { key: 'voltage', label: 'Tensión (DC)', unit: 'V', min: 0.5, max: 48, step: 0.5, log: false },
      { key: 'maxCurrent', label: 'Corriente Máx.', unit: 'A', min: 0.1, max: 20, step: 0.1, log: false }
    ]
  },

  ac_voltage: {
    type: 'ac_voltage',
    name: 'Generador AC / Funciones',
    shortTag: 'Senoidal / Cuad.',
    category: 'sources',
    prefix: 'AC',
    pins: [
      { id: 'pos', name: '~+', x: -2, y: 0 },
      { id: 'neg', name: '~-', x: 2, y: 0 }
    ],
    defaults: {
      amplitude: 10,
      frequency: 60,
      waveform: 'sine', // sine, square, triangle
      offset: 0
    },
    props: [
      { key: 'amplitude', label: 'Amplitud Pico', unit: 'V', min: 0.5, max: 50, step: 0.5 },
      { key: 'frequency', label: 'Frecuencia', unit: 'Hz', min: 5, max: 500, step: 5 },
      {
        key: 'waveform',
        label: 'Forma de Onda',
        type: 'select',
        options: [
          { value: 'sine', label: 'Senoidal (~)' },
          { value: 'square', label: 'Cuadrada (⊓⊔)' },
          { value: 'triangle', label: 'Triangular (∧∨)' }
        ]
      },
      { key: 'offset', label: 'Offset DC', unit: 'V', min: -15, max: 15, step: 0.5 }
    ]
  },

  current_source: {
    type: 'current_source',
    name: 'Fuente de Corriente',
    shortTag: 'Corriente DC',
    category: 'sources',
    prefix: 'I',
    pins: [
      { id: 'in', name: 'IN', x: -2, y: 0 },
      { id: 'out', name: 'OUT', x: 2, y: 0 }
    ],
    defaults: {
      current: 0.02
    },
    props: [
      { key: 'current', label: 'Corriente', unit: 'A', min: 0.001, max: 1.0, step: 0.001 }
    ]
  },

  pulse_source: {
    type: 'pulse_source',
    name: 'Fuente de Pulso / PWM',
    shortTag: 'Pulsos / Escalón',
    category: 'sources',
    prefix: 'VP',
    pins: [
      { id: 'pos', name: '+', x: -2, y: 0 },
      { id: 'neg', name: '-', x: 2, y: 0 }
    ],
    defaults: {
      vLow: 0,
      vHigh: 5,
      frequency: 50,
      dutyCycle: 50,
      delay: 0
    },
    props: [
      { key: 'vHigh', label: 'Nivel Alto (VHigh)', unit: 'V', min: -24, max: 48, step: 0.5, presets: [3.3, 5.0, 9.0, 12.0] },
      { key: 'vLow', label: 'Nivel Bajo (VLow)', unit: 'V', min: -24, max: 24, step: 0.5, presets: [0, -5, -12] },
      { key: 'frequency', label: 'Frecuencia', unit: 'Hz', min: 1, max: 1000, step: 1, log: true, presets: [10, 50, 100, 500] },
      { key: 'dutyCycle', label: 'Ciclo de Trabajo (Duty)', unit: '%', min: 5, max: 95, step: 5, presets: [10, 25, 50, 75, 90] },
      { key: 'delay', label: 'Retardo Inicial (Delay)', unit: 'ms', min: 0, max: 500, step: 5, presets: [0, 5, 10, 50] }
    ]
  },

  net_label: {
    type: 'net_label',
    name: 'Etiqueta de Red (Net)',
    shortTag: 'Une Nodos por Nombre',
    category: 'sources',
    prefix: 'NET',
    pins: [
      { id: 'p0', name: 'NET', x: 0, y: 1 }
    ],
    defaults: {
      netName: 'VCC'
    },
    props: [
      {
        key: 'netName',
        label: 'Nombre de Red (Conecta etiquetas iguales)',
        type: 'text',
        presets: ['VCC', 'V_IN', 'V_OUT', 'CLK', 'NODO_A', 'NODO_B']
      }
    ]
  },

  // ================= PASIVOS =================
  resistor: {
    type: 'resistor',
    name: 'Resistencia',
    shortTag: 'Resistor (Ω)',
    category: 'passives',
    prefix: 'R',
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      resistance: 220,
      maxPower: 0.5
    },
    props: [
      { key: 'resistance', label: 'Resistencia', unit: 'Ω', min: 1, max: 1000000, step: 1, log: true, presets: [10, 100, 220, 470, 1000, 4700, 10000, 100000] },
      { key: 'maxPower', label: 'Potencia Máx.', unit: 'W', min: 0.125, max: 10, step: 0.125, presets: [0.25, 0.5, 1, 5] }
    ]
  },

  potentiometer: {
    type: 'potentiometer',
    name: 'Potenciómetro',
    shortTag: 'Resistor Variable',
    category: 'passives',
    prefix: 'VR',
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'wiper', name: 'W', x: 0, y: -2 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      resistance: 10000,
      position: 0.5, // 0.0 to 1.0
      maxPower: 0.5
    },
    props: [
      { key: 'position', label: 'Posición Cursor', unit: '', min: 0.01, max: 0.99, step: 0.01 },
      { key: 'resistance', label: 'Resistencia Total', unit: 'Ω', min: 100, max: 1000000, step: 100, log: true, presets: [1000, 5000, 10000, 50000, 100000] },
      { key: 'maxPower', label: 'Potencia Máx.', unit: 'W', min: 0.25, max: 5, step: 0.25 }
    ]
  },

  capacitor: {
    type: 'capacitor',
    name: 'Capacitor',
    shortTag: 'Condensador (F)',
    category: 'passives',
    prefix: 'C',
    pins: [
      { id: 'a', name: '+', x: -2, y: 0 },
      { id: 'b', name: '-', x: 2, y: 0 }
    ],
    defaults: {
      capacitance: 0.000047, // 47 uF
      maxVoltage: 35
    },
    props: [
      { key: 'capacitance', label: 'Capacitancia', unit: 'F', min: 1e-9, max: 0.01, step: 1e-6, log: true, presets: [1e-7, 1e-6, 1e-5, 4.7e-5, 1e-4, 1e-3] },
      { key: 'maxVoltage', label: 'Tensión Máx.', unit: 'V', min: 6.3, max: 100, step: 1, presets: [10, 16, 25, 35, 50] }
    ]
  },

  inductor: {
    type: 'inductor',
    name: 'Inductor (Bobina)',
    shortTag: 'Bobina (H)',
    category: 'passives',
    prefix: 'L',
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      inductance: 0.05, // 50 mH
      maxCurrent: 2.0
    },
    props: [
      { key: 'inductance', label: 'Inductancia', unit: 'H', min: 0.0001, max: 2.0, step: 0.001, log: true, presets: [0.001, 0.01, 0.05, 0.1, 0.5, 1.0] },
      { key: 'maxCurrent', label: 'Corriente Máx.', unit: 'A', min: 0.1, max: 10, step: 0.1 }
    ]
  },

  transformer: {
    type: 'transformer',
    name: 'Transformador',
    shortTag: 'Acoplado N2/N1',
    category: 'passives',
    prefix: 'T',
    pins: [
      { id: 'p1', name: 'P1', x: -2, y: -1 },
      { id: 'p2', name: 'P2', x: -2, y: 1 },
      { id: 's1', name: 'S1', x: 2, y: -1 },
      { id: 's2', name: 'S2', x: 2, y: 1 }
    ],
    defaults: {
      ratio: 0.5,
      rWinding: 0.05
    },
    props: [
      { key: 'ratio', label: 'Relación de Espiras (N2/N1)', unit: 'x', min: 0.05, max: 10.0, step: 0.05, presets: [0.1, 0.25, 0.5, 1.0, 2.0, 5.0] },
      { key: 'rWinding', label: 'Resistencia de Devanado', unit: 'Ω', min: 0.01, max: 5.0, step: 0.01, presets: [0.02, 0.05, 0.1, 0.5] }
    ]
  },

  lamp: {
    type: 'lamp',
    name: 'Lámpara Incand.',
    shortTag: 'Bombilla',
    category: 'passives',
    prefix: 'LP',
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      nominalVoltage: 12,
      nominalPower: 6
    },
    props: [
      { key: 'nominalVoltage', label: 'Tensión Nominal', unit: 'V', min: 3, max: 48, step: 1, presets: [5, 9, 12, 24] },
      { key: 'nominalPower', label: 'Potencia Nominal', unit: 'W', min: 1, max: 50, step: 1, presets: [2, 6, 12, 24] }
    ]
  },

  ldr: {
    type: 'ldr',
    name: 'LDR (Fotorresistencia)',
    shortTag: 'Sensor de Luz (Ω)',
    category: 'passives',
    prefix: 'LDR',
    interactive: true,
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      lightLevel: 60, // 0..100 %
      rDark: 100000, // 100 kOhm
      rLight: 400, // 400 Ohm
      maxPower: 0.25
    },
    props: [
      { key: 'lightLevel', label: 'Nivel de Luz (%)', unit: '%', min: 0, max: 100, step: 5, presets: [0, 25, 50, 75, 100] },
      { key: 'rDark', label: 'Resistencia Oscuridad', unit: 'Ω', min: 10000, max: 1000000, step: 5000, log: true, presets: [50000, 100000, 500000] },
      { key: 'rLight', label: 'Resistencia Plena Luz', unit: 'Ω', min: 50, max: 5000, step: 50, presets: [100, 400, 1000] }
    ]
  },

  thermistor: {
    type: 'thermistor',
    name: 'Termistor (NTC)',
    shortTag: 'Sensor Temperatura',
    category: 'passives',
    prefix: 'NTC',
    interactive: true,
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      temperature: 25, // °C
      r25: 10000, // 10 kOhm @ 25°C
      betaNtc: 3950,
      maxPower: 0.25
    },
    props: [
      { key: 'temperature', label: 'Temperatura (°C)', unit: '°C', min: -20, max: 125, step: 1, presets: [0, 25, 50, 75, 100] },
      { key: 'r25', label: 'Resistencia Nominal (25°C)', unit: 'Ω', min: 100, max: 100000, step: 100, log: true, presets: [1000, 4700, 10000, 47000, 100000] },
      { key: 'betaNtc', label: 'Coeficiente Beta (K)', unit: 'K', min: 2500, max: 5000, step: 50, presets: [3435, 3950, 4200] }
    ]
  },

  buzzer: {
    type: 'buzzer',
    name: 'Buzzer / Zumbador',
    shortTag: 'Alerta Acústica DC',
    category: 'passives',
    prefix: 'BZ',
    pins: [
      { id: 'pos', name: '+', x: -2, y: 0 },
      { id: 'neg', name: '-', x: 2, y: 0 }
    ],
    defaults: {
      minVoltage: 3.0,
      resistance: 150
    },
    props: [
      { key: 'minVoltage', label: 'Tensión Umbral Sonido', unit: 'V', min: 1.5, max: 15, step: 0.5, presets: [3.0, 5.0, 9.0, 12.0] },
      { key: 'resistance', label: 'Impedancia Equivalente', unit: 'Ω', min: 30, max: 1000, step: 10, presets: [50, 150, 300] }
    ]
  },

  // ================= SEMICONDUCTORES =================
  diode: {
    type: 'diode',
    name: 'Diodo Rectificador',
    shortTag: '1N4007 / Silicio',
    category: 'semiconductors',
    prefix: 'D',
    pins: [
      { id: 'anode', name: 'A', x: -2, y: 0 },
      { id: 'cathode', name: 'K', x: 2, y: 0 }
    ],
    defaults: {
      vf: 0.7,
      maxCurrent: 1.0
    },
    props: [
      { key: 'vf', label: 'Caída Directa (Vf)', unit: 'V', min: 0.3, max: 1.0, step: 0.05, presets: [0.3, 0.7] },
      { key: 'maxCurrent', label: 'Corriente Máx.', unit: 'A', min: 0.1, max: 5.0, step: 0.1 }
    ]
  },

  zener: {
    type: 'zener',
    name: 'Diodo Zener',
    shortTag: 'Regulador Vz',
    category: 'semiconductors',
    prefix: 'ZD',
    pins: [
      { id: 'anode', name: 'A', x: -2, y: 0 },
      { id: 'cathode', name: 'K', x: 2, y: 0 }
    ],
    defaults: {
      vz: 5.1,
      maxPower: 0.5
    },
    props: [
      { key: 'vz', label: 'Tensión Zener (Vz)', unit: 'V', min: 2.4, max: 24, step: 0.1, presets: [3.3, 5.1, 6.2, 9.1, 12.0, 15.0] },
      { key: 'maxPower', label: 'Potencia Máx.', unit: 'W', min: 0.25, max: 5.0, step: 0.25 }
    ]
  },

  led: {
    type: 'led',
    name: 'Diodo LED',
    shortTag: 'Emisor de Luz',
    category: 'semiconductors',
    prefix: 'LED',
    pins: [
      { id: 'anode', name: 'A (+)', x: -2, y: 0 },
      { id: 'cathode', name: 'K (-)', x: 2, y: 0 }
    ],
    defaults: {
      color: 'red',
      vf: 2.0,
      maxCurrent: 0.045 // 45 mA burnout threshold
    },
    props: [
      {
        key: 'color',
        label: 'Color del LED',
        type: 'select',
        options: [
          { value: 'red', label: 'Rojo (2.0V)' },
          { value: 'green', label: 'Verde (2.2V)' },
          { value: 'blue', label: 'Azul (3.0V)' },
          { value: 'yellow', label: 'Amarillo (2.1V)' },
          { value: 'cyan', label: 'Cian (2.9V)' },
          { value: 'white', label: 'Blanco (3.1V)' }
        ]
      },
      { key: 'maxCurrent', label: 'Corriente Límite', unit: 'A', min: 0.02, max: 0.15, step: 0.005, presets: [0.03, 0.045, 0.1] }
    ]
  },

  npn: {
    type: 'npn',
    name: 'Transistor NPN',
    shortTag: 'BJT (2N2222)',
    category: 'semiconductors',
    prefix: 'Q',
    pins: [
      { id: 'base', name: 'B', x: -2, y: 0 },
      { id: 'collector', name: 'C', x: 1, y: -2 },
      { id: 'emitter', name: 'E', x: 1, y: 2 }
    ],
    defaults: {
      beta: 100,
      maxPower: 0.65
    },
    props: [
      { key: 'beta', label: 'Ganancia (hFE / β)', unit: '', min: 20, max: 400, step: 10, presets: [50, 100, 200, 300] },
      { key: 'maxPower', label: 'Potencia Máx.', unit: 'W', min: 0.25, max: 5.0, step: 0.25 }
    ]
  },

  pnp: {
    type: 'pnp',
    name: 'Transistor PNP',
    shortTag: 'BJT (2N3906)',
    category: 'semiconductors',
    prefix: 'Q',
    pins: [
      { id: 'base', name: 'B', x: -2, y: 0 },
      { id: 'emitter', name: 'E', x: 1, y: -2 },
      { id: 'collector', name: 'C', x: 1, y: 2 }
    ],
    defaults: {
      beta: 100,
      maxPower: 0.65
    },
    props: [
      { key: 'beta', label: 'Ganancia (hFE / β)', unit: '', min: 20, max: 400, step: 10, presets: [50, 100, 200] },
      { key: 'maxPower', label: 'Potencia Máx.', unit: 'W', min: 0.25, max: 5.0, step: 0.25 }
    ]
  },

  nmos: {
    type: 'nmos',
    name: 'MOSFET Canal-N',
    shortTag: 'NMOS (IRFZ44)',
    category: 'semiconductors',
    prefix: 'M',
    pins: [
      { id: 'gate', name: 'G', x: -2, y: 0 },
      { id: 'drain', name: 'D', x: 1, y: -2 },
      { id: 'source', name: 'S', x: 1, y: 2 }
    ],
    defaults: {
      vth: 2.0,
      kp: 0.5,
      maxPower: 5.0
    },
    props: [
      { key: 'vth', label: 'Tensión Umbral (Vth)', unit: 'V', min: 0.8, max: 5.0, step: 0.1, presets: [1.5, 2.1, 3.0] },
      { key: 'kp', label: 'Transconductancia (Kp)', unit: 'A/V²', min: 0.05, max: 2.0, step: 0.05 },
      { key: 'maxPower', label: 'Potencia Máx.', unit: 'W', min: 0.25, max: 25.0, step: 0.25 }
    ]
  },

  pmos: {
    type: 'pmos',
    name: 'MOSFET Canal-P',
    shortTag: 'PMOS (IRF9540)',
    category: 'semiconductors',
    prefix: 'M',
    pins: [
      { id: 'gate', name: 'G', x: -2, y: 0 },
      { id: 'source', name: 'S', x: 1, y: -2 },
      { id: 'drain', name: 'D', x: 1, y: 2 }
    ],
    defaults: {
      vth: 2.0,
      kp: 0.5,
      maxPower: 5.0
    },
    props: [
      { key: 'vth', label: 'Tensión Umbral (|Vth|)', unit: 'V', min: 0.8, max: 5.0, step: 0.1, presets: [1.5, 2.0, 3.0] },
      { key: 'kp', label: 'Transconductancia (Kp)', unit: 'A/V²', min: 0.05, max: 2.0, step: 0.05 },
      { key: 'maxPower', label: 'Potencia Máx.', unit: 'W', min: 0.25, max: 25.0, step: 0.25 }
    ]
  },

  opamp: {
    type: 'opamp',
    name: 'Amp. Operacional',
    shortTag: 'Op-Amp (LM741)',
    category: 'semiconductors',
    prefix: 'U',
    pins: [
      { id: 'in_pos', name: '+IN', x: -2, y: -1 },
      { id: 'in_neg', name: '-IN', x: -2, y: 1 },
      { id: 'out', name: 'OUT', x: 2, y: 0 }
    ],
    defaults: {
      vsat: 15,
      gain: 10000
    },
    props: [
      { key: 'vsat', label: 'Tensión Saturación (±)', unit: 'V', min: 5, max: 24, step: 1, presets: [5, 12, 15] },
      { key: 'gain', label: 'Ganancia Lazo Abierto', unit: 'V/V', min: 100, max: 200000, step: 1000 }
    ]
  },

  diode_bridge: {
    type: 'diode_bridge',
    name: 'Puente de Diodos',
    shortTag: 'Rectificador Onda Comp.',
    category: 'semiconductors',
    prefix: 'BR',
    pins: [
      { id: 'ac1', name: '~1', x: -2, y: 0 },
      { id: 'ac2', name: '~2', x: 0, y: -2 },
      { id: 'pos', name: '+DC', x: 2, y: 0 },
      { id: 'neg', name: '-DC', x: 0, y: 2 }
    ],
    defaults: {
      vf: 0.7,
      maxCurrent: 2.0
    },
    props: [
      { key: 'vf', label: 'Caída por Diodo (Vf)', unit: 'V', min: 0.3, max: 1.0, step: 0.05, presets: [0.3, 0.7] },
      { key: 'maxCurrent', label: 'Corriente Máx.', unit: 'A', min: 0.5, max: 10.0, step: 0.5, presets: [1.0, 2.0, 5.0] }
    ]
  },

  voltage_regulator: {
    type: 'voltage_regulator',
    name: 'Regulador Lineal (78xx)',
    shortTag: 'LM7805 / LM317',
    category: 'semiconductors',
    prefix: 'REG',
    pins: [
      { id: 'vin', name: 'IN', x: -2, y: 0 },
      { id: 'gnd', name: 'GND', x: 0, y: 2 },
      { id: 'vout', name: 'OUT', x: 2, y: 0 }
    ],
    defaults: {
      regVoltage: 5.0,
      dropout: 1.5,
      maxPower: 3.0
    },
    props: [
      { key: 'regVoltage', label: 'Tensión Salida Regulada', unit: 'V', min: 1.25, max: 24.0, step: 0.25, presets: [3.3, 5.0, 9.0, 12.0, 15.0] },
      { key: 'dropout', label: 'Caída Mín. (Dropout)', unit: 'V', min: 0.3, max: 3.0, step: 0.1, presets: [0.5, 1.5, 2.0] },
      { key: 'maxPower', label: 'Potencia Disipada Máx.', unit: 'W', min: 0.5, max: 15.0, step: 0.5, presets: [1.0, 3.0, 5.0, 10.0] }
    ]
  },

  optocoupler: {
    type: 'optocoupler',
    name: 'Optoacoplador (PC817)',
    shortTag: 'Aislador Óptico',
    category: 'semiconductors',
    prefix: 'U',
    pins: [
      { id: 'anode', name: 'A', x: -2, y: -1 },
      { id: 'cathode', name: 'K', x: -2, y: 1 },
      { id: 'collector', name: 'C', x: 2, y: -1 },
      { id: 'emitter', name: 'E', x: 2, y: 1 }
    ],
    defaults: {
      ctr: 100, // 100% Current Transfer Ratio
      maxCurrent: 0.05
    },
    props: [
      { key: 'ctr', label: 'Transferencia CTR (%)', unit: '%', min: 20, max: 300, step: 10, presets: [50, 100, 150, 200] },
      { key: 'maxCurrent', label: 'Corriente LED Máx.', unit: 'A', min: 0.02, max: 0.1, step: 0.01 }
    ]
  },

  // ================= INTERRUPTORES (SWITCHES) =================
  switch_spst: {
    type: 'switch_spst',
    name: 'Interruptor (SPST)',
    shortTag: 'Click para Abrir/Cerrar',
    category: 'switches',
    prefix: 'SW',
    interactive: true,
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      closed: true
    },
    props: [
      {
        key: 'closed',
        label: 'Estado del Interruptor',
        type: 'select',
        options: [
          { value: true, label: 'Cerrado (ON)' },
          { value: false, label: 'Abierto (OFF)' }
        ]
      }
    ]
  },

  push_button: {
    type: 'push_button',
    name: 'Pulsador (NO)',
    shortTag: 'Botón Táctil',
    category: 'switches',
    prefix: 'BTN',
    interactive: true,
    pins: [
      { id: 'a', name: '1', x: -2, y: 0 },
      { id: 'b', name: '2', x: 2, y: 0 }
    ],
    defaults: {
      closed: false
    },
    props: [
      {
        key: 'closed',
        label: 'Estado Pulsador',
        type: 'select',
        options: [
          { value: false, label: 'Suelto (OFF)' },
          { value: true, label: 'Presionado (ON)' }
        ]
      }
    ]
  },

  switch_spdt: {
    type: 'switch_spdt',
    name: 'Conmutador (SPDT)',
    shortTag: 'Llave de 2 Vías',
    category: 'switches',
    prefix: 'SW',
    interactive: true,
    pins: [
      { id: 'com', name: 'COM', x: -2, y: 0 },
      { id: 'b1', name: 'A', x: 2, y: -1 },
      { id: 'b2', name: 'B', x: 2, y: 1 }
    ],
    defaults: {
      position: 0 // 0 -> b1, 1 -> b2
    },
    props: [
      {
        key: 'position',
        label: 'Posición de Vía',
        type: 'select',
        options: [
          { value: 0, label: 'Vía Superior (A)' },
          { value: 1, label: 'Vía Inferior (B)' }
        ]
      }
    ]
  },

  relay_spdt: {
    type: 'relay_spdt',
    name: 'Relé Electromecánico',
    shortTag: 'Bobina + Contacto SPDT',
    category: 'switches',
    prefix: 'RLY',
    pins: [
      { id: 'coil1', name: 'L+', x: -2, y: -1 },
      { id: 'coil2', name: 'L-', x: -2, y: 1 },
      { id: 'com', name: 'COM', x: 0, y: 2 },
      { id: 'no', name: 'NO', x: 2, y: -1 },
      { id: 'nc', name: 'NC', x: 2, y: 1 }
    ],
    defaults: {
      pullInVoltage: 5.0,
      coilResistance: 100
    },
    props: [
      { key: 'pullInVoltage', label: 'Tensión de Activación', unit: 'V', min: 1.5, max: 24, step: 0.5, presets: [3.0, 5.0, 9.0, 12.0, 24.0] },
      { key: 'coilResistance', label: 'Resistencia de Bobina', unit: 'Ω', min: 20, max: 2000, step: 10, presets: [50, 100, 240, 400, 1000] }
    ]
  },

  // ================= LÓGICA DIGITAL =================
  logic_in: {
    type: 'logic_in',
    name: 'Entrada Lógica (0/1)',
    shortTag: 'Switch Digital 5V',
    category: 'logic',
    prefix: 'IN',
    interactive: true,
    pins: [
      { id: 'out', name: 'Q', x: 1, y: 0 }
    ],
    defaults: {
      state: 1,
      highVoltage: 5
    },
    props: [
      {
        key: 'state',
        label: 'Nivel Lógico',
        type: 'select',
        options: [
          { value: 1, label: 'HIGH (1)' },
          { value: 0, label: 'LOW (0)' }
        ]
      },
      { key: 'highVoltage', label: 'Tensión Nivel Alto', unit: 'V', min: 3.3, max: 12, step: 0.1, presets: [3.3, 5.0, 12.0] }
    ]
  },

  logic_probe: {
    type: 'logic_probe',
    name: 'Sonda Lógica (0/1)',
    shortTag: 'Indicador Digital',
    category: 'logic',
    prefix: 'PRB',
    pins: [
      { id: 'in', name: 'IN', x: -1, y: 0 }
    ],
    defaults: {
      threshold: 2.5
    },
    props: [
      { key: 'threshold', label: 'Umbral Lógico', unit: 'V', min: 1.0, max: 6.0, step: 0.5 }
    ]
  },

  logic_clock: {
    type: 'logic_clock',
    name: 'Reloj Digital (CLK)',
    shortTag: 'Pulsos TTL 5V',
    category: 'logic',
    prefix: 'CLK',
    pins: [
      { id: 'out', name: 'CLK', x: 1, y: 0 }
    ],
    defaults: {
      frequency: 5,
      highVoltage: 5
    },
    props: [
      { key: 'frequency', label: 'Frecuencia Reloj', unit: 'Hz', min: 1, max: 100, step: 1 },
      { key: 'highVoltage', label: 'Tensión Nivel Alto', unit: 'V', min: 3.3, max: 12, step: 0.1, presets: [3.3, 5.0] }
    ]
  },

  gate_and: {
    type: 'gate_and',
    name: 'Compuerta AND',
    shortTag: 'Y Lógica (A · B)',
    category: 'logic',
    prefix: 'U',
    pins: [
      { id: 'in1', name: 'A', x: -2, y: -1 },
      { id: 'in2', name: 'B', x: -2, y: 1 },
      { id: 'out', name: 'Y', x: 2, y: 0 }
    ],
    defaults: { highVoltage: 5 },
    props: [{ key: 'highVoltage', label: 'Tensión Salida (VCC)', unit: 'V', min: 3.3, max: 12, step: 0.1, presets: [3.3, 5.0] }]
  },

  gate_or: {
    type: 'gate_or',
    name: 'Compuerta OR',
    shortTag: 'O Lógica (A + B)',
    category: 'logic',
    prefix: 'U',
    pins: [
      { id: 'in1', name: 'A', x: -2, y: -1 },
      { id: 'in2', name: 'B', x: -2, y: 1 },
      { id: 'out', name: 'Y', x: 2, y: 0 }
    ],
    defaults: { highVoltage: 5 },
    props: [{ key: 'highVoltage', label: 'Tensión Salida (VCC)', unit: 'V', min: 3.3, max: 12, step: 0.1, presets: [3.3, 5.0] }]
  },

  gate_not: {
    type: 'gate_not',
    name: 'Inversor NOT',
    shortTag: 'Negador (~A)',
    category: 'logic',
    prefix: 'U',
    pins: [
      { id: 'in1', name: 'A', x: -2, y: 0 },
      { id: 'out', name: 'Y', x: 2, y: 0 }
    ],
    defaults: { highVoltage: 5 },
    props: [{ key: 'highVoltage', label: 'Tensión Salida (VCC)', unit: 'V', min: 3.3, max: 12, step: 0.1, presets: [3.3, 5.0] }]
  },

  gate_nand: {
    type: 'gate_nand',
    name: 'Compuerta NAND',
    shortTag: 'NO-Y ~(A · B)',
    category: 'logic',
    prefix: 'U',
    pins: [
      { id: 'in1', name: 'A', x: -2, y: -1 },
      { id: 'in2', name: 'B', x: -2, y: 1 },
      { id: 'out', name: 'Y', x: 2, y: 0 }
    ],
    defaults: { highVoltage: 5 },
    props: [{ key: 'highVoltage', label: 'Tensión Salida (VCC)', unit: 'V', min: 3.3, max: 12, step: 0.1, presets: [3.3, 5.0] }]
  },

  gate_xor: {
    type: 'gate_xor',
    name: 'Compuerta XOR',
    shortTag: 'OR Exclusiva (A ⊕ B)',
    category: 'logic',
    prefix: 'U',
    pins: [
      { id: 'in1', name: 'A', x: -2, y: -1 },
      { id: 'in2', name: 'B', x: -2, y: 1 },
      { id: 'out', name: 'Y', x: 2, y: 0 }
    ],
    defaults: { highVoltage: 5 },
    props: [{ key: 'highVoltage', label: 'Tensión Salida (VCC)', unit: 'V', min: 3.3, max: 12, step: 0.1, presets: [3.3, 5.0] }]
  },

  ne555: {
    type: 'ne555',
    name: 'Temporizador NE555',
    shortTag: 'Oscilador Astable / Mono',
    category: 'logic',
    prefix: 'IC',
    pins: [
      { id: 'dis', name: 'DIS', x: -2, y: -1 },
      { id: 'thr', name: 'THR', x: -2, y: 0 },
      { id: 'trig', name: 'TRIG', x: -2, y: 1 },
      { id: 'vcc', name: 'VCC', x: 0, y: -2 },
      { id: 'gnd', name: 'GND', x: 0, y: 2 },
      { id: 'out', name: 'OUT', x: 2, y: 0 }
    ],
    defaults: {
      supplyVoltage: 9.0
    },
    props: [
      { key: 'supplyVoltage', label: 'VCC Interno (si pin VCC libre)', unit: 'V', min: 3.3, max: 18, step: 0.5, presets: [5.0, 9.0, 12.0, 15.0] }
    ]
  },

  seven_seg: {
    type: 'seven_seg',
    name: 'Display 7 Segmentos',
    shortTag: 'Decodificador Hex (0-F)',
    category: 'logic',
    prefix: 'DSP',
    pins: [
      { id: 'b0', name: 'D0', x: -2, y: -1 },
      { id: 'b1', name: 'D1', x: -2, y: 0 },
      { id: 'b2', name: 'D2', x: -2, y: 1 },
      { id: 'b3', name: 'D3', x: 0, y: 2 }
    ],
    defaults: {
      threshold: 2.5,
      color: 'red'
    },
    props: [
      {
        key: 'color',
        label: 'Color de Segmentos',
        type: 'select',
        options: [
          { value: 'red', label: 'Rojo' },
          { value: 'green', label: 'Verde' },
          { value: 'cyan', label: 'Cian' },
          { value: 'yellow', label: 'Ámbar' }
        ]
      },
      { key: 'threshold', label: 'Umbral Lógico', unit: 'V', min: 1.0, max: 6.0, step: 0.5, presets: [1.5, 2.5, 5.0] }
    ]
  },

  counter_4bit: {
    type: 'counter_4bit',
    name: 'Contador Binario 4-Bit',
    shortTag: 'Contador 0-F (CLK/RST)',
    category: 'logic',
    prefix: 'CNT',
    pins: [
      { id: 'clk', name: 'CLK', x: -2, y: -1 },
      { id: 'rst', name: 'RST', x: -2, y: 1 },
      { id: 'q0', name: 'Q0', x: 2, y: -1 },
      { id: 'q1', name: 'Q1', x: 2, y: 0 },
      { id: 'q2', name: 'Q2', x: 2, y: 1 },
      { id: 'q3', name: 'Q3', x: 0, y: 2 }
    ],
    defaults: {
      highVoltage: 5.0,
      threshold: 2.5
    },
    props: [
      { key: 'highVoltage', label: 'Tensión Salida (VCC)', unit: 'V', min: 3.3, max: 15, step: 0.1, presets: [3.3, 5.0, 9.0, 12.0] },
      { key: 'threshold', label: 'Umbral Lógico (CLK/RST)', unit: 'V', min: 1.0, max: 8.0, step: 0.5, presets: [1.5, 2.5, 4.5] }
    ]
  },

  // ================= INSTRUMENTOS DE MEDICIÓN =================
  voltmeter: {
    type: 'voltmeter',
    name: 'Voltímetro',
    shortTag: 'Medidor Tensión (V)',
    category: 'meters',
    prefix: 'VM',
    pins: [
      { id: 'pos', name: '+V', x: -2, y: 0 },
      { id: 'neg', name: 'COM', x: 2, y: 0 }
    ],
    defaults: {},
    props: []
  },

  ammeter: {
    type: 'ammeter',
    name: 'Amperímetro',
    shortTag: 'Medidor Corriente (A)',
    category: 'meters',
    prefix: 'AM',
    pins: [
      { id: 'pos', name: '+A', x: -2, y: 0 },
      { id: 'neg', name: '-A', x: 2, y: 0 }
    ],
    defaults: {},
    props: []
  },

  osc_probe: {
    type: 'osc_probe',
    name: 'Sonda Osciloscopio',
    shortTag: 'Canal de Gráfica',
    category: 'meters',
    prefix: 'CH',
    pins: [
      { id: 'tip', name: 'TIP', x: 0, y: 1 }
    ],
    defaults: {
      channelColor: '#38bdf8',
      label: 'Sonda'
    },
    props: [
      {
        key: 'channelColor',
        label: 'Color del Canal',
        type: 'select',
        options: [
          { value: '#38bdf8', label: 'Cian (#38bdf8)' },
          { value: '#facc15', label: 'Amarillo (#facc15)' },
          { value: '#34d399', label: 'Verde (#34d399)' },
          { value: '#f472b6', label: 'Magenta (#f472b6)' },
          { value: '#fb923c', label: 'Naranja (#fb923c)' }
        ]
      }
    ]
  }
};

// Rotación de coordenadas de pin locales (en unidades de grilla) según rotation (0, 90, 180, 270)
function getPinWorldGrid(comp, pinDef) {
  const rot = ((comp.rotation || 0) % 360 + 360) % 360;
  let rx = pinDef.x;
  let ry = pinDef.y;
  if (rot === 90) {
    rx = -pinDef.y;
    ry = pinDef.x;
  } else if (rot === 180) {
    rx = -pinDef.x;
    ry = -pinDef.y;
  } else if (rot === 270) {
    rx = pinDef.y;
    ry = -pinDef.x;
  }
  return {
    gx: comp.gx + rx,
    gy: comp.gy + ry
  };
}

window.ProtoSim.formatSI = formatSI;
window.ProtoSim.CATEGORIES = CATEGORIES;
window.ProtoSim.COMPONENT_SHORTCUTS = COMPONENT_SHORTCUTS;
window.ProtoSim.COMPONENT_LIBRARY = COMPONENT_LIBRARY;
window.ProtoSim.getPinWorldGrid = getPinWorldGrid;


