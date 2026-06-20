"""
Erzeugt drei Karten-Screenshots (Standard, Satellit, Gelände) für Deutschland.
Tiles werden direkt von den jeweiligen Tile-Servern geholt und zu einem Bild zusammengesetzt.
"""
import math, time, requests
from PIL import Image, ImageDraw
from io import BytesIO
import os

HEADERS = {"User-Agent": "MilitaerkarteDeutschland/1.0 (educational map project)"}

# --- Tile-Koordinaten für Deutschland bei Zoom 6 ---
ZOOM = 6

def lon_to_x(lon, z):
    return int((lon + 180) / 360 * (2 ** z))

def lat_to_y(lat, z):
    lat_r = math.radians(lat)
    return int((1 - math.log(math.tan(lat_r) + 1 / math.cos(lat_r)) / math.pi) / 2 * (2 ** z))

# Deutschland + etwas Rand
WEST, EAST, SOUTH, NORTH = 5.5, 15.5, 46.8, 55.4
X0 = lon_to_x(WEST, ZOOM)
X1 = lon_to_x(EAST, ZOOM)
Y0 = lat_to_y(NORTH, ZOOM)
Y1 = lat_to_y(SOUTH, ZOOM)

TILE_SIZE = 256
W = (X1 - X0 + 1) * TILE_SIZE
H = (Y1 - Y0 + 1) * TILE_SIZE

LAYERS = {
    "standard": {
        "url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        "out": "img/map-standard.jpg",
    },
    "satellite": {
        "url": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        "out": "img/map-satellite.jpg",
    },
    "terrain": {
        "url": "https://tile.opentopomap.org/{z}/{x}/{y}.png",
        "out": "img/map-terrain.jpg",
    },
}

OUT_DIR = os.path.dirname(os.path.abspath(__file__))

def fetch_tile(url):
    for attempt in range(3):
        try:
            r = requests.get(url, headers=HEADERS, timeout=10)
            if r.status_code == 200:
                return Image.open(BytesIO(r.content)).convert("RGB")
        except Exception as e:
            print(f"  retry {attempt+1}: {e}")
            time.sleep(1)
    return Image.new("RGB", (TILE_SIZE, TILE_SIZE), (200, 200, 200))

for key, cfg in LAYERS.items():
    print(f"\n=== {key} ===")
    canvas = Image.new("RGB", (W, H))
    for y in range(Y0, Y1 + 1):
        for x in range(X0, X1 + 1):
            url = cfg["url"].format(z=ZOOM, x=x, y=y)
            print(f"  {x},{y} -> {url}")
            tile = fetch_tile(url)
            px = (x - X0) * TILE_SIZE
            py = (y - Y0) * TILE_SIZE
            canvas.paste(tile, (px, py))
            time.sleep(0.05)  # polite rate limiting

    # Auf vernünftige Breite skalieren (max 900px)
    max_w = 900
    if canvas.width > max_w:
        ratio = max_w / canvas.width
        canvas = canvas.resize((max_w, int(canvas.height * ratio)), Image.LANCZOS)

    out_path = os.path.join(OUT_DIR, cfg["out"])
    canvas.save(out_path, "JPEG", quality=87, optimize=True)
    print(f"  -> saved: {out_path} ({canvas.size})")

print("\nFertig!")
