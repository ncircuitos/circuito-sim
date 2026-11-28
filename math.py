"""
MODULO DE ACCIONES MATEMATICAS Y VERIFICACION NUMERICA (NCIRCUITOS)
===================================================================
Espejo funcional y banco de pruebas matematico de los bloques algebraicos,
matriciales, fasoriales y no lineales contenidos en index.html:
- Bloque 03 (03_math_si_and_shortcuts.js): format_si
- Bloque 04 (04_catalog_components_and_pins.js): get_pin_world_grid
- Bloque 05 (05_math_complex.js): class Complex
- Bloque 07 (07_engine_mna_physics.js): compute_diode_companion, compute_ldr_resistance, compute_ntc_resistance
- Bloque 08 (08_math_linear_solver.js): solve_linear_system, solve_linear_system_complex
- Bloque 15 (15_math_circuit_metrics.js): compute_rc_rl_rlc_metrics, compute_rectifier_metrics
"""

from __future__ import annotations
import math as _pymath
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple


# ============================================================================
# 1. ESCALADO MATEMATICO DE PREFIJOS SI Y TRANSFORMACION DE GRILLA (Bloques 03 y 04)
# ============================================================================

SI_PREFIXES: List[Tuple[int, str]] = [
    (9, "G"),
    (6, "M"),
    (3, "k"),
    (0, ""),
    (-3, "m"),
    (-6, "μ"),
    (-9, "n"),
    (-12, "p"),
]


def format_si(value: Optional[float], unit: str = "", decimals: int = 2) -> str:
    """Formatea una magnitud fisica escalandola al prefijo del Sistema Internacional correspondiente."""
    if value is None or _pymath.isnan(value):
        return f"0 {unit}".strip()
    if not _pymath.isfinite(value):
        sign = "+∞ " if value > 0 else "-∞ "
        return f"{sign}{unit}".strip()
    abs_val = abs(value)
    if abs_val < 1e-13:
        return f"0 {unit}".strip() if unit else "0"

    for idx, (exp, symbol) in enumerate(SI_PREFIXES):
        scale = 10.0 ** exp
        if abs_val >= scale * 0.999 or idx == len(SI_PREFIXES) - 1:
            scaled = value / scale
            d = max(0, decimals - 1) if abs(scaled) >= 100 else decimals
            formatted = f"{scaled:.{d}f}"
            clean = f"{float(formatted):g}"
            return f"{clean} {symbol}{unit}".strip()

    return f"{value:.{decimals}f} {unit}".strip()


def get_pin_world_grid(gx: int, gy: int, rotation: int, pin_x: int, pin_y: int) -> Tuple[int, int]:
    """Aplica la matriz de rotacion discreta 2D (0, 90, 180, 270 grados) a un terminal de componente."""
    rot = ((rotation or 0) % 360 + 360) % 360
    if rot == 90:
        rx, ry = -pin_y, pin_x
    elif rot == 180:
        rx, ry = -pin_x, -pin_y
    elif rot == 270:
        rx, ry = pin_y, -pin_x
    else:
        rx, ry = pin_x, pin_y
    return gx + rx, gy + ry


# ============================================================================
# 2. ALGEBRA DE NUMEROS COMPLEJOS Y FASORES AC (Bloque 05)
# ============================================================================

@dataclass
class Complex:
    """Representacion fasorial en punto flotante de doble precision para analisis AC Y(jw)*V = I."""
    re: float = 0.0
    im: float = 0.0

    def clone(self) -> "Complex":
        return Complex(self.re, self.im)

    def add(self, other: "Complex") -> "Complex":
        return Complex(self.re + other.re, self.im + other.im)

    def sub(self, other: "Complex") -> "Complex":
        return Complex(self.re - other.re, self.im - other.im)

    def mul(self, other: "Complex") -> "Complex":
        return Complex(
            self.re * other.re - self.im * other.im,
            self.re * other.im + self.im * other.re,
        )

    def div(self, other: "Complex") -> "Complex":
        denom = other.re * other.re + other.im * other.im
        if denom < 1e-36:
            return Complex(0.0, 0.0)
        return Complex(
            (self.re * other.re + self.im * other.im) / denom,
            (self.im * other.re - self.re * other.im) / denom,
        )

    def conj(self) -> "Complex":
        return Complex(self.re, -self.im)

    def magnitude(self) -> float:
        return _pymath.hypot(self.re, self.im)

    def phase(self) -> float:
        return _pymath.atan2(self.im, self.re)

    def phase_deg(self) -> float:
        return _pymath.degrees(self.phase())

    def db(self, min_db: float = -160.0) -> float:
        mag = self.magnitude()
        if mag <= 1e-18:
            return min_db
        return max(min_db, 20.0 * _pymath.log10(mag))


# ============================================================================
# 3. SOLUCIONADORES MATRICIALES GAUSS-JORDAN REAL Y COMPLEJO (Bloque 08)
# ============================================================================

def solve_linear_system(a_flat: List[float], n: int, stride: int) -> List[float]:
    """
    Resuelve el sistema MNA real A * x = b con indexacion 1..n y columna aumentada en n+1.
    Implementa eliminacion Gaussiana con pivoteo parcial identica a CircuitSolver.solveLinearSystem.
    """
    A = list(a_flat)
    x = [0.0] * (n + 1)
    rhs_col = n + 1

    for k in range(1, n + 1):
        k_offset = k * stride
        max_row = k
        max_val = abs(A[k_offset + k])
        for i in range(k + 1, n + 1):
            val = abs(A[i * stride + k])
            if val > max_val:
                max_val = val
                max_row = i

        if max_val < 1e-14:
            continue

        if max_row != k:
            max_offset = max_row * stride
            for j in range(k, rhs_col + 1):
                A[k_offset + j], A[max_offset + j] = A[max_offset + j], A[k_offset + j]

        pivot = A[k_offset + k]
        for i in range(k + 1, n + 1):
            i_offset = i * stride
            aik = A[i_offset + k]
            if aik == 0.0:
                continue
            factor = aik / pivot
            for j in range(k + 1, rhs_col + 1):
                A[i_offset + j] -= factor * A[k_offset + j]

    for i in range(n, 0, -1):
        i_offset = i * stride
        s = A[i_offset + rhs_col]
        for j in range(i + 1, n + 1):
            s -= A[i_offset + j] * x[j]
        diag = A[i_offset + i]
        x[i] = s / diag if abs(diag) > 1e-14 else 0.0

    return x


def solve_linear_system_complex(
    a_real: List[float],
    a_imag: List[float],
    n: int,
    stride: int,
    b_real: Optional[List[float]] = None,
    b_imag: Optional[List[float]] = None,
) -> Tuple[List[float], List[float]]:
    """
    Resuelve el sistema nodal complejo Y(jw) * V = I mediante eliminacion Gaussiana
    con pivoteo parcial por modulo complejo |A[i,k]| = hypot(re, im).
    """
    Ar = list(a_real)
    Ai = list(a_imag)
    is_one_based = len(Ar) >= (n + 1) * stride and (b_real is None or len(b_real) >= n + 1)
    start_idx = 1 if is_one_based else 0
    end_idx = n if is_one_based else n - 1
    vec_len = n + 1 if is_one_based else n

    x_r = [0.0] * vec_len
    x_i = [0.0] * vec_len
    rhs_r = [0.0] * vec_len
    rhs_i = [0.0] * vec_len
    use_aug = b_real is None and stride >= end_idx + 2

    for i in range(start_idx, end_idx + 1):
        if b_real is not None:
            rhs_r[i] = b_real[i]
            rhs_i[i] = b_imag[i] if b_imag is not None else 0.0
        elif use_aug:
            rhs_r[i] = Ar[i * stride + (end_idx + 1)]
            rhs_i[i] = Ai[i * stride + (end_idx + 1)]

    for k in range(start_idx, end_idx + 1):
        max_row = k
        max_mag = _pymath.hypot(Ar[k * stride + k], Ai[k * stride + k])
        for i in range(k + 1, end_idx + 1):
            mag = _pymath.hypot(Ar[i * stride + k], Ai[i * stride + k])
            if mag > max_mag:
                max_mag = mag
                max_row = i

        if max_mag < 1e-18:
            continue

        if max_row != k:
            for j in range(k, end_idx + 1):
                ik = k * stride + j
                im = max_row * stride + j
                Ar[ik], Ar[im] = Ar[im], Ar[ik]
                Ai[ik], Ai[im] = Ai[im], Ai[ik]
            rhs_r[k], rhs_r[max_row] = rhs_r[max_row], rhs_r[k]
            rhs_i[k], rhs_i[max_row] = rhs_i[max_row], rhs_i[k]

        piv_r = Ar[k * stride + k]
        piv_i = Ai[k * stride + k]
        piv_denom = piv_r * piv_r + piv_i * piv_i
        if piv_denom < 1e-36:
            continue

        for i in range(k + 1, end_idx + 1):
            a_r = Ar[i * stride + k]
            a_i = Ai[i * stride + k]
            if a_r == 0.0 and a_i == 0.0:
                continue
            f_r = (a_r * piv_r + a_i * piv_i) / piv_denom
            f_i = (a_i * piv_r - a_r * piv_i) / piv_denom
            Ar[i * stride + k] = 0.0
            Ai[i * stride + k] = 0.0

            for j in range(k + 1, end_idx + 1):
                kj = k * stride + j
                ij = i * stride + j
                ak_r, ak_i = Ar[kj], Ai[kj]
                Ar[ij] -= f_r * ak_r - f_i * ak_i
                Ai[ij] -= f_r * ak_i + f_i * ak_r

            rk_r, rk_i = rhs_r[k], rhs_i[k]
            rhs_r[i] -= f_r * rk_r - f_i * rk_i
            rhs_i[i] -= f_r * rk_i + f_i * rk_r

    for i in range(end_idx, start_idx - 1, -1):
        sum_r = rhs_r[i]
        sum_i = rhs_i[i]
        for j in range(i + 1, end_idx + 1):
            ij = i * stride + j
            a_r, a_i = Ar[ij], Ai[ij]
            xj_r, xj_i = x_r[j], x_i[j]
            sum_r -= a_r * xj_r - a_i * xj_i
            sum_i -= a_r * xj_i + a_i * xj_r

        d_r = Ar[i * stride + i]
        d_i = Ai[i * stride + i]
        d_denom = d_r * d_r + d_i * d_i
        if d_denom > 1e-36:
            x_r[i] = (sum_r * d_r + sum_i * d_i) / d_denom
            x_i[i] = (sum_i * d_r - sum_r * d_i) / d_denom
        else:
            x_r[i] = 0.0
            x_i[i] = 0.0

    return x_r, x_i


# ============================================================================
# 4. MODELOS FISICOS NO LINEALES Y SENSORES (Bloque 07)
# ============================================================================

def compute_diode_companion(vd: float, vf: float = 0.7) -> Dict[str, float]:
    """
    Calcula el modelo linealizado de Newton-Raphson (conductancia diferencial gEq
    y fuente de corriente equivalente iEq) para una union PN Shockley suavizada.
    """
    vt = 0.035
    v_knee = vf - 0.12
    i0 = 0.0005

    if vd < v_knee - 0.3:
        g_eq = 1e-8
        i_d = vd * g_eq
    elif vd <= vf + 0.15:
        arg = min(18.0, (vd - v_knee) / vt)
        exp_val = _pymath.exp(arg)
        i_d = i0 * (exp_val - 1.0)
        g_eq = max(1e-8, (i0 / vt) * exp_val)
    else:
        arg_max = (vf + 0.15 - v_knee) / vt
        exp_max = _pymath.exp(min(18.0, arg_max))
        id_at_knee = i0 * (exp_max - 1.0)
        g_slope = min(50.0, max(1.2, (i0 / vt) * exp_max))
        g_eq = g_slope
        i_d = id_at_knee + g_slope * (vd - (vf + 0.15))

    i_eq = i_d - g_eq * vd
    return {"id": i_d, "gEq": g_eq, "iEq": i_eq}


def compute_ldr_resistance(light_level: float = 60.0, r_dark: float = 100000.0, r_light: float = 400.0) -> float:
    """Ley potencial de fotorresistencia LDR en funcion del porcentaje de iluminacion [0..100]."""
    light = max(0.0, min(100.0, float(light_level))) / 100.0
    rd = max(100.0, float(r_dark))
    rl = max(10.0, min(rd, float(r_light)))
    return max(1.0, rd * ((rl / rd) ** light))


def compute_ntc_resistance(temperature_c: float = 25.0, r25: float = 10000.0, beta: float = 3950.0) -> float:
    """Ecuacion de Steinhart-Hart simplificada (parametro Beta) para termistor NTC."""
    r_nom = max(10.0, float(r25))
    b_val = max(500.0, float(beta))
    t_k = max(200.0, float(temperature_c) + 273.15)
    return max(1.0, r_nom * _pymath.exp(b_val * (1.0 / t_k - 1.0 / 298.15)))


# ============================================================================
# 5. METRICAS DINAMICAS DE REDES RC / RL / RLC Y RECTIFICADORES (Bloque 15)
# ============================================================================

def compute_rc_filter_metrics(r_ohm: float, c_farad: float, freq_hz: float) -> Dict[str, float]:
    """Calcula constante de tiempo tau, frecuencia de corte fc (-3 dB), reactancia Xc, impedancia |Z| y desfasaje."""
    tau = r_ohm * c_farad
    fc = 1.0 / (2.0 * _pymath.pi * tau)
    xc = 1.0 / (2.0 * _pymath.pi * freq_hz * c_farad)
    z_mag = _pymath.hypot(r_ohm, xc)
    phase_deg = -_pymath.degrees(_pymath.atan2(xc, r_ohm))
    return {"tau": tau, "fc": fc, "xc": xc, "z_mag": z_mag, "phase_deg": phase_deg}


def compute_rlc_resonance_metrics(r_ohm: float, l_henry: float, c_farad: float, freq_hz: float) -> Dict[str, float]:
    """Calcula frecuencia de resonancia f0, impedancia caracteristica Z0, factor de calidad Q, amortiguamiento zeta y ancho de banda BW."""
    f0 = 1.0 / (2.0 * _pymath.pi * _pymath.sqrt(l_henry * c_farad))
    z0 = _pymath.sqrt(l_henry / c_farad)
    q_serie = z0 / max(1e-6, r_ohm)
    zeta = (r_ohm / 2.0) * _pymath.sqrt(c_farad / l_henry)
    bw = f0 / max(1e-6, q_serie)
    xl = 2.0 * _pymath.pi * freq_hz * l_henry
    xc = 1.0 / (2.0 * _pymath.pi * freq_hz * c_farad)
    z_net = _pymath.hypot(r_ohm, xl - xc)
    return {"f0": f0, "z0": z0, "q_factor": q_serie, "zeta": zeta, "bandwidth": bw, "xl": xl, "xc": xc, "z_net": z_net}


# ============================================================================
# 6. BANCO DE VERIFICACION AUTOMATICA (SELF-TEST)
# ============================================================================

def run_verification_suite() -> bool:
    # Test 1: Algebra compleja
    z1 = Complex(3.0, 4.0)
    z2 = Complex(1.0, -2.0)
    prod = z1.mul(z2)
    quot = prod.div(z2)
    assert abs(z1.magnitude() - 5.0) < 1e-12, "Fallo magnitud compleja"
    assert abs(prod.re - 11.0) < 1e-12 and abs(prod.im - (-2.0)) < 1e-12, "Fallo producto complejo"
    assert abs(quot.re - 3.0) < 1e-12 and abs(quot.im - 4.0) < 1e-12, "Fallo cociente complejo"

    # Test 2: Solver lineal real con pivoteo parcial (2x2: 2*x1 + 1*x2 = 5, 1*x1 + 3*x2 = 5 -> x1=2, x2=1)
    n, stride = 2, 4
    A_real = [0.0] * ((n + 1) * stride)
    A_real[1 * stride + 1] = 2.0
    A_real[1 * stride + 2] = 1.0
    A_real[1 * stride + 3] = 5.0
    A_real[2 * stride + 1] = 1.0
    A_real[2 * stride + 2] = 3.0
    A_real[2 * stride + 3] = 5.0
    x_sol = solve_linear_system(A_real, n, stride)
    assert abs(x_sol[1] - 2.0) < 1e-12 and abs(x_sol[2] - 1.0) < 1e-12, "Fallo solver lineal real"

    # Test 3: Solver lineal complejo con pivoteo forzado A[1,1] = 0 + j0
    # Sistema con solucion exacta x1 = 1 + j2, x2 = 1 + j3:
    # Fila 1: (0 + j0)*x1 + (2 + j1)*x2 = -1 + j7
    # Fila 2: (1 + j1)*x1 + (1 - j1)*x2 =  3 + j5
    Ar = [0.0] * ((n + 1) * stride)
    Ai = [0.0] * ((n + 1) * stride)
    br = [0.0, -1.0, 3.0]
    bi = [0.0, 7.0, 5.0]
    Ar[1 * stride + 2], Ai[1 * stride + 2] = 2.0, 1.0
    Ar[2 * stride + 1], Ai[2 * stride + 1] = 1.0, 1.0
    Ar[2 * stride + 2], Ai[2 * stride + 2] = 1.0, -1.0
    xr, xi = solve_linear_system_complex(Ar, Ai, n, stride, br, bi)
    assert abs(xr[1] - 1.0) < 1e-11 and abs(xi[1] - 2.0) < 1e-11, "Fallo solver complejo x1"
    assert abs(xr[2] - 1.0) < 1e-11 and abs(xi[2] - 3.0) < 1e-11, "Fallo solver complejo x2"

    # Test 4: Modelo Newton-Raphson de diodo y sensores
    d_comp = compute_diode_companion(0.7, 0.7)
    assert d_comp["id"] > 0 and d_comp["gEq"] > 0, "Fallo modelo companion de diodo"
    assert abs(compute_ntc_resistance(25.0, 10000.0, 3950.0) - 10000.0) < 1e-9, "Fallo NTC a 25C"

    # Test 5: Formateo SI y metricas RC
    assert format_si(1500, "Ω") == "1.5 kΩ", "Fallo format_si"
    rc = compute_rc_filter_metrics(1000.0, 1e-6, 159.154943)
    assert abs(rc["fc"] - 159.154943) < 1e-3, "Fallo frecuencia de corte RC"
    return True


if __name__ == "__main__":
    ok = run_verification_suite()
    print(f"[VERIFICACION MATEMATICA] Estado: {'OK (100% pruebas superadas)' if ok else 'ERROR'}")
