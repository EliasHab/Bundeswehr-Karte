# AGENTS.md – Entwicklungs-Leitfaden für KI-Modelle

Diese Datei beschreibt **verbindlich**, wie KI-Modelle (und andere Mitwirkende) an
diesem Projekt weiterentwickeln sollen. Vor jeder Änderung lesen.

---

## 1. Zweck & Geltungsbereich

**Risiko-Karte Deutschland** ist eine statische Webseite (reiner Informationspunkt),
die auf einer Karte potenzielle Gefahrenbereiche im Kriegsfall darstellt. Datenbasis
sind **öffentliche OpenStreetMap-Daten** (Overpass-Export, Lizenz ODbL).

- Ziel: deutschlandweiter Überblick, wo potenzielle Angriffsziele liegen.
- Darstellung: Heatmap im Überblick, einzelne Gefahrenzonen (1-km-Puffer um die
  Anlagengrenze) plus Anlagenkontur in der Detailansicht.
- **Kein Anspruch auf Vollständigkeit.** Ausschließlich Information/Awareness.

**Nur öffentlich verfügbare Daten verwenden.** Keine geheimen, nicht-öffentlichen oder
operativ verwertbaren Informationen ergänzen. Der OSM-Attributionshinweis (© OpenStreetMap,
ODbL) muss in der UI erhalten bleiben.

---

## 2. Harte Regeln (must / never)

- **MUST**: Sprache der Oberfläche und der Inhalte ist **Deutsch**.
- **MUST**: Kein Build-Schritt, kein Framework, kein npm. Reines HTML/CSS/Vanilla-JS.
  Bibliotheken kommen per CDN (siehe `karte.html`). `index.html` ist die
  Startseite/Landingpage; die Kartenanwendung liegt in `karte.html`.
- **MUST**: Jede neue Datenquelle wird im Manifest `data/sources.json` registriert.
  Es gibt **keine** automatische Verzeichnis-Erkennung.
- **MUST**: Nutzereingaben/Tag-Werte in Popups immer mit `escapeHtml` / `escapeAttr`
  (aus `js/app.js`) ausgeben.
- **MUST**: Zeichenkodierung **UTF-8** beibehalten; Datendateien nicht neu kodieren.
- **NEVER**: Den OSM-Attributionshinweis entfernen.
- **NEVER**: Geheime/nicht-öffentliche Zielinformationen hinzufügen.
- **NEVER**: Die Quelldatei `export.json` im Wurzelverzeichnis verändern (Rohbestand).

---

## 3. Architektur & Datenfluss

```
data/sources.json ──► dataLoader.js ──► einheitliche Features ──► app.js
                          │                                          │
                          ├─ parseOverpass()  (format: "overpass")   ├─ Heatmap (Überblick)
                          ├─ parsePoints()    (format: "points")     └─ Vektor: Puffer + Kontur
                          └─ parseGeoJson()   (format: "geojson")
                                   │
                              geo.js (OSM→GeoJSON, turf.buffer, turf.area)
```

Dateien (Skript-Reihenfolge in `karte.html` ist **bindend**):
`config.js → geo.js → dataLoader.js → app.js`. Alle nutzen **globale** Funktionen/Objekte
(kein Modul-System). Hinweis: Top-Level `let`/`const` landen **nicht** auf `window`;
beim Debuggen Bezeichner direkt verwenden (z. B. `map`, nicht `window.map`).

| Datei | Verantwortung | Hier ändern für … |
|---|---|---|
| `js/config.js` | Karte, Farben, Kategorien, Zoom-Schwelle, Subtyp-Labels | Aussehen, neue Kategorien/Labels, Radius |
| `js/geo.js` | OSM→GeoJSON, Puffer (`bufferGeometry`), Fläche | neue Geometrie-/Pufferlogik |
| `js/dataLoader.js` | Laden + Normalisieren der Quellen | neues Datenformat, neue Tag-Auswertung |
| `js/app.js` | Karte, Ebenen, Zoom-Umschaltung, Legende, Popups | Rendering, Popup-Inhalt, UI-Verhalten |

---

## 4. Einheitliches Feature-Modell

`dataLoader.js` normalisiert **jede** Quelle in dieses Objekt:

```js
{
  id,             // eindeutig, z. B. "berlin-military:way/4674820"
  name,           // string | null
  category,       // "military" | "infrastructure" | ...  (Schlüssel aus config.categories)
  subtype,        // string | null  (z. B. "barracks", "plant")
  sourceLabel,    // Anzeigename der Quelle
  center: [lat, lon],
  geometry,       // GeoJSON Polygon | MultiPolygon | Point  (Koordinaten in [lon, lat]!)
  riskRadiusMeters,
  tags            // Original-OSM-Tags
}
```

**Wichtig:** OSM liefert `{lat, lon}`, GeoJSON erwartet `[lon, lat]`. Konvertierung
passiert in `geo.js`. Wer Geometrie anfasst, muss diese Reihenfolge beachten.

---

## 5. Ordnerstruktur der Daten

Pro Bundesland ein Ordner unter `data/` (Slug ohne Umlaute):

```
data/
  sources.json
  baden-wuerttemberg/   bayern/        berlin/        brandenburg/
  bremen/               hamburg/       hessen/        mecklenburg-vorpommern/
  niedersachsen/        nordrhein-westfalen/   rheinland-pfalz/   saarland/
  sachsen/              sachsen-anhalt/        schleswig-holstein/ thueringen/
```

Dateibenennung **je Kategorie**: `military.json`, `infrastructure.json`, …
Beispiel: `data/bayern/military.json`, `data/bayern/infrastructure.json`.

---

## 6. Aufgaben-Rezepte

### 6a. Daten für ein Bundesland hinzufügen
1. Rohdaten via Overpass holen (Beispiel Militär für ein Bundesland):
   ```
   [out:json][timeout:120];
   area["name"="Bayern"]["admin_level"="4"]->.a;
   ( way["landuse"="military"](area.a);
     relation["landuse"="military"](area.a); );
   out geom;
   ```
   Kritische Infrastruktur (Beispiel – nach Bedarf anpassen):
   ```
   [out:json][timeout:180];
   area["name"="Bayern"]["admin_level"="4"]->.a;
   ( way["power"="plant"](area.a);   relation["power"="plant"](area.a);
     way["power"="substation"](area.a);
     way["man_made"="water_works"](area.a);
     way["man_made"="wastewater_plant"](area.a); );
   out geom;
   ```
   **`out geom;` ist Pflicht** – sonst fehlt die eingebettete Geometrie.
2. Ergebnis als Datei speichern, z. B. `data/bayern/military.json`.
3. In `data/sources.json` einen Eintrag im Array `sources` ergänzen
   (Vorlagen siehe `_examples` in derselben Datei). `id` muss eindeutig sein.
4. Lokal verifizieren (Abschnitt 8).

### 6b. Neue Kategorie (Zieltyp) hinzufügen
1. In `js/config.js → categories` einen Eintrag mit eigener Farbe ergänzen.
2. Falls die Subtypen aus anderen OSM-Tags kommen: `subtypeTagKeys[<kategorie>]`
   um die relevanten Tag-Schlüssel ergänzen (erster Treffer gewinnt).
3. Sprechende deutsche Bezeichnungen in `subtypeLabels` ergänzen.
4. In der Datenquelle `"category": "<kategorie>"` setzen. Legende erscheint automatisch.

### 6c. Pufferradius oder Zoom-Verhalten ändern
- Radius global: `config.defaultRiskRadiusMeters` (bzw. pro Quelle `riskRadiusMeters`).
- Umschaltpunkt Heatmap ↔ Detail: `config.vectorZoomThreshold`.

---

## 7. Unterstützte Datenformate

### `format: "overpass"` (Standard)
OSM-Overpass-Export `{ "elements": [...] }`. Verwendet werden `way` (→ Polygon) und
`relation`/multipolygon (→ MultiPolygon mit Löchern aus `inner`-Ringen). Einzelne
`node`-Elemente werden ignoriert (kein Flächenbezug). Subtyp wird gemäß
`config.subtypeTagKeys[category]` aus den Tags gelesen.

### `format: "points"`
Einfache Liste; um jeden Punkt entsteht ein Kreis mit `radiusMeters`:
```json
[
  { "name": "Beispiel", "lat": 52.5, "lon": 13.4,
    "category": "infrastructure", "subtype": "plant", "radiusMeters": 1000 }
]
```

### `format: "geojson"`
GeoJSON-`FeatureCollection` für manuell gepflegte Flächen/Punkte, z. B. aus dem
Bearbeitungsmodus. Erwartet werden `Polygon`, `MultiPolygon` oder `Point`; Metadaten
stehen in `properties`, u. a. `name`, `category`, `subtype`, `bundesland`,
`bundeslandSlug`, `riskRadiusMeters` und `note`.

---

## 8. Lokal starten & verifizieren

Wegen `fetch` ist ein HTTP-Server nötig (`file://` scheitert an CORS):
```bash
python -m http.server 8000     # dann http://localhost:8000
```

**Verifikations-Checkliste nach jeder Änderung:**
1. Browser-Konsole zeigt **keine Fehler/Warnungen** (insb. keine „Puffer-Berechnung
   fehlgeschlagen").
2. Überblick (Start-Zoom): rote/orange Heatmap an den erwarteten Stellen, keine Vektoren.
3. Hineinzoomen (≥ `vectorZoomThreshold`): Heatmap aus, Pufferflächen + Anlagenkonturen an.
4. Popup einer Anlage zeigt Name, korrekten deutschen Subtyp, ggf. Adresse/Links.
5. Erwartete Objektanzahl (Legende „… Objekt(e) geladen") stimmt.

Schnell-Check im Browser-Kontext (Konsole/Eval):
```js
// erwartete Anzahl, Layer-Zustand
JSON.stringify({ zoom: map.getZoom(),
  heat: !!(heatLayer && map.hasLayer(heatLayer)),
  vector: !!(vectorLayer && map.hasLayer(vectorLayer)),
  count: vectorLayer ? vectorLayer.getLayers().length : 0 });
```

---

## 9. Bekannte Stolpersteine

- **Encoding der Quelldaten:** Manche Namen aus Overpass enthalten bereits defekte
  Zeichen (U+FFFD, z. B. „…schie?anlage"). Stammt aus der Quelle; nur in der jeweiligen
  Datendatei korrigieren, nicht raten/automatisch ersetzen.
- **GeoJSON-Reihenfolge:** `[lon, lat]`, nicht `[lat, lon]`.
- **Skalierung:** Puffer werden im Browser via Turf berechnet. Bei sehr großen,
  deutschlandweiten Datenmengen Puffer offline vorberechnen (fertige GeoJSON) oder
  nur sichtbare Features puffern. Für aktuelle Datenmengen unkritisch.
- **Port 8000 belegt:** vorhandenen Server beenden oder anderen Port wählen.
