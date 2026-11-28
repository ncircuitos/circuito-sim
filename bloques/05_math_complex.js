// === solver.js ===
// ============================================================================
// PROTO-SIM: Motor MNA (Modified Nodal Analysis) en Tiempo Real + Newton-Raphson
// ============================================================================

window.ProtoSim = window.ProtoSim || {};

// Clase auxiliar para aritmética de Números Complejos (Análisis AC / Respuesta en Frecuencia)
class Complex {
  constructor(re = 0, im = 0) {
    this.re = Number(re) || 0;
    this.im = Number(im) || 0;
  }

  get real() {
    return this.re;
  }
  set real(val) {
    this.re = Number(val) || 0;
  }

  get imag() {
    return this.im;
  }
  set imag(val) {
    this.im = Number(val) || 0;
  }

  static from(val, im = 0) {
    if (val instanceof Complex) return new Complex(val.re, val.im);
    if (val && typeof val === 'object') {
      const r = val.re !== undefined ? val.re : val.real;
      const i = val.im !== undefined ? val.im : val.imag;
      return new Complex(r, i);
    }
    return new Complex(val, im);
  }

  static fromPolar(mag, phaseRad) {
    return new Complex(mag * Math.cos(phaseRad), mag * Math.sin(phaseRad));
  }

  clone() {
    return new Complex(this.re, this.im);
  }

  add(other) {
    const b = Complex.from(other);
    return new Complex(this.re + b.re, this.im + b.im);
  }

  sub(other) {
    const b = Complex.from(other);
    return new Complex(this.re - b.re, this.im - b.im);
  }

  mul(other) {
    const b = Complex.from(other);
    return new Complex(
      this.re * b.re - this.im * b.im,
      this.re * b.im + this.im * b.re
    );
  }

  div(other) {
    const b = Complex.from(other);
    const denom = b.re * b.re + b.im * b.im;
    if (denom < 1e-36) {
      return new Complex(0, 0);
    }
    return new Complex(
      (this.re * b.re + this.im * b.im) / denom,
      (this.im * b.re - this.re * b.im) / denom
    );
  }

  conj() {
    return new Complex(this.re, -this.im);
  }

  magnitude() {
    return Math.hypot(this.re, this.im);
  }

  phase() {
    return Math.atan2(this.im, this.re);
  }

  phaseDeg() {
    return (Math.atan2(this.im, this.re) * 180) / Math.PI;
  }

  db() {
    return 20 * Math.log10(Math.max(1e-18, this.magnitude()));
  }

  static add(a, b) {
    return Complex.from(a).add(b);
  }

  static sub(a, b) {
    return Complex.from(a).sub(b);
  }

  static mul(a, b) {
    return Complex.from(a).mul(b);
  }

  static div(a, b) {
    return Complex.from(a).div(b);
  }

  static magnitude(re, im = 0) {
    if (re instanceof Complex || (re && typeof re === 'object')) {
      const c = Complex.from(re);
      return Math.hypot(c.re, c.im);
    }
    return Math.hypot(re, im);
  }

  static phase(re, im = 0) {
    if (re instanceof Complex || (re && typeof re === 'object')) {
      const c = Complex.from(re);
      return Math.atan2(c.im, c.re);
    }
    return Math.atan2(im, re);
  }
}

