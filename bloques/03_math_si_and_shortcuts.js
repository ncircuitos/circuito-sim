// === components.js ===
// ============================================================================
// PROTO-SIM: Catálogo de Componentes Electrónicos, Pines y Utilidades SI
// ============================================================================

window.ProtoSim = window.ProtoSim || {};

const SI_PREFIXES = [
  { exp: 9, symbol: 'G' },
  { exp: 6, symbol: 'M' },
  { exp: 3, symbol: 'k' },
  { exp: 0, symbol: '' },
  { exp: -3, symbol: 'm' },
  { exp: -6, symbol: 'μ' },
  { exp: -9, symbol: 'n' },
  { exp: -12, symbol: 'p' }
];

function formatSI(value, unit = '', decimals = 2) {
  if (value === undefined || value === null || isNaN(value)) return '0 ' + unit;
  if (!isFinite(value)) return (value > 0 ? '+∞ ' : '-∞ ') + unit;
  const absVal = Math.abs(value);
  if (absVal < 1e-13) return '0' + (unit ? ' ' + unit : '');

  for (let i = 0; i < SI_PREFIXES.length; i++) {
    const p = SI_PREFIXES[i];
    const scale = Math.pow(10, p.exp);
    if (absVal >= scale * 0.999 || i === SI_PREFIXES.length - 1) {
      const scaled = value / scale;
      const formatted = Math.abs(scaled) >= 100
        ? scaled.toFixed(Math.max(0, decimals - 1))
        : scaled.toFixed(decimals);
      // Remove trailing unnecessary zeros after decimal point if > 2 digits
      const clean = parseFloat(formatted).toString();
      return `${clean} ${p.symbol}${unit}`.trim();
    }
  }
  return `${value.toFixed(decimals)} ${unit}`.trim();
}

const CATEGORIES = [
  { id: 'all', name: 'Todos', icon: '' },
  { id: 'sources', name: 'Fuentes', fullTitle: 'Fuentes de Energía', icon: '' },
  { id: 'passives', name: 'Pasivos', fullTitle: 'Componentes Pasivos', icon: '' },
  { id: 'semiconductors', name: 'Semicond.', fullTitle: 'Semiconductores', icon: '' },
  { id: 'switches', name: 'Switches', fullTitle: 'Interruptores y Llaves', icon: '' },
  { id: 'logic', name: 'Lógica / IC', fullTitle: 'Lógica Digital', icon: '' },
  { id: 'meters', name: 'Medición', fullTitle: 'Instrumentos de Medición', icon: '' }
];

// Mapa de atajos de teclado directos para componentes frecuentes
const COMPONENT_SHORTCUTS = {
  resistor: '1',
  capacitor: '2',
  inductor: '3',
  diode: '4',
  led: '5',
  dc_voltage: '6',
  ac_voltage: '7',
  switch_spst: '8',
  npn: '9',
  gnd: '0',
  voltmeter: 'M'
};

