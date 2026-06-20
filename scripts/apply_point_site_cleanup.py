import json
import re
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
DOCS_DIR = ROOT / "docs"

STATE_LABELS = {
    "baden-wuerttemberg": "Baden-Württemberg",
    "bayern": "Bayern",
    "berlin": "Berlin",
    "brandenburg": "Brandenburg",
    "bremen": "Bremen",
    "hamburg": "Hamburg",
    "hessen": "Hessen",
    "mecklenburg-vorpommern": "Mecklenburg-Vorpommern",
    "niedersachsen": "Niedersachsen",
    "nordrhein-westfalen": "Nordrhein-Westfalen",
    "rheinland-pfalz": "Rheinland-Pfalz",
    "saarland": "Saarland",
    "sachsen": "Sachsen",
    "sachsen-anhalt": "Sachsen-Anhalt",
    "schleswig-holstein": "Schleswig-Holstein",
    "thueringen": "Thüringen",
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def slug_from_file(file_name):
    return file_name.split("/", 1)[0]


def source_array(data):
    return data if isinstance(data, list) else data.get("points", [])


def point_name(point):
    tags = point.get("tags") or {}
    return point.get("name") or tags.get("name") or ""


def find_point(file_name, name):
    path = DATA_DIR / file_name
    data = read_json(path)
    arr = source_array(data)
    for point in arr:
        if point_name(point) == name:
            return point
    return None


def remove_points(removals):
    removed = defaultdict(list)
    by_file = defaultdict(set)
    for item in removals:
        by_file[item["file"]].add(item["name"])

    for file_name, names in by_file.items():
        path = DATA_DIR / file_name
        data = read_json(path)
        arr = source_array(data)
        keep = []
        for point in arr:
            name = point_name(point)
            if name in names:
                removed[file_name].append(name)
            else:
                keep.append(point)
        if isinstance(data, list):
            write_json(path, keep)
        else:
            data["points"] = keep
            write_json(path, data)
    return removed


def bbox_polygon(hit):
    box = hit.get("boundingbox") or []
    if len(box) != 4:
        return None
    south, north, west, east = [float(value) for value in box]
    return {
        "type": "Polygon",
        "coordinates": [[
            [west, south],
            [east, south],
            [east, north],
            [west, north],
            [west, south],
        ]],
    }


def feature_id(name, osm_type, osm_id):
    base = name.lower()
    base = base.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")
    return f"osm-{osm_type}-{osm_id}-{base[:48]}"


def build_exact_features(summary, search_cache):
    grouped = defaultdict(list)
    skipped = []

    for item in summary["items"]:
        candidate = item["candidates"][0]
        source_file = item["sourceFile"]
        point = find_point(source_file, item["name"]) or {}
        point_tags = point.get("tags") or {}
        hit = None
        for candidate_hit in search_cache.get(item["name"], []):
            if (
                candidate_hit.get("osm_type") == candidate["osm_type"]
                and candidate_hit.get("osm_id") == candidate["osm_id"]
            ):
                hit = candidate_hit
                break
        if not hit:
            skipped.append({"name": item["name"], "reason": "Nominatim-Treffer nicht im Cache gefunden"})
            continue

        geometry = hit.get("geojson")
        note = "Genaue Geometrie aus öffentlichem OSM/Nominatim-Treffer; ersetzt grobe Punktmarkierung."
        if not geometry or geometry.get("type") not in ("Polygon", "MultiPolygon"):
            geometry = bbox_polygon(hit)
            note = (
                "OSM-Treffer liefert keine Fläche; als Bounding-Box-Polygon aus öffentlichem "
                "Nominatim-Treffer übernommen, weil die Karte Linien nicht unterstützt."
            )
        if not geometry:
            skipped.append({"name": item["name"], "reason": "Keine unterstützte Geometrie"})
            continue

        slug = slug_from_file(source_file)
        subtype = point.get("subtype") or point_tags.get("military") or candidate.get("type") or None
        feature = {
            "type": "Feature",
            "geometry": geometry,
            "properties": {
                "id": feature_id(item["name"], candidate["osm_type"], candidate["osm_id"]),
                "name": item["name"],
                "category": point.get("category") or "military",
                "subtype": subtype,
                "bundesland": STATE_LABELS.get(slug, slug),
                "bundeslandSlug": slug,
                "riskRadiusMeters": point.get("radiusMeters", 1000),
                "source": "OpenStreetMap/Nominatim",
                "source_url": f"https://www.openstreetmap.org/{candidate['osm_type']}/{candidate['osm_id']}",
                "osm_type": candidate["osm_type"],
                "osm_id": candidate["osm_id"],
                "osm_category": candidate.get("category"),
                "osm_subtype": candidate.get("type"),
                "display_name": candidate.get("display_name"),
                "note": note,
            },
        }
        grouped[slug].append(feature)

    return grouped, skipped


def write_exact_sources(grouped):
    files = {}
    for slug, features in grouped.items():
        file_name = f"{slug}/osm_exact_military.geojson"
        collection = {
            "type": "FeatureCollection",
            "features": sorted(features, key=lambda f: f["properties"]["name"]),
        }
        write_json(DATA_DIR / file_name, collection)
        files[file_name] = len(features)
    return files


def update_manifest(files):
    manifest_path = DATA_DIR / "sources.json"
    manifest = read_json(manifest_path)
    existing_by_file = {source.get("file"): source for source in manifest.get("sources", [])}

    for file_name in sorted(files):
        slug = slug_from_file(file_name)
        entry = {
            "id": f"{slug}-osm-exact-military",
            "label": f"{STATE_LABELS.get(slug, slug)} – genaue OSM-Geometrien aus Punktprüfung",
            "file": file_name,
            "format": "geojson",
            "category": "military",
            "riskRadiusMeters": 1000,
        }
        if file_name in existing_by_file:
            existing_by_file[file_name].update(entry)
        else:
            manifest["sources"].append(entry)

    write_json(manifest_path, manifest)


def main():
    audit = read_json(DOCS_DIR / "point-sites-local-duplicate-audit.json")
    summary = read_json(DOCS_DIR / "point-sites-nominatim-geometry-summary.json")
    search_cache = read_json(DOCS_DIR / "point-sites-nominatim-search.json")

    duplicate_removals = [
        {"file": item["file"], "name": item["name"], "reason": "duplicate-likely"}
        for item in audit["items"]
        if item["status"] == "duplicate-likely"
    ]
    exact_removals = [
        {"file": item["sourceFile"], "name": item["name"], "reason": "replaced-by-osm-exact"}
        for item in summary["items"]
    ]

    grouped, skipped = build_exact_features(summary, search_cache)
    exact_files = write_exact_sources(grouped)
    update_manifest(exact_files)
    removed = remove_points(duplicate_removals + exact_removals)

    report = {
        "removedPointCount": sum(len(names) for names in removed.values()),
        "removedByFile": dict(removed),
        "duplicatePointCount": len(duplicate_removals),
        "exactGeometryCount": sum(exact_files.values()),
        "exactGeometryFiles": exact_files,
        "skippedExactGeometries": skipped,
    }
    write_json(DOCS_DIR / "point-sites-cleanup-applied.json", report)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
