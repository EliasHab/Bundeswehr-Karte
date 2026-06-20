import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
DOCS_DIR = ROOT / "docs"
PLACE_CACHE = DOCS_DIR / "osm-place-nodes-germany-overpass.json"
REPORT_PATH = DOCS_DIR / "unnamed-military-place-enrichment.json"

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
PLACE_QUERY = """
[out:json][timeout:180];
area["ISO3166-1"="DE"][admin_level=2]->.de;
node["place"~"^(city|town|village|hamlet)$"](area.de);
out body;
""".strip()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=4) + "\n",
        encoding="utf-8",
    )


def download_place_nodes():
    if PLACE_CACHE.exists():
        payload = read_json(PLACE_CACHE)
        if any("lat" in el and "lon" in el for el in payload.get("elements", [])):
            return payload

    data = urllib.parse.urlencode({"data": PLACE_QUERY}).encode("utf-8")
    req = urllib.request.Request(
        OVERPASS_URL,
        data=data,
        headers={
            "User-Agent": "RiskManager public OSM locality enrichment",
            "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
        },
    )
    with urllib.request.urlopen(req, timeout=240) as res:
        payload = json.loads(res.read().decode("utf-8"))
    write_json(PLACE_CACHE, payload)
    return payload


def place_nodes(payload):
    nodes = []
    for el in payload.get("elements", []):
        tags = el.get("tags") or {}
        name = tags.get("name")
        if el.get("type") == "node" and name and "lat" in el and "lon" in el:
            nodes.append(
                {
                    "name": name,
                    "place": tags.get("place"),
                    "lat": float(el["lat"]),
                    "lon": float(el["lon"]),
                }
            )
    if not nodes:
        raise RuntimeError("Keine OSM-Ortsknoten gefunden.")
    return nodes


def bounds_center(bounds):
    if not bounds:
        return None
    return (
        (float(bounds["minlat"]) + float(bounds["maxlat"])) / 2,
        (float(bounds["minlon"]) + float(bounds["maxlon"])) / 2,
    )


def missing_name(tags):
    return not (
        tags.get("name")
        or tags.get("name:de")
        or tags.get("official_name")
        or tags.get("alt_name")
    )


def distance_km(a_lat, a_lon, b_lat, b_lon):
    mean_lat = math.radians((a_lat + b_lat) / 2)
    dx = (b_lon - a_lon) * 111.320 * math.cos(mean_lat)
    dy = (b_lat - a_lat) * 110.574
    return math.hypot(dx, dy)


def nearest_place(lat, lon, places):
    best = None
    best_distance = float("inf")
    for place in places:
        d = distance_km(lat, lon, place["lat"], place["lon"])
        if d < best_distance:
            best = place
            best_distance = d
    return best, best_distance


def enrich():
    manifest = read_json(DATA_DIR / "sources.json")
    places = place_nodes(download_place_nodes())
    report = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "method": "Namen für vorher namenlose militärische Overpass-Flächen wurden als 'Standort bei <nächster OSM-Ort>' ergänzt. Quelle der Ortsnamen: öffentliche OSM-place-Knoten aus Overpass.",
        "placeNodeCount": len(places),
        "updatedCount": 0,
        "files": {},
        "items": [],
    }

    for source in manifest.get("sources", []):
        if source.get("format") != "overpass":
            continue
        path = DATA_DIR / source["file"]
        data = read_json(path)
        changed = 0

        for el in data.get("elements", []):
            if el.get("type") not in ("way", "relation"):
                continue
            tags = el.setdefault("tags", {})
            if not missing_name(tags):
                continue
            center = bounds_center(el.get("bounds"))
            if not center:
                continue

            place, km = nearest_place(center[0], center[1], places)
            name = "Standort bei " + place["name"]
            tags["name"] = name
            changed += 1
            report["updatedCount"] += 1
            report["items"].append(
                {
                    "file": source["file"],
                    "osmType": el.get("type"),
                    "osmId": el.get("id"),
                    "lat": round(center[0], 7),
                    "lon": round(center[1], 7),
                    "name": name,
                    "nearestPlace": place["name"],
                    "nearestPlaceType": place.get("place"),
                    "distanceKm": round(km, 3),
                }
            )

        if changed:
            write_json(path, data)
            report["files"][source["file"]] = changed

    write_json(REPORT_PATH, report)
    print("UPDATED", report["updatedCount"])
    for file_name, count in report["files"].items():
        print(f"{file_name}\t{count}")


if __name__ == "__main__":
    enrich()
