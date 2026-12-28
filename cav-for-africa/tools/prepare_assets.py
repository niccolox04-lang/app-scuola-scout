"""Genera tutti gli asset web partendo dalle fotografie originali.

Uso (dalla cartella del progetto):  python -I tools/prepare_assets.py
Richiede solo Pillow. Gli originali in assets/originals non vengono mai modificati.
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
ORIG = ROOT / "assets" / "originals"
OUT = ROOT / "public" / "img"
DATA = ROOT / "src" / "data"
CONF = json.loads((ROOT / "tools" / "crops.json").read_text(encoding="utf-8"))

for folder in ("photos", "cards", "cut", "scene"):
    (OUT / folder).mkdir(parents=True, exist_ok=True)
DATA.mkdir(parents=True, exist_ok=True)


def load(name):
    return ImageOps.exif_transpose(Image.open(ORIG / name)).convert("RGB")


def save(img, path, quality=82):
    img.save(path, "WEBP", quality=quality, method=6)


photos = {pid: load(name) for pid, name in CONF["photos"].items()}
meta = {"photos": {}, "items": {}}

for pid, img in photos.items():
    save(img, OUT / "photos" / f"{pid}.webp", 80)
    save(ImageOps.contain(img, (360, 360)), OUT / "photos" / f"{pid}-t.webp", 72)
    meta["photos"][pid] = {"w": img.width, "h": img.height}


def shape_points(item):
    if "poly" in item:
        return [tuple(p) for p in item["poly"]]
    if "ellipse" in item:
        cx, cy, rx, ry = item["ellipse"]
        return [(cx - rx, cy - ry), (cx + rx, cy + ry)]
    return None


def clamp(box, img):
    l, t, r, b = box
    return (max(0, int(l)), max(0, int(t)), min(img.width, int(r)), min(img.height, int(b)))


for iid, item in CONF["items"].items():
    img = photos[item["src"]]
    pts = shape_points(item)
    if pts:
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        bbox = clamp((min(xs), min(ys), max(xs) + 1, max(ys) + 1), img)
    else:
        bbox = clamp(item["card"], img)

    if "card" in item:
        card_box = clamp(item["card"], img)
    else:
        pad = int(max(bbox[2] - bbox[0], bbox[3] - bbox[1]) * 0.14) + 6
        card_box = clamp((bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad), img)
    card = img.crop(card_box)
    # Le foto piccole vengono ingrandite al massimo di 2x, senza inventare dettaglio.
    longest = max(card.size)
    if longest < 640:
        k = min(2.0, 640 / longest)
        card = card.resize((round(card.width * k), round(card.height * k)), Image.LANCZOS)
    save(card, OUT / "cards" / f"{iid}.webp", 84)

    # Ritaglio per la scena 3D: sagoma (con bordo morbido) oppure rettangolo.
    cut = img.crop(bbox).convert("RGBA")
    if pts:
        s = 4
        mask = Image.new("L", (cut.width * s, cut.height * s), 0)
        draw = ImageDraw.Draw(mask)
        if "poly" in item:
            draw.polygon([((x - bbox[0]) * s, (y - bbox[1]) * s) for x, y in pts], fill=255)
        else:
            draw.ellipse((0, 0, mask.width - 1, mask.height - 1), fill=255)
        mask = mask.resize(cut.size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.7))
        cut.putalpha(mask)
    # Oggetto simmetrico visibile solo per metà: la metà libera viene specchiata.
    if item.get("mirror"):
        whole = Image.new("RGBA", (cut.width * 2, cut.height))
        whole.paste(cut, (0, 0))
        whole.paste(ImageOps.mirror(cut), (cut.width, 0))
        cut = whole
    cut.save(OUT / "cut" / f"{iid}.webp", "WEBP", quality=88, method=6)
    meta["items"][iid] = {
        "src": item["src"],
        "bbox": list(bbox),
        "w": cut.width,
        "h": cut.height,
    }

# Scena: facciata, stendardo e roll-up ricavati dalle foto dell'edificio.
facade = load("facciata.jpeg")
save(facade, OUT / "scene" / "facciata.webp", 92)
hd = facade.resize((facade.width * 3, facade.height * 3), Image.LANCZOS)
hd = hd.filter(ImageFilter.UnsharpMask(radius=2.2, percent=60, threshold=3))
save(hd, OUT / "scene" / "facciata-x3.webp", 88)

inside = load("interno.jpg")
# QUAD: angoli sorgente in ordine alto-sx, basso-sx, basso-dx, alto-dx.
banner = inside.transform((600, 476), Image.QUAD, (163, 171, 164, 305, 376, 283, 369, 115), Image.BICUBIC)
save(banner, OUT / "scene" / "stendardo.webp", 90)
rollup = inside.transform((260, 600), Image.QUAD, (40, 318, 23, 549, 121, 546, 126, 318), Image.BICUBIC)
save(rollup, OUT / "scene" / "rollup.webp", 88)

# Dettagli veri dell'ambiente, ripresi dalle foto della bancarella (senza persone).
def scene_quad(pid, quad, size, name):
    save(photos[pid].transform(size, Image.QUAD, quad, Image.BICUBIC), OUT / "scene" / f"{name}.webp", 86)


scene_quad("p07", (66, 130, 88, 262, 216, 250, 192, 128), (320, 320), "targa")
scene_quad("p02", (775, 130, 772, 228, 868, 210, 908, 95), (300, 300), "bacheca-grigia")
scene_quad("p02", (890, 130, 878, 210, 963, 212, 998, 100), (300, 280), "bacheca-sughero")

(DATA / "assets.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")

# Contact sheet degli originali.
W, H, cols = 400, 340, 5
names = sorted(p.name for p in ORIG.iterdir())
sheet = Image.new("RGB", (W * cols, H * ((len(names) + cols - 1) // cols)), "#f4ead9")
d = ImageDraw.Draw(sheet)
ids = {v: k for k, v in CONF["photos"].items()}
for i, name in enumerate(names):
    t = ImageOps.contain(load(name), (W - 16, H - 40))
    x, y = (i % cols) * W, (i // cols) * H
    sheet.paste(t, (x + 8, y + 32))
    d.text((x + 10, y + 10), f"{ids.get(name, '-')}  {name}", fill="#3a2418")
sheet.save(ROOT / "assets" / "contact-sheet.jpg", quality=86)

# Foglio di controllo dei ritagli (fondo scuro per vedere i bordi).
cuts = sorted((OUT / "cut").glob("*.webp"))
C, cols = 230, 8
check = Image.new("RGB", (C * cols, C * ((len(cuts) + cols - 1) // cols)), "#27405a")
d = ImageDraw.Draw(check)
for i, p in enumerate(cuts):
    t = ImageOps.contain(Image.open(p).convert("RGBA"), (C - 10, C - 28))
    x, y = (i % cols) * C, (i // cols) * C
    check.paste(t, (x + 5, y + 22), t)
    d.text((x + 6, y + 6), p.stem, fill="white")
check.save(ROOT / "assets" / "controllo-ritagli.jpg", quality=86)
print(len(photos), "foto,", len(meta["items"]), "elementi generati")
