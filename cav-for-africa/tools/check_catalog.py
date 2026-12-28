"""Controlla che ogni prodotto abbia immagini e un posto nella scena 3D.

Uso:  python -I tools/check_catalog.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
products = re.findall(r"^  p\('([\w-]+)'", (ROOT / "src/data/products.ts").read_text(encoding="utf-8"), re.M)
layout = (ROOT / "src/three/layout.ts").read_text(encoding="utf-8")
placed = re.findall(r"id: '([\w-]+)', kind", layout) + re.findall(r"id: '([\w-]+)',\n    kind", layout)
for group in re.findall(r"items: \[([^\]]*)\]", layout):
    placed += re.findall(r"'([\w-]+)'", group)
assets = json.loads((ROOT / "src/data/assets.json").read_text(encoding="utf-8"))

problems = []
for pid in products:
    if pid not in placed:
        problems.append(f"{pid}: non è nella scena 3D")
    if pid not in assets["items"]:
        problems.append(f"{pid}: manca il ritaglio")
    for folder in ("cards", "cut"):
        if not (ROOT / f"public/img/{folder}/{pid}.webp").exists():
            problems.append(f"{pid}: manca {folder}")
if len(set(products)) != len(products):
    problems.append("identificativi duplicati")
for pid in assets["photos"]:
    if not (ROOT / f"public/img/photos/{pid}.webp").exists():
        problems.append(f"{pid}: manca la foto")

print(f"{len(products)} prodotti, {len(assets['photos'])} fotografie")
print("\n".join(problems) or "Tutto a posto.")
raise SystemExit(1 if problems else 0)
