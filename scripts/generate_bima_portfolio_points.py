import json
import re
import time
import urllib.parse
import urllib.request
import urllib.error
from pathlib import Path


ROWS_TEXT = """
77855 284 Achern, Stadt Kirchstraße 91 Baden-Württemberg
76661 278 Philippsburg-Huttenheim Huttenheimer Straße Baden-Württemberg
76532 273 Baden-Baden, Stadt Rastatterstraße 5 Baden-Württemberg
76473 273 Iffezheim Außer Ort 37 Baden-Württemberg
73479 270 Ellwangen (Jagst) K3319 Baden-Württemberg
77654 284 Offenburg, Stadt An der K5369 Baden-Württemberg
79588 282 Efringen-Kirchen Engetalstraße 2-4 Baden-Württemberg
79395 282 Neuenburg am Rhein, Stadt Befehlsausfahrt Baden-Württemberg
77855 284 Achern, Stadt Am Achernsee 8 Baden-Württemberg
76287 272 Rheinstetten, Stadt Baden-Württemberg
75175 279 Pforzheim, Stadt Baden-Württemberg
75175 279 Pforzheim, Stadt Baden-Württemberg
72072 290 Tübingen Schindhau 2 Baden-Württemberg
72072 290 Tübingen Wankheimer Täle 24 Baden-Württemberg
97996 276 Niederstetten, Stadt Wildentierbach 100 Baden-Württemberg
97877 276 Wertheim, Stadt Rotkreuz Straße Baden-Württemberg
74523 268 Schwäbisch Hall, Stadt Wittighäuser Straße 27 Baden-Württemberg
72829 289 Engstingen Martin-Niemöller Straße 35 Baden-Württemberg
72525 289 Gutsbezirk Münsingen Am Wanderweg R1 Baden-Württemberg
72160 280 Horb am Neckar Gewann Kohlfeld Baden-Württemberg
72488 295 Sigmaringen Gewanne "Ziegeläcker" u.a. Baden-Württemberg
72488 295 Sigmaringen Binger Strasse 28 Baden-Württemberg
74936 267 Siegelsbach Wagenbacher Straße Baden-Württemberg
68723 278 Schwetzingen, Stadt Friedrichsfelder Landstraße 29 Baden-Württemberg
69124 274 Heidelberg, Stadt Alamo-Circle 53 Baden-Württemberg
73479 270 Ellwangen (Jagst) Georg-Elser- u. Reinhardstraße 2 Baden-Württemberg
97080 250 Würzburg, Stadt Veitshöchheimer Straße 100 Bayern
97261 250 Güntersleben Zum Ochsengrund Bayern
97772 247 Wildflecken, Markt Arnsbergstraße 26 Bayern
97772 247 Wildflecken, Markt Arnsbergstraße 35 Bayern
97772 247 Wildflecken, Markt An der alten Wache Bayern
86697 210 Oberhausen B16 Bayern
86697 210 Oberhausen Donauwörther Str. 19 Bayern
86972 225 Altenstadt Bayern
84082 230 Laberweinting, Neuhofen Huchelwies Bayern
84082 230 Laberweinting, Neuhofen Huchelwies Bayern
84082 230 Laberweinting, Neuhofen Huchelwies Bayern
97772 247 Wildflecken Reußendrofer Straße 75 Bayern
97772 247 Wildflecken Reußendrofer Straße 75 Bayern
97772 247 Wildflecken Reußendrofer Straße 75 Bayern
84085 227 Langquaid Eichbühl 23 Bayern
84085 227 Langquaid Eichbühl 23 Bayern
84085 227 Langquaid Eichbühl 23 Bayern
84085 227 Langquaid Eichbühl 23 Bayern
82256 214 Fürstenfeldbruck Maisacherstrasse 129 Bayern
85290 213 Geisenfeld Im Feilenmoos Bayern
85290 213 Geisenfeld An der St2335 Bayern
91126 213 Schwabach Regelbacher Str Bayern
86836 223 Obermeitingen Schwabstadler Straße 4b Bayern
86836 223 Obermeitingen Schwabstadler Straße 4b Bayern
91738 240 Pfofeld Ziegelweg Bayern
91738 240 Pfofeld Ziegelweg Bayern
96050 235 Bamberg Geisfelder Straße 96 Bayern
96050 235 Bamberg Geisfelder Straße 96 Bayern
96050 235 Bamberg Geisfelder Straße 96 Bayern
96050 235 Bamberg Geisfelder Straße 96 Bayern
85748 211 Garching Ingolstädter Landstraße 100 Bayern
96050 235 Bamberg Geisfelder Straße 96 Bayern
93053 232 Regensburg Dieselstraße 4 Bayern
85077 213 Manching Immelmannstraße 7 Bayern
86929 223 Penzing Kauferinger Str. Bayern
82256 214 Fürstenfeldbruck Von-Gravenreuth-Str. 3 Bayern
82481 225 Mittenwald Tiefkarstraße 20 Bayern
13585 77 Berlin Neuendorfer Straße 64-69 Berlin
12589 82 Berlin Fürstenwalder Allee 401 Berlin
15838 62 Am Mellensee Forst Kummersdorf 5 Brandenburg
14532 61 Stahnsdorf Hildegardstraße Brandenburg
14476 58 Groß Glienicke An der Landstraße nach Seeburg Brandenburg
15838 62 Am Mellensee An der Försterwiese 1 Brandenburg
15838 62 Am Mellensee An der Str. nach Luckenwalde 2-4 Brandenburg
14947 62 Nuthe-Urstromtal ohne Brandenburg
15838 62 Am Mellensee An der Str. nach Luckenwalde 2-4 Brandenburg
15377 59 Waldsieversdorf Straße zum Roten Luch 1A Brandenburg
15859 63 Storkow (Mark) Möllendorfer Straße 4 Brandenburg
03253 65 Hennersdorf Finsterwalder Straße Brandenburg
15713 62 Niederlehme Wernsdorfer Straße 1 Brandenburg
15306 59 Falkenhagen Brandenburg
15344 59 Strausberg Prötzeler Chaussee 25 Brandenburg
15859 63 Storkow (Mark) Beeskower Chaussee 15A Brandenburg
15344 59 Strausberg Mühlenweg 6 Brandenburg
28777 55 Bremen Betonstraße Bremen
20539 18 Hamburg Müggenburgerstraße 23 Hamburg
64295 185 Darmstadt Eberstädter Weg 87 Hessen
61169 176 Friedberg (Hessen) Usinger Str. 502 Hessen
36355 173 Grebenhain Zum Hohenrain 12 Hessen
35578 171 Wetzlar Westendstraße Hessen
35578 171 Wetzlar Hessen
64295 185 Darmstadt Nehring Str. 38-40 Hessen
64295 185 Darmstadt Flughafenstr. Hessen
63457 179 Hanau Depotstr. Hessen
35578 171 Wetzlar Magdalenenhäuser Weg 100 Hessen
35117 170 Münchhausen Dexbacher Straße Hessen
35260 170 Stadtallendorf Niederrheinische Straße 28a Hessen
35260 170 Stadtallendorf General-Nehring-Straße 3 Hessen
34233 167 Fuldatal Am Fliegerhorst 16 Hessen
34599 169 Neuental Depot-Straße Hessen
18273 17 Güstrow/Devwinkel Teterower Chaussee 25 Mecklenburg-Vorpommern
17039 16 Trollenhagen Flughafenstraße 10 Mecklenburg-Vorpommern
19061 12 Schwerin-Görries Zeppelinstraße 3 Mecklenburg-Vorpommern
19249 12 Lübtheen Lübbendorfer Chaussee 1 Mecklenburg-Vorpommern
17039 16 Trollenhagen Zum Fliegerhorst 3 Mecklenburg-Vorpommern
27404 30 Seedorf-Godenstedt Am Drögenberg 69 Niedersachsen
29223 44 Celle Hohe Wende 18 Niedersachsen
26603 24 Aurich Skagerrakstraße 8 Niedersachsen
27478 29 Cuxhaven Hauptstraße 300 Niedersachsen
38468 51 Ehra-Lessien Am Platz 10 Niedersachsen
38173 49 Sickte An der Wabe Niedersachsen
32049 132 Herford Saarstr. 2 Nordrhein-Westfalen
51149 92 Köln Kölner Straße 262 Nordrhein-Westfalen
33142 136 Büren Stöckerbusch 1 Nordrhein-Westfalen
48351 129 Everswinkel Mehringen Nordrhein-Westfalen
59071 144 Hamm Alter Uentroper Weg 2 Nordrhein-Westfalen
59071 144 Hamm Schützenstr. 2 Nordrhein-Westfalen
51147 92 Köln Flughafenstr. 1 Nordrhein-Westfalen
32425 132 Minden Kutenhauser Straße 72 Nordrhein-Westfalen
59379 144 Selm Auf der Koppel 100 Nordrhein-Westfalen
41179 108 Mönchengladbach Am Rickelrather Weg 35 Nordrhein-Westfalen
52355 89 Düren Im Eichenbruch 201 Nordrhein-Westfalen
52355 89 Düren Im Eichenbruch 201 Nordrhein-Westfalen
52355 89 Düren Im Eichenbruch 201 Nordrhein-Westfalen
45721 121 Haltern am See, Stadt Nordrhein-Westfalen
41372 110 Niederkrüchten Roermonder Straße 40 Nordrhein-Westfalen
48432 123 Rheine Ohner Damm 46 Nordrhein-Westfalen
48432 123 Rheine Ohner Damm 46 Nordrhein-Westfalen
51580 98 Reichshof Mohrenbacher Straße K53 Nordrhein-Westfalen
59073 144 Hamm Frielicker Weg 211 Nordrhein-Westfalen
53842 96 Troisdorf Alte Kölner Straße 1 Nordrhein-Westfalen
33605 131 Bielefeld Detmolder Str. 440 Nordrhein-Westfalen
33605 131 Bielefeld Jagdweg 3 Nordrhein-Westfalen
33605 131 Bielefeld Lipper Hellweg 243 Nordrhein-Westfalen
40213 105 Düsseldorf Grütersaaper Weg Nordrhein-Westfalen
52249 87 Eschweiler Phönixstraße 1 Nordrhein-Westfalen
47804 109 Krefeld, Stadt Stockweg 10 Nordrhein-Westfalen
41065 108 Mönchengladbach Kaldenkirchener Straße 131 Nordrhein-Westfalen
59494 145 Soest Hiddingser Weg 125 Nordrhein-Westfalen
57072 147 Siegen Herderstraße 2 Nordrhein-Westfalen
58640 149 Iserlohn Im Elsensiepen 15 Nordrhein-Westfalen
40629 105 Düsseldorf Knittkuhler Str. 2 Nordrhein-Westfalen
48149 128 Münster Hoher Heckenweg 284 Nordrhein-Westfalen
41179 108 Mönchengladbach Queens Avenue u.a. 114 Nordrhein-Westfalen
33334 131 Gütersloh Princess Royal Barracks 269 Nordrhein-Westfalen
33604 131 Bielefeld Jagdweg 75 Nordrhein-Westfalen
33332 131 Gütersloh Mansergh Barracks 1 Nordrhein-Westfalen
33098 136 Paderborn Husarenstraße 1 Nordrhein-Westfalen
33604 131 Bielefeld Oldentruper Straße 65 Nordrhein-Westfalen
54518 201 Bergweiler Zum Mesenberg 19 Rheinland-Pfalz
67292 208 Kirchheimbolanden Frankenstraße 21 Rheinland-Pfalz
67678 208 Mehlingen An der Heide 7 Rheinland-Pfalz
55494 199 Dichtelbach Im Wald 1 Rheinland-Pfalz
67657 208 Kaiserslautern Mannheimer Straße 3413 Rheinland-Pfalz
66869 208 Kusel Haischbachstraße 100 Rheinland-Pfalz
67346 207 Speyer Spaldinger Straße 100 Rheinland-Pfalz
76726 210 Germersheim Sondersheimerstraße 5 Rheinland-Pfalz
57520 196 Emmerzhausen an der B54 Rheinland-Pfalz
57520 196 Emmerzhausen an der B54 Rheinland-Pfalz
55743 200 Idar-Oberstein Im Stäbel 50 Rheinland-Pfalz
04880 150 Elsnig Butterstr. Sachsen
04880 150 Elsnig Sachsen
04849 150 Söllichau/Kossa Dahlenberger Straße 1 Sachsen
04862 150 Mockrehna Brunnenstraße 35 Sachsen
39288 69 Burg, Stadt Sachsen-Anhalt
39576 66 Hansestadt Stendal Möringer Weg 10/12 Sachsen-Anhalt
39317 66 Elbe-Parey Schopsdorfer Industriestraße 8 Sachsen-Anhalt
38820 68 Halberstadt, Stadt Friedrich-List-Straße Sachsen-Anhalt
39218 69 Schönebeck (Elbe) Magdeburger Straße 86-90 Sachsen-Anhalt
39638 66 Jävenitz Zum Prinzendamm 24 Sachsen-Anhalt
24106 5 Kiel Hertastraße 7 Schleswig-Holstein
24106 5 Kiel Arkonastr. 1 Schleswig-Holstein
25999 2 Kampen (Sylt) Brönshooger Weg 5 Schleswig-Holstein
23556 11 Lübeck Wüstenei Schleswig-Holstein
25980 2 Sylt-Ost Flughafenstraße 1 Schleswig-Holstein
24159 5 Kiel Boelckestraße 100 Schleswig-Holstein
25917 1 Leck Klixbüller Chaussee Schleswig-Holstein
24159 5 Kiel Schusterkrug 1 Schleswig-Holstein
24534 6 Neumünster Färberstr. 92 Schleswig-Holstein
25917 1 Leck Ketelsburger Weg 1 Schleswig-Holstein
24944 1 Flensburg, Stadt Am Sattelpl. 19-9 Schleswig-Holstein
25917 1 Leck Klixbüller Chaussee 12 Schleswig-Holstein
24106 5 Kiel Mecklenburger Str. 48-52 Schleswig-Holstein
24106 5 Kiel Mecklenburger Straße 48-52 Schleswig-Holstein
24109 5 Kiel Georg-Feydt-Weg 35 Schleswig-Holstein
24161 5 Altenholz Am Schießstand Schleswig-Holstein
24106 5 Kiel Uferstraße 21 Schleswig-Holstein
25878 2 Seeth Hauptstraße 100 Schleswig-Holstein
23826 8 Todesfelde Fredesdorfer Str. Schleswig-Holstein
25492 7 Heist Bültenkoppel 19 Schleswig-Holstein
25917 1 Leck Klixbüller Chaussee Schleswig-Holstein
"""


STATES = [
    ("mecklenburg-vorpommern", "Mecklenburg-Vorpommern"),
    ("nordrhein-westfalen", "Nordrhein-Westfalen"),
    ("baden-wuerttemberg", "Baden-Württemberg"),
    ("rheinland-pfalz", "Rheinland-Pfalz"),
    ("sachsen-anhalt", "Sachsen-Anhalt"),
    ("schleswig-holstein", "Schleswig-Holstein"),
    ("niedersachsen", "Niedersachsen"),
    ("brandenburg", "Brandenburg"),
    ("thueringen", "Thüringen"),
    ("saarland", "Saarland"),
    ("sachsen", "Sachsen"),
    ("bayern", "Bayern"),
    ("berlin", "Berlin"),
    ("bremen", "Bremen"),
    ("hamburg", "Hamburg"),
    ("hessen", "Hessen"),
]


def parse_row(line):
    state = next((label for _, label in STATES if line.endswith(label)), None)
    if not state:
        raise ValueError("Bundesland nicht erkannt: " + line)
    body = line[: -len(state)].strip()
    match = re.match(r"^(\d{5})\s+(\d+)\s+(.+)$", body)
    if not match:
        raise ValueError("Zeile nicht parsebar: " + line)
    plz, wahlkreis, address_text = match.groups()
    return {
        "plz": plz,
        "wahlkreis": wahlkreis,
        "address_text": address_text,
        "bundesland": state,
        "bundeslandSlug": {label: slug for slug, label in STATES}[state],
        "raw": line,
    }


def slugify(value):
    value = value.translate(str.maketrans({
        "ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss",
        "Ä": "ae", "Ö": "oe", "Ü": "ue",
    })).lower()
    return re.sub(r"[^a-z0-9]+", "-", value).strip("-")[:80] or "punkt"


def query_photon(query):
    url = "https://photon.komoot.io/api/?" + urllib.parse.urlencode({
        "q": query,
        "limit": 1,
        "lang": "de",
    })
    req = urllib.request.Request(url, headers={
        "User-Agent": "RiskManager public OSM/Photon geocoding for BImA PDF list"
    })
    with urllib.request.urlopen(req, timeout=30) as res:
        data = json.loads(res.read().decode("utf-8"))
    features = data.get("features") or []
    if not features:
        return None
    item = features[0]
    lon, lat = item["geometry"]["coordinates"]
    props = item.get("properties", {})
    return {
        "lat": float(lat),
        "lon": float(lon),
        "display_name": clean_text(", ".join(str(props.get(k)) for k in ("name", "street", "postcode", "city", "state") if props.get(k))),
    }


def clean_text(value):
    return str(value).encode("utf-8", "replace").decode("utf-8").replace("\x00", "")


def geocode_row(row, cache):
    if row["raw"] in cache and cache[row["raw"]].get("lat") is not None:
        return cache[row["raw"]]

    queries = [
        f'{row["plz"]} {row["address_text"]}, {row["bundesland"]}, Deutschland',
        f'{row["address_text"]}, {row["bundesland"]}, Deutschland',
        f'{row["plz"]}, Deutschland',
    ]
    for query in queries:
        found = query_photon(query)
        time.sleep(0.35)
        if found:
            found["query"] = query
            cache[row["raw"]] = found
            return found

    fallback = {
        "lat": None,
        "lon": None,
        "display_name": "",
        "query": queries[-1],
    }
    cache[row["raw"]] = fallback
    return fallback


def main():
    rows = [parse_row(line.strip()) for line in ROWS_TEXT.splitlines() if line.strip()]
    if len(rows) != 187:
        raise SystemExit(f"Erwartet 187 Zeilen, gefunden {len(rows)}")

    cache_path = Path("docs/bima-portfolio-geocode-cache-photon.json")
    cache = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
    for item in cache.values():
        if isinstance(item, dict):
            item["display_name"] = clean_text(item.get("display_name", ""))
            item["query"] = clean_text(item.get("query", ""))

    for index, row in enumerate(rows, 1):
        geo = geocode_row(row, cache)
        cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        status = "ok" if geo.get("lat") is not None else "MISS"
        print(f"{index:03d}/187 {status}: {row['raw']}")

    missing = [row["raw"] for row in rows if cache[row["raw"]].get("lat") is None]
    if missing:
        raise SystemExit("Keine Koordinate für:\n" + "\n".join(missing))

    points_by_state = {}
    for index, row in enumerate(rows, 1):
        geo = cache[row["raw"]]
        slug = row["bundeslandSlug"]
        points_by_state.setdefault(slug, []).append({
            "id": f'bima-portfolio-{slug}-{index:03d}-{slugify(row["address_text"])}',
            "name": f'BImA-Portfolio: {row["plz"]} {row["address_text"]}',
            "lat": round(geo["lat"], 7),
            "lon": round(geo["lon"], 7),
            "category": "retained_military",
            "subtype": "portfolio",
            "radiusMeters": 0,
            "tags": {
                "source": "Anlage zum Schreiben BMVg vom 27.10.2025, Tabelle 'zur Rückgabe anstehende Bundeswehr-Liegenschaften'",
                "source_url": "https://table.media/assets/berlin/liegenschaften_liste.pdf",
                "bundesland": row["bundesland"],
                "plz": row["plz"],
                "bundestagswahlkreis": row["wahlkreis"],
                "address_text": row["address_text"],
                "geocode_query": geo.get("query", ""),
                "geocode_display_name": geo.get("display_name", ""),
                "note": "Grobe blaue Punktmarkierung aus öffentlich geokodierter Tabellenadresse; kein Gefahrenzonen-Puffer.",
            },
        })

    for slug, points in sorted(points_by_state.items()):
        target = Path("data") / slug / "retained_military_portfolio.json"
        target.write_text(json.dumps({"points": points}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    manifest_path = Path("data/sources.json")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    existing_ids = {item.get("id") for item in manifest.get("sources", [])}
    label_by_slug = dict(STATES)
    for slug, points in sorted(points_by_state.items()):
        source_id = f"{slug}-retained-military-portfolio"
        entry = {
            "id": source_id,
            "label": f"{label_by_slug[slug]} – BImA-Portfolio aus BMVg-Liste (blaue Punkte)",
            "file": f"{slug}/retained_military_portfolio.json",
            "format": "points",
            "category": "retained_military",
            "riskRadiusMeters": 0,
        }
        if source_id in existing_ids:
            for item in manifest["sources"]:
                if item.get("id") == source_id:
                    item.update(entry)
                    break
        else:
            manifest["sources"].append(entry)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print("created", sum(len(v) for v in points_by_state.values()), "points in", len(points_by_state), "states")


if __name__ == "__main__":
    main()
