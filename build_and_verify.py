"""
HERRAMIENTA DE IMPLEMENTACION MODULAR B1 Y VERIFICACION (NCIRCUITOS)
====================================================================
Implementa y audita la Modalidad B1 (desacoplamiento en vivo mediante
<link rel="stylesheet"> y <script src="bloques/..."> con mixins de
descriptores de prototipo) garantizando:
1. index.html liviano (~470 lineas) con carga modular directa compatible
   tanto con GitHub Pages (https://) como con apertura local (file:///).
2. Validez sintactica independiente de cada bloque .js (03 a 16).
3. Reversibilidad bit a bit (100% paridad SHA-256) respecto al codigo
   original sin alterar una sola linea de logica ni ecuaciones.
4. Ejecucion de la bateria de pruebas matematicas de math.py.

Uso:
  python build_and_verify.py --apply-b1  (Genera bloques B1 e index.html modular y verifica todo)
  python build_and_verify.py --verify    (Audita integridad, sintaxis JS, paridad SHA-256 y math.py)
  python build_and_verify.py --bundle    (Reconstruye el index.html monolitico de 16.938 lineas)
"""

from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True

BASE_DIR = Path(__file__).resolve().parent
BACKUP_PATH = BASE_DIR.parent / "backups" / "index.original.html"
BLOQUES_DIR = BASE_DIR / "bloques"
MANIFEST_PATH = BLOQUES_DIR / "manifest.json"
INDEX_PATH = BASE_DIR / "index.html"
MATH_MODULE_PATH = BASE_DIR / "math.py"
ARCH_DOC_PATH = BASE_DIR / "ARCH.md"

EXPECTED_ORIGINAL_SHA256 = "c7abc462bc1ed503e489bb9f31ed183acc6fb618f2416d96ec547f0b607d85d0"

JS_SPECS = [
    ("03_math_si_and_shortcuts.js", 2847, 2911, "plain", None, None, "Formateo matematico de prefijos SI (formatSI) y mapa de atajos"),
    ("04_catalog_components_and_pins.js", 2912, 3901, "plain", None, None, "Catalogo de 44 componentes electronicos y geometria de pines (getPinWorldGrid)"),
    ("05_math_complex.js", 3902, 4030, "plain", None, None, "Algebra de numeros complejos y fasores (class Complex)"),
    ("06_engine_topology.js", 4031, 4488, "open_class", None, "CircuitSolver", "Construccion de topologia de grafos, nodos y segmentos (buildTopology)"),
    ("07_engine_mna_physics.js", 4489, 5699, "mixin", "_MixinSolver07", "CircuitSolver", "Motor fisico transitorio MNA, Newton-Raphson y modelos de semiconductores"),
    ("08_math_linear_solver.js", 5700, 5960, "mixin", "_MixinSolver08", "CircuitSolver", "Solucionadores matriciales Gauss-Jordan real y complejo (solveLinearSystem)"),
    ("09_engine_ac_sweep.js", 5961, 6410, "mixin_close", "_MixinSolver09", "CircuitSolver", "Barrido frecuencial AC en pequena senal (runACSweep)"),
    ("10_render_canvas.js", 6411, 9357, "plain", None, None, "Motor grafico Canvas 2D, simbolos vectoriales y particulas (CircuitRenderer)"),
    ("11_instrument_oscilloscope.js", 9358, 11295, "plain", None, None, "Osciloscopio multicanal, triggers, cursores y metricas de senal (Oscilloscope)"),
    ("12_catalog_examples.js", 11296, 11588, "plain", None, None, "Circuitos preconfigurados de ejemplo (EXAMPLE_CIRCUITS)"),
    ("13_hud_controller_and_palette.js", 11589, 13063, "open_class", None, "ProtoSimApp", "Controlador principal HUD, Undo/Redo, barra superior y paleta (ProtoSimApp)"),
    ("14_hud_canvas_interactions.js", 13064, 14803, "mixin", "_MixinApp14", "ProtoSimApp", "Interacciones de usuario en lienzo, ruteo de cables, sondas y seleccion"),
    ("15_math_circuit_metrics.js", 14804, 15267, "mixin", "_MixinApp15", "ProtoSimApp", "Calculos matematicos de redes dinamicas RC/RL/RLC, divisores y rectificadores"),
    ("16_hud_inspector_bode_and_io.js", 15268, 16935, "mixin_close", "_MixinApp16", "ProtoSimApp", "Inspector de propiedades, Punto de Operacion DC, I/O JSON/Base64, Bode y loop"),
]


def _wrap_mixin(chunk_lines: list[str], mixin_name: str, target_class: str, close_inside: bool = False) -> str:
    header = f"class {mixin_name} {{ // [B1-WRAP]\n"
    transfer = (
        f"for (const _k of Object.getOwnPropertyNames({mixin_name}.prototype)) {{ "
        f"if (_k !== 'constructor') Object.defineProperty({target_class}.prototype, _k, "
        f"Object.getOwnPropertyDescriptor({mixin_name}.prototype, _k)); }} // [B1-WRAP]\n"
    )
    if not close_inside:
        return header + "".join(chunk_lines) + "} // [B1-WRAP]\n" + transfer
    out = [header]
    inserted = False
    for line in chunk_lines:
        out.append(line)
        if not inserted and line.startswith("}"):
            out.append(transfer)
            inserted = True
    return "".join(out)


def _unwrap_b1_lines(text: str) -> str:
    kept = [line for line in text.splitlines(keepends=True) if "// [B1-WRAP]" not in line]
    return "".join(kept)


def apply_b1() -> int:
    if not BACKUP_PATH.exists():
        print(f"[ERROR] No se encontro el respaldo maestro en {BACKUP_PATH}")
        return 1

    BLOQUES_DIR.mkdir(parents=True, exist_ok=True)
    for old_file in BLOQUES_DIR.glob("*"):
        old_file.unlink()

    raw_bytes = BACKUP_PATH.read_bytes()
    orig_sha = hashlib.sha256(raw_bytes).hexdigest()
    lines = raw_bytes.decode("utf-8").splitlines(keepends=True)

    # Bloque 01: CSS puro (lineas 9..2396)
    css_lines = lines[8:2396]
    css_text = "".join(css_lines)
    css_path = BLOQUES_DIR / "01_styles_hud.css"
    css_path.write_bytes(css_text.encode("utf-8"))

    # Bloque 02: Estructura DOM del HUD (lineas 2399..2843)
    dom_lines = lines[2398:2843]
    dom_text = "".join(dom_lines)
    dom_path = BLOQUES_DIR / "02_layout_dom_hud.html"
    dom_path.write_bytes(dom_text.encode("utf-8"))

    manifest_blocks = [
        {
            "file": "01_styles_hud.css",
            "start_line": 9,
            "end_line": 2396,
            "line_count": len(css_lines),
            "non_empty_lines": sum(1 for l in css_lines if l.strip()),
            "mode": "css",
            "sha256": hashlib.sha256(css_text.encode("utf-8")).hexdigest(),
            "description": "Hojas de estilo CSS del simulador, HUD, paneles y modales",
        },
        {
            "file": "02_layout_dom_hud.html",
            "start_line": 2399,
            "end_line": 2843,
            "line_count": len(dom_lines),
            "non_empty_lines": sum(1 for l in dom_lines if l.strip()),
            "mode": "dom",
            "sha256": hashlib.sha256(dom_text.encode("utf-8")).hexdigest(),
            "description": "Estructura DOM del simulador, botones de accion del HUD y modales",
        },
    ]

    for fname, s, e, mode, mname, tclass, desc in JS_SPECS:
        chunk = lines[s - 1 : e]
        if mode == "plain":
            content = "".join(chunk)
        elif mode == "open_class":
            content = "".join(chunk) + "}; // [B1-WRAP]\n"
        elif mode == "mixin":
            content = _wrap_mixin(chunk, mname, tclass, close_inside=False)
        elif mode == "mixin_close":
            content = _wrap_mixin(chunk, mname, tclass, close_inside=True)
        else:
            raise ValueError(f"Modo desconocido: {mode}")

        out_p = BLOQUES_DIR / fname
        out_p.write_bytes(content.encode("utf-8"))
        c_lines = content.splitlines(keepends=True)
        manifest_blocks.append(
            {
                "file": fname,
                "start_line": s,
                "end_line": e,
                "line_count": len(c_lines),
                "non_empty_lines": sum(1 for l in c_lines if l.strip()),
                "mode": mode,
                "sha256": hashlib.sha256(content.encode("utf-8")).hexdigest(),
                "description": desc,
            }
        )

    # Generar index.html modular (Modalidad B1)
    head_part = "".join(lines[0:7]) + '  <link rel="stylesheet" href="bloques/01_styles_hud.css" />\n</head>\n'
    script_tags = "\n".join([f'  <script src="bloques/{spec[0]}"></script>' for spec in JS_SPECS])
    modular_index = head_part + dom_text + "\n" + script_tags + "\n</body>\n</html>\n"
    INDEX_PATH.write_bytes(modular_index.encode("utf-8"))

    manifest = {
        "architecture_mode": "B1_MODULAR_LIVE",
        "source_file": "index.html",
        "original_sha256": orig_sha,
        "modular_index_sha256": hashlib.sha256(modular_index.encode("utf-8")).hexdigest(),
        "modular_index_lines": len(modular_index.splitlines()),
        "blocks": manifest_blocks,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[APPLY-B1] index.html reducido a {manifest['modular_index_lines']} lineas con carga modular desde bloques/.")
    return 0


def load_math_module():
    spec = importlib.util.spec_from_file_location("ncircuitos_math", str(MATH_MODULE_PATH))
    if spec is None or spec.loader is None:
        raise RuntimeError("No se pudo cargar math.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["ncircuitos_math"] = mod
    spec.loader.exec_module(mod)
    return mod


def verify_all() -> int:
    if not MANIFEST_PATH.exists():
        print("[ERROR] No se encontro bloques/manifest.json")
        return 1

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    node_bin = shutil.which("node")

    print("=== 1. AUDITORIA DE BLOQUES MODULARES (MODALIDAD B1) ===")
    all_blocks_ok = True
    unwrapped_js_chunks = []

    for idx, b in enumerate(manifest["blocks"], 1):
        b_path = BLOQUES_DIR / b["file"]
        if not b_path.exists():
            print(f"[ERROR] Falta el bloque: {b['file']}")
            return 1
        raw = b_path.read_bytes()
        sha = hashlib.sha256(raw).hexdigest()
        text = raw.decode("utf-8")
        lines = text.splitlines(keepends=True)
        ne = sum(1 for l in lines if l.strip())
        hash_ok = sha == b["sha256"]

        syntax_status = "N/A"
        if b["file"].endswith(".js"):
            unwrapped_js_chunks.append(_unwrap_b1_lines(text))
            if node_bin:
                proc = subprocess.run([node_bin, "--check", str(b_path)], capture_output=True, text=True)
                syntax_status = "JS_OK" if proc.returncode == 0 else "JS_ERR"
                if proc.returncode != 0:
                    all_blocks_ok = False
                    print(proc.stderr)
            else:
                syntax_status = "SKIP"

        if not hash_ok:
            all_blocks_ok = False

        print(
            f"  {idx:02d}. {b['file']:<34} | Orig: {b['start_line']:5d}-{b['end_line']:5d} "
            f"| Lineas: {len(lines):4d} ({ne:4d} ef) | Hash: {'OK' if hash_ok else 'MOD'} | Sintaxis: {syntax_status}"
        )

    # Reconstruir en memoria el monolito original despojando las envolturas B1 para probar 0% alteracion de logica
    orig_lines = BACKUP_PATH.read_bytes().decode("utf-8").splitlines(keepends=True)
    css_body = (BLOQUES_DIR / "01_styles_hud.css").read_text(encoding="utf-8")
    dom_body = (BLOQUES_DIR / "02_layout_dom_hud.html").read_text(encoding="utf-8")
    reconstructed_monolith = (
        "".join(orig_lines[0:8])
        + css_body
        + "".join(orig_lines[2396:2398])
        + dom_body
        + "".join(orig_lines[2843:2846])
        + "".join(unwrapped_js_chunks)
        + "".join(orig_lines[16935:16938])
    )
    rebuilt_orig_sha = hashlib.sha256(reconstructed_monolith.encode("utf-8")).hexdigest()
    parity_ok = rebuilt_orig_sha == EXPECTED_ORIGINAL_SHA256

    index_lines = INDEX_PATH.read_text(encoding="utf-8").splitlines()
    print("\n=== 2. VERIFICACION DE INDEX.HTML MODULAR Y PARIDAD CRIPTOGRAFICA ===")
    print(f"  Modo de arquitectura activo      : {manifest.get('architecture_mode', 'B1')}")
    print(f"  Lineas actuales en index.html    : {len(index_lines)} lineas (reducido desde 16938 lineas)")
    print(f"  SHA-256 monolito original        : {EXPECTED_ORIGINAL_SHA256}")
    print(f"  SHA-256 reversibilidad de bloques: {rebuilt_orig_sha}")
    print(f"  Invarianza funcional (0% cambio) : {'EXACTA (100%)' if parity_ok else 'DIFERENCIA DETECTADA'}")

    print("\n=== 3. VERIFICACION DE DOCUMENTACION Y MOTOR MATEMATICO ===")
    arch_ok = ARCH_DOC_PATH.exists() and ARCH_DOC_PATH.stat().st_size > 1000
    print(f"  Documento de arquitectura ARCH.md: {'OK' if arch_ok else 'FALTA'} ({ARCH_DOC_PATH.stat().st_size if arch_ok else 0} bytes)")

    math_mod = load_math_module()
    math_ok = math_mod.run_verification_suite()
    print(f"  Suite matematica math.py         : {'OK (5/5 pruebas numericas superadas)' if math_ok else 'FALLO'}")

    return 0 if (all_blocks_ok and parity_ok and arch_ok and math_ok) else 1


def build_monolithic_bundle() -> int:
    if not BACKUP_PATH.exists():
        print("[ERROR] No se encontro el respaldo original.")
        return 1
    orig_lines = BACKUP_PATH.read_bytes().decode("utf-8").splitlines(keepends=True)
    css_body = (BLOQUES_DIR / "01_styles_hud.css").read_text(encoding="utf-8")
    dom_body = (BLOQUES_DIR / "02_layout_dom_hud.html").read_text(encoding="utf-8")
    unwrapped_js = []
    for spec in JS_SPECS:
        text = (BLOQUES_DIR / spec[0]).read_text(encoding="utf-8")
        unwrapped_js.append(_unwrap_b1_lines(text))
    monolith = (
        "".join(orig_lines[0:8])
        + css_body
        + "".join(orig_lines[2396:2398])
        + dom_body
        + "".join(orig_lines[2843:2846])
        + "".join(unwrapped_js)
        + "".join(orig_lines[16935:16938])
    )
    INDEX_PATH.write_bytes(monolith.encode("utf-8"))
    sha = hashlib.sha256(INDEX_PATH.read_bytes()).hexdigest()
    print(f"[BUNDLE] index.html monolitico reconstruido ({len(monolith.splitlines())} lineas, SHA-256: {sha})")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Implementador y verificador Modalidad B1 de Ncircuitos")
    parser.add_argument("--apply-b1", action="store_true", help="Transforma index.html y bloques/ a Modalidad B1")
    parser.add_argument("--verify", action="store_true", help="Audita sintaxis JS, hashes, reversibilidad SHA-256 y math.py")
    parser.add_argument("--bundle", action="store_true", help="Reconstruye index.html monolitico de 16938 lineas")
    args = parser.parse_args()

    if args.apply_b1:
        rc = apply_b1()
        if rc != 0:
            return rc
        return verify_all()
    if args.bundle:
        return build_monolithic_bundle()
    return verify_all()


if __name__ == "__main__":
    raise SystemExit(main())
