// === examples.js ===
// ============================================================================
// PROTO-SIM: Circuitos de Ejemplo Precargados
// ============================================================================

window.ProtoSim = window.ProtoSim || {};

const EXAMPLE_CIRCUITS = {
  rc_filter_ac: {
    id: 'rc_filter_ac',
    title: '1. Filtro RC Pasa-Bajos (AC + Osciloscopio)',
    description: 'Observá el desfasaje y filtrado entre la onda senoidal de entrada (CH1) y la tensión en el capacitor (CH2).',
    components: [
      { id: 'c1', type: 'ac_voltage', name: 'AC1', gx: -8, gy: 0, rotation: 90, props: { amplitude: 10, frequency: 35, waveform: 'sine', offset: 0 } },
      { id: 'c2', type: 'resistor', name: 'R1', gx: -2, gy: -4, rotation: 0, props: { resistance: 220, maxPower: 1.0 } },
      { id: 'c3', type: 'capacitor', name: 'C1', gx: 4, gy: 0, rotation: 90, props: { capacitance: 0.000022, maxVoltage: 35 } },
      { id: 'c4', type: 'gnd', name: 'GND', gx: -8, gy: 5, rotation: 0, props: {} },
      { id: 'c5', type: 'osc_probe', name: 'CH1_IN', gx: -6, gy: -5, rotation: 0, props: { channelColor: '#38bdf8' } },
      { id: 'c6', type: 'osc_probe', name: 'CH2_OUT', gx: 4, gy: -5, rotation: 0, props: { channelColor: '#facc15' } }
    ],
    wires: [
      { gx1: -8, gy1: -2, gx2: -8, gy2: -4 },
      { gx1: -8, gy1: -4, gx2: -6, gy2: -4 },
      { gx1: -6, gy1: -4, gx2: -4, gy2: -4 },
      { gx1: 0, gy1: -4, gx2: 4, gy2: -4 },
      { gx1: 4, gy1: -4, gx2: 4, gy2: -2 },
      { gx1: -8, gy1: 2, gx2: -8, gy2: 4 },
      { gx1: -8, gy1: 4, gx2: 4, gy2: 4 },
      { gx1: 4, gy1: 4, gx2: 4, gy2: 2 }
    ]
  },

  led_overload_demo: {
    id: 'led_overload_demo',
    title: '2. LED + Resistencia y Prueba de Sobrecarga',
    description: 'El LED brilla protegido por R1 (220Ω). ¡Hacé clic en el interruptor SW_BYPASS arriba para puentear la resistencia y ver cómo el LED se quema por sobrecorriente!',
    components: [
      { id: 'c1', type: 'dc_voltage', name: 'V1', gx: -8, gy: 0, rotation: 90, props: { voltage: 9, maxCurrent: 5 } },
      { id: 'c2', type: 'resistor', name: 'R1', gx: -1, gy: -3, rotation: 0, props: { resistance: 220, maxPower: 0.5 } },
      { id: 'c3', type: 'switch_spst', name: 'SW_BYPASS', gx: -1, gy: -6, rotation: 0, props: { closed: false } },
      { id: 'c4', type: 'led', name: 'LED1', gx: 6, gy: 0, rotation: 90, props: { color: 'red', vf: 2.0, maxCurrent: 0.045 } },
      { id: 'c5', type: 'gnd', name: 'GND', gx: -8, gy: 4, rotation: 0, props: {} }
    ],
    wires: [
      { gx1: -8, gy1: -2, gx2: -8, gy2: -3 },
      { gx1: -8, gy1: -3, gx2: -5, gy2: -3 },
      { gx1: -5, gy1: -3, gx2: -3, gy2: -3 },
      { gx1: -5, gy1: -3, gx2: -5, gy2: -6 },
      { gx1: -5, gy1: -6, gx2: -3, gy2: -6 },
      { gx1: 1, gy1: -6, gx2: 3, gy2: -6 },
      { gx1: 3, gy1: -6, gx2: 3, gy2: -3 },
      { gx1: 1, gy1: -3, gx2: 3, gy2: -3 },
      { gx1: 3, gy1: -3, gx2: 6, gy2: -3 },
      { gx1: 6, gy1: -3, gx2: 6, gy2: -2 },
      { gx1: 6, gy1: 2, gx2: 6, gy2: 3 },
      { gx1: 6, gy1: 3, gx2: -8, gy2: 3 },
      { gx1: -8, gy1: 3, gx2: -8, gy2: 2 }
    ]
  },

  rectifier_filter: {
    id: 'rectifier_filter',
    title: '3. Rectificador AC a DC con Filtro Capacitivo',
    description: 'Convierte corriente alterna (CH1) en continua pulsante y la suaviza con el capacitor C1 (CH2). Abrí SW1 para ver el efecto con o sin filtro.',
    components: [
      { id: 'c1', type: 'ac_voltage', name: 'AC1', gx: -9, gy: 0, rotation: 90, props: { amplitude: 12, frequency: 40, waveform: 'sine', offset: 0 } },
      { id: 'c2', type: 'diode', name: 'D1', gx: -3, gy: -4, rotation: 0, props: { vf: 0.7, maxCurrent: 2.0 } },
      { id: 'c3', type: 'switch_spst', name: 'SW_FILTRO', gx: 3, gy: -2, rotation: 90, props: { closed: true } },
      { id: 'c4', type: 'capacitor', name: 'C_FILTRO', gx: 3, gy: 2, rotation: 90, props: { capacitance: 0.000047, maxVoltage: 35 } },
      { id: 'c5', type: 'resistor', name: 'R_CARGA', gx: 8, gy: 0, rotation: 90, props: { resistance: 680, maxPower: 1.0 } },
      { id: 'c6', type: 'gnd', name: 'GND', gx: -9, gy: 5, rotation: 0, props: {} },
      { id: 'c7', type: 'osc_probe', name: 'CH1_AC', gx: -7, gy: -5, rotation: 0, props: { channelColor: '#38bdf8' } },
      { id: 'c8', type: 'osc_probe', name: 'CH2_DC', gx: 8, gy: -5, rotation: 0, props: { channelColor: '#34d399' } }
    ],
    wires: [
      { gx1: -9, gy1: -2, gx2: -9, gy2: -4 },
      { gx1: -9, gy1: -4, gx2: -7, gy2: -4 },
      { gx1: -7, gy1: -4, gx2: -5, gy2: -4 },
      { gx1: -1, gy1: -4, gx2: 3, gy2: -4 },
      { gx1: 3, gy1: -4, gx2: 8, gy2: -4 },
      { gx1: 8, gy1: -4, gx2: 8, gy2: -2 },
      { gx1: -9, gy1: 2, gx2: -9, gy2: 4 },
      { gx1: -9, gy1: 4, gx2: 3, gy2: 4 },
      { gx1: 3, gy1: 4, gx2: 8, gy2: 4 },
      { gx1: 8, gy1: 4, gx2: 8, gy2: 2 }
    ]
  },

  npn_switch: {
    id: 'npn_switch',
    title: '4. Conmutador y Amplificador con Transistor NPN',
    description: 'Una pequeña corriente en la Base (controlada por SW_BASE y R_BASE de 10kΩ) satura el transistor Q1 y enciende el LED en el Colector.',
    components: [
      { id: 'c1', type: 'dc_voltage', name: 'VCC', gx: -9, gy: 0, rotation: 90, props: { voltage: 9, maxCurrent: 5 } },
      { id: 'c2', type: 'switch_spst', name: 'SW_BASE', gx: -5, gy: 0, rotation: 0, props: { closed: true } },
      { id: 'c3', type: 'resistor', name: 'R_BASE', gx: 0, gy: 0, rotation: 0, props: { resistance: 10000, maxPower: 0.5 } },
      { id: 'c4', type: 'npn', name: 'Q1', gx: 4, gy: 0, rotation: 0, props: { beta: 120, maxPower: 0.65 } },
      { id: 'c5', type: 'resistor', name: 'R_COL', gx: 5, gy: -6, rotation: 90, props: { resistance: 220, maxPower: 0.5 } },
      { id: 'c6', type: 'led', name: 'LED_VERDE', gx: 1, gy: -8, rotation: 0, props: { color: 'green', vf: 2.2, maxCurrent: 0.045 } },
      { id: 'c7', type: 'gnd', name: 'GND', gx: 5, gy: 5, rotation: 0, props: {} }
    ],
    wires: [
      { gx1: -9, gy1: -2, gx2: -9, gy2: -8 },
      { gx1: -9, gy1: -8, gx2: -1, gy2: -8 },
      { gx1: -9, gy1: -2, gx2: -7, gy2: -2 },
      { gx1: -7, gy1: -2, gx2: -7, gy2: 0 },
      { gx1: -3, gy1: 0, gx2: -2, gy2: 0 },
      { gx1: 3, gy1: -8, gx2: 5, gy2: -8 },
      { gx1: 5, gy1: -4, gx2: 5, gy2: -2 },
      { gx1: 5, gy1: 2, gx2: 5, gy2: 4 },
      { gx1: 5, gy1: 4, gx2: -9, gy2: 4 },
      { gx1: -9, gy1: 4, gx2: -9, gy2: 2 }
    ]
  },

  rlc_resonance: {
    id: 'rlc_resonance',
    title: '5. Oscilación Subamortiguada RLC (Bobina + Capacitor)',
    description: 'Una onda cuadrada excita un circuito RLC en serie produciendo oscilaciones resonantes amortiguadas ("ringing") visibles en el osciloscopio.',
    components: [
      { id: 'c1', type: 'ac_voltage', name: 'GEN_CUAD', gx: -8, gy: 0, rotation: 90, props: { amplitude: 8, frequency: 18, waveform: 'square', offset: 0 } },
      { id: 'c2', type: 'resistor', name: 'R1', gx: -4, gy: -4, rotation: 0, props: { resistance: 12, maxPower: 2.0 } },
      { id: 'c3', type: 'inductor', name: 'L1', gx: 2, gy: -4, rotation: 0, props: { inductance: 0.04, maxCurrent: 3.0 } },
      { id: 'c4', type: 'capacitor', name: 'C1', gx: 6, gy: 0, rotation: 90, props: { capacitance: 0.00001, maxVoltage: 50 } },
      { id: 'c5', type: 'gnd', name: 'GND', gx: -8, gy: 5, rotation: 0, props: {} },
      { id: 'c6', type: 'osc_probe', name: 'CH1_PULSO', gx: -8, gy: -5, rotation: 0, props: { channelColor: '#38bdf8' } },
      { id: 'c7', type: 'osc_probe', name: 'CH2_RESON', gx: 6, gy: -5, rotation: 0, props: { channelColor: '#f472b6' } }
    ],
    wires: [
      { gx1: -8, gy1: -2, gx2: -8, gy2: -4 },
      { gx1: -8, gy1: -4, gx2: -6, gy2: -4 },
      { gx1: -2, gy1: -4, gx2: 0, gy2: -4 },
      { gx1: 4, gy1: -4, gx2: 6, gy2: -4 },
      { gx1: 6, gy1: -4, gx2: 6, gy2: -2 },
      { gx1: 6, gy1: 2, gx2: 6, gy2: 4 },
      { gx1: 6, gy1: 4, gx2: -8, gy2: 4 },
      { gx1: -8, gy1: 4, gx2: -8, gy2: 2 }
    ]
  },

  zener_regulator: {
    id: 'zener_regulator',
    title: '6. Regulador de Tensión con Diodo Zener (5.1V)',
    description: 'Aunque la fuente entrega 12V (y podés variarla a 20V), el Diodo Zener en polarización inversa clava la salida regulada en ~5.1V en el Voltímetro.',
    components: [
      { id: 'c1', type: 'dc_voltage', name: 'V_IN', gx: -8, gy: 0, rotation: 90, props: { voltage: 12, maxCurrent: 5 } },
      { id: 'c2', type: 'resistor', name: 'R_SERIE', gx: -3, gy: -4, rotation: 0, props: { resistance: 220, maxPower: 1.0 } },
      { id: 'c3', type: 'zener', name: 'ZD_5V1', gx: 2, gy: 0, rotation: 270, props: { vz: 5.1, maxPower: 1.0 } },
      { id: 'c4', type: 'voltmeter', name: 'VM_OUT', gx: 7, gy: 0, rotation: 90, props: {} },
      { id: 'c5', type: 'gnd', name: 'GND', gx: -8, gy: 5, rotation: 0, props: {} }
    ],
    wires: [
      { gx1: -8, gy1: -2, gx2: -8, gy2: -4 },
      { gx1: -8, gy1: -4, gx2: -5, gy2: -4 },
      { gx1: -1, gy1: -4, gx2: 2, gy2: -4 },
      { gx1: 2, gy1: -4, gx2: 2, gy2: -2 },
      { gx1: 2, gy1: -4, gx2: 7, gy2: -4 },
      { gx1: 7, gy1: -4, gx2: 7, gy2: -2 },
      { gx1: -8, gy1: 2, gx2: -8, gy2: 4 },
      { gx1: -8, gy1: 4, gx2: 2, gy2: 4 },
      { gx1: 2, gy1: 4, gx2: 2, gy2: 2 },
      { gx1: 2, gy1: 4, gx2: 7, gy2: 4 },
      { gx1: 7, gy1: 4, gx2: 7, gy2: 2 }
    ]
  },

  voltage_divider_pot: {
    id: 'voltage_divider_pot',
    title: '7. Divisor de Tensión con Potenciómetro y Lámpara',
    description: 'Seleccioná el Potenciómetro VR1 y mové el deslizador de posición en el panel derecho para regular la tensión y brillo de la lámpara.',
    components: [
      { id: 'c1', type: 'dc_voltage', name: 'V1', gx: -7, gy: 0, rotation: 90, props: { voltage: 12, maxCurrent: 5 } },
      { id: 'c2', type: 'potentiometer', name: 'VR1', gx: 0, gy: 0, rotation: 90, props: { resistance: 100, position: 0.35, maxPower: 5.0 } },
      { id: 'c3', type: 'lamp', name: 'LAMPARA', gx: 6, gy: 1, rotation: 90, props: { nominalVoltage: 12, nominalPower: 4 } },
      { id: 'c4', type: 'gnd', name: 'GND', gx: -7, gy: 5, rotation: 0, props: {} }
    ],
    wires: [
      { gx1: -7, gy1: -2, gx2: -7, gy2: -3 },
      { gx1: -7, gy1: -3, gx2: 0, gy2: -3 },
      { gx1: 0, gy1: -3, gx2: 0, gy2: -2 },
      { gx1: 2, gy1: 0, gx2: 6, gy2: 0 },
      { gx1: 6, gy1: 0, gx2: 6, gy2: -1 },
      { gx1: -7, gy1: 2, gx2: -7, gy2: 4 },
      { gx1: -7, gy1: 4, gx2: 0, gy2: 4 },
      { gx1: 0, gy1: 4, gx2: 0, gy2: 2 },
      { gx1: 0, gy1: 4, gx2: 6, gy2: 4 },
      { gx1: 6, gy1: 4, gx2: 6, gy2: 3 }
    ]
  },

  digital_logic_lab: {
    id: 'digital_logic_lab',
    title: '8. Laboratorio Digital (Compuertas AND, XOR y Reloj)',
    description: 'Hacé clic directamente sobre las entradas lógicas IN_A e IN_B para alternar entre 0 y 1 y ver la respuesta de las compuertas en tiempo real.',
    components: [
      { id: 'c1', type: 'logic_in', name: 'IN_A', gx: -7, gy: -3, rotation: 0, props: { state: 1, highVoltage: 5 } },
      { id: 'c2', type: 'logic_in', name: 'IN_B', gx: -7, gy: 2, rotation: 0, props: { state: 1, highVoltage: 5 } },
      { id: 'c3', type: 'gate_and', name: 'U_AND', gx: 0, gy: -2, rotation: 0, props: { highVoltage: 5 } },
      { id: 'c4', type: 'gate_xor', name: 'U_XOR', gx: 0, gy: 3, rotation: 0, props: { highVoltage: 5 } },
      { id: 'c5', type: 'logic_probe', name: 'OUT_AND', gx: 6, gy: -2, rotation: 0, props: { threshold: 2.5 } },
      { id: 'c6', type: 'logic_probe', name: 'OUT_XOR', gx: 6, gy: 3, rotation: 0, props: { threshold: 2.5 } }
    ],
    wires: [
      // IN_A out (-6,-3) -> (-2,-3) -> U_AND.in1 (-2,-3) y derivación a U_XOR.in1 (-2,2)
      { gx1: -6, gy1: -3, gx2: -4, gy2: -3 },
      { gx1: -4, gy1: -3, gx2: -2, gy2: -3 },
      { gx1: -4, gy1: -3, gx2: -4, gy2: 2 },
      { gx1: -4, gy1: 2, gx2: -2, gy2: 2 },
      // IN_B out (-6,2) -> (-5,2) -> U_AND.in2 (-2,-1) y U_XOR.in2 (-2,4)
      { gx1: -6, gy1: 2, gx2: -5, gy2: 2 },
      { gx1: -5, gy1: 2, gx2: -5, gy2: -1 },
      { gx1: -5, gy1: -1, gx2: -2, gy2: -1 },
      { gx1: -5, gy1: 2, gx2: -5, gy2: 4 },
      { gx1: -5, gy1: 4, gx2: -2, gy2: 4 },
      // Salidas a sondas lógicas
      { gx1: 2, gy1: -2, gx2: 5, gy2: -2 },
      { gx1: 2, gy1: 3, gx2: 5, gy2: 3 }
    ]
  },

  ne555_astable: {
    id: 'ne555_astable',
    title: '9. Temporizador NE555 Astable (LED Parpadeante + Etiquetas de Red)',
    description: 'R1, R2 y C1 fijan la frecuencia (f ≈ 1.44 / ((R1 + 2·R2)·C1) ≈ 3 Hz). Las dos etiquetas VCC unen la alimentación sin cable. Probá cambiar C1 o R2 y mirá el gráfico de OUT y del capacitor.',
    components: [
      { id: 'c1', type: 'dc_voltage', name: 'V1', gx: -12, gy: 0, rotation: 90, props: { voltage: 9, maxCurrent: 5 } },
      { id: 'c2', type: 'resistor', name: 'R1', gx: -6, gy: -5, rotation: 90, props: { resistance: 1000, maxPower: 0.5 } },
      { id: 'c3', type: 'resistor', name: 'R2', gx: -6, gy: 1, rotation: 90, props: { resistance: 22000, maxPower: 0.5 } },
      { id: 'c4', type: 'capacitor', name: 'C1', gx: -4, gy: 5, rotation: 90, props: { capacitance: 0.00001, maxVoltage: 35 } },
      { id: 'c5', type: 'ne555', name: 'IC1', gx: 0, gy: 0, rotation: 0, props: { supplyVoltage: 9 } },
      { id: 'c6', type: 'resistor', name: 'R3', gx: 6, gy: 0, rotation: 0, props: { resistance: 470, maxPower: 0.5 } },
      { id: 'c7', type: 'led', name: 'LED1', gx: 8, gy: 3, rotation: 90, props: { color: 'red', vf: 2.0, maxCurrent: 0.045 } },
      { id: 'c8', type: 'gnd', name: 'GND', gx: -12, gy: 8, rotation: 0, props: {} },
      { id: 'c9', type: 'net_label', name: 'NET1', gx: 0, gy: -3, rotation: 0, props: { netName: 'VCC' } },
      { id: 'c10', type: 'net_label', name: 'NET2', gx: 0, gy: -9, rotation: 0, props: { netName: 'VCC' } },
      { id: 'c11', type: 'osc_probe', name: 'CH1_OUT', gx: 3, gy: -1, rotation: 0, props: { channelColor: '#34d399' } },
      { id: 'c12', type: 'osc_probe', name: 'CH2_CAP', gx: -4, gy: 0, rotation: 0, props: { channelColor: '#facc15' } }
    ],
    wires: [
      { gx1: -12, gy1: -2, gx2: -12, gy2: -8 },
      { gx1: -12, gy1: -8, gx2: 0, gy2: -8 },
      { gx1: -6, gy1: -8, gx2: -6, gy2: -7 },
      { gx1: -6, gy1: -3, gx2: -6, gy2: -1 },
      { gx1: -6, gy1: -1, gx2: -2, gy2: -1 },
      { gx1: -2, gy1: 0, gx2: -2, gy2: 1 },
      { gx1: -2, gy1: 1, gx2: -4, gy2: 1 },
      { gx1: -4, gy1: 1, gx2: -4, gy2: 3 },
      { gx1: -4, gy1: 3, gx2: -6, gy2: 3 },
      { gx1: -12, gy1: 2, gx2: -12, gy2: 7 },
      { gx1: -12, gy1: 7, gx2: 8, gy2: 7 },
      { gx1: 0, gy1: 2, gx2: 0, gy2: 7 },
      { gx1: 2, gy1: 0, gx2: 4, gy2: 0 },
      { gx1: 8, gy1: 0, gx2: 8, gy2: 1 },
      { gx1: 8, gy1: 5, gx2: 8, gy2: 7 }
    ]
  },

  regulated_supply: {
    id: 'regulated_supply',
    title: '10. Fuente Regulada: Puente de Diodos + Filtro + Regulador 7805',
    description: 'La señal AC se rectifica en onda completa con el puente BR1, C1 filtra el rizado y REG1 entrega 5 V estables al LED. Mirá el rizado en CH_RECT y la salida limpia en CH_OUT.',
    components: [
      { id: 'c1', type: 'ac_voltage', name: 'AC1', gx: -14, gy: 0, rotation: 270, props: { amplitude: 14, frequency: 40, waveform: 'sine', offset: 0 } },
      { id: 'c2', type: 'diode_bridge', name: 'BR1', gx: -8, gy: 0, rotation: 0, props: { vf: 0.7, maxCurrent: 2 } },
      { id: 'c3', type: 'capacitor', name: 'C1', gx: -3, gy: 2, rotation: 90, props: { capacitance: 0.00047, maxVoltage: 35 } },
      { id: 'c4', type: 'voltage_regulator', name: 'REG1', gx: 2, gy: 0, rotation: 0, props: { regVoltage: 5, dropout: 1.5, maxPower: 3 } },
      { id: 'c5', type: 'capacitor', name: 'C2', gx: 7, gy: 2, rotation: 90, props: { capacitance: 0.0001, maxVoltage: 35 } },
      { id: 'c6', type: 'resistor', name: 'R_LED', gx: 10, gy: 2, rotation: 90, props: { resistance: 330, maxPower: 0.5 } },
      { id: 'c7', type: 'led', name: 'LED1', gx: 10, gy: 6, rotation: 90, props: { color: 'green', vf: 2.2, maxCurrent: 0.045 } },
      { id: 'c8', type: 'gnd', name: 'GND', gx: 0, gy: 9, rotation: 0, props: {} },
      { id: 'c9', type: 'osc_probe', name: 'CH_RECT', gx: -4, gy: -1, rotation: 0, props: { channelColor: '#38bdf8' } },
      { id: 'c10', type: 'osc_probe', name: 'CH_OUT', gx: 6, gy: -1, rotation: 0, props: { channelColor: '#34d399' } }
    ],
    wires: [
      { gx1: -14, gy1: -2, gx2: -14, gy2: -4 },
      { gx1: -14, gy1: -4, gx2: -8, gy2: -4 },
      { gx1: -8, gy1: -4, gx2: -8, gy2: -2 },
      { gx1: -14, gy1: 2, gx2: -10, gy2: 2 },
      { gx1: -10, gy1: 2, gx2: -10, gy2: 0 },
      { gx1: -6, gy1: 0, gx2: 0, gy2: 0 },
      { gx1: -8, gy1: 2, gx2: -8, gy2: 8 },
      { gx1: -8, gy1: 8, gx2: 10, gy2: 8 },
      { gx1: -3, gy1: 4, gx2: -3, gy2: 8 },
      { gx1: 2, gy1: 2, gx2: 2, gy2: 8 },
      { gx1: 4, gy1: 0, gx2: 10, gy2: 0 },
      { gx1: 7, gy1: 4, gx2: 7, gy2: 8 }
    ]
  }
};

window.ProtoSim.EXAMPLE_CIRCUITS = EXAMPLE_CIRCUITS;


