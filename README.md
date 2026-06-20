# Risiko-Karte Deutschland

Statische Webseite, die auf einer Deutschland-Karte potenzielle Gefahrenbereiche im
Kriegsfall darstellt. Rot markierte Bereiche kennzeichnen potenzielle Angriffsziele
(derzeit militärische Anlagen). Um jede Anlage wird eine **Gefahrenzone von 1 km**
(Puffer entlang der Anlagengrenze) gezogen. Weit herausgezoomt zeigt eine **Heatmap**
die Risiko-Schwerpunkte, hineingezoomt die einzelnen Zonen und Anlagengrenzen.

Die Seite besteht aus zwei Teilen:

- **`index.html`** – Startseite / Landingpage: Hero, Funktionsübersicht, PDF-Bericht,
  Datenquellen und FAQ. Erster Eindruck und Einstiegspunkt.
- **`karte.html`** – die eigentliche interaktive Kartenanwendung (vormals `index.html`).

> **Kein Anspruch auf Vollständigkeit.** Reiner Informationszweck.
> Datenquelle: © OpenStreetMap-Mitwirkende (ODbL).

## Starten

Die Seite lädt die Daten per `fetch` und muss daher über einen **HTTP-Server** geöffnet
werden (ein direkter Doppelklick / `file://` scheitert an den Browser-Sicherheitsregeln).

Im Projektordner einen der folgenden Befehle ausführen und dann
<http://localhost:8000> im Browser öffnen:

```bash
# Python (vorinstalliert auf den meisten Systemen)
python -m http.server 8000

# oder Node.js
npx serve -l 8000
```

## Projektstruktur

```
index.html            Startseite / Landingpage (Hero, Funktionen, FAQ, Footer)
karte.html            Kartenanwendung: Bibliotheken (CDN), Karte, Hinweis-Banner
css/landing.css       Design-System der Startseite (getrennt von der Karten-CSS)
css/styles.css        Layout der Karte, Legende, Popups
js/config.js          Konfiguration: Karte, Farben, Kategorien, Zoom-Schwelle, Labels
js/geo.js             Geometrie-Helfer (OSM -> GeoJSON, Puffer, Fläche)
js/dataLoader.js      Manifest + Datendateien laden und normalisieren
js/app.js             Karte, Ebenen (Heatmap/Vektor), Zoom-Umschaltung, Legende, Popups
data/sources.json     Manifest aller Datenquellen
data/<bundesland>/    Ein Ordner je Bundesland (16 Stück) für die JSON-Dateien
data/berlin/military.json   Berlin-Daten (Overpass-Export)
AGENTS.md             Entwicklungs-Leitfaden für KI-Modelle / Mitwirkende
```

Es gibt für jedes der 16 Bundesländer einen Ordner unter `data/` (Slug ohne Umlaute,
z. B. `baden-wuerttemberg`, `nordrhein-westfalen`, `thueringen`). Pro Bundesland werden
die Dateien nach Kategorie benannt, z. B. `military.json`, `infrastructure.json`.

## Neue Daten hinzufügen (z. B. weiteres Bundesland)

1. Datendatei in den passenden Bundesland-Ordner legen, z. B.
   `data/brandenburg/military.json`.
2. In `data/sources.json` einen Eintrag im Array `sources` ergänzen:

```json
{
  "id": "brandenburg-military",
  "label": "Brandenburg – Militärische Anlagen",
  "file": "brandenburg/military.json",
  "format": "overpass",
  "category": "military",
  "riskRadiusMeters": 1000
}
```

Fertig – beim nächsten Laden erscheinen die neuen Bereiche automatisch.
(Vorlagen für weitere Einträge stehen im Feld `_examples` in `data/sources.json`.)

## Standorte vorschlagen (Community)

Besucher können über das Kartenpanel **„Standort vorschlagen"** fehlende Anlagen melden:
Punkt setzen, Fläche zeichnen oder Adresse suchen, dann ein kurzes Formular ausfüllen
(Name, Kategorie, Subtyp, Bundesland, Hinweis, optional Kontakt). Die Vorschläge werden
**nicht** automatisch auf der Karte angezeigt, sondern per E-Mail an den Betreiber gesendet,
der sie nach Prüfung manuell in `data/` übernimmt.

Der E-Mail-Versand läuft über **[FormSubmit.co](https://formsubmit.co)** (kostenlos, kein Server):

1. Endpoint in `js/config.js` → `submit.endpoint` setzen (Standard: die hinterlegte E-Mail).
2. **Aktivierung:** Die allererste Einreichung löst eine Bestätigungs-E-Mail von FormSubmit
   aus – den Link darin **einmal** anklicken. Danach kommt jede Einreichung an.
3. **E-Mail verbergen (optional):** Nach der Aktivierung liefert FormSubmit einen Alias-String;
   `submit.endpoint` dann auf `https://formsubmit.co/ajax/<alias>` umstellen, damit die Adresse
   nicht im Quelltext steht.

Jede E-Mail enthält ein fertiges **Übernahme-Snippet**:

- **Punkt** → ein `points`-Eintrag `{ "name", "lat", "lon", "subtype", "category" }`, der in die
  passende `data/<bundesland>/…json` (Format `points`) kopiert wird.
- **Fläche** → ein GeoJSON-`Feature` für eine `osm_exact_military.geojson`-FeatureCollection.

Abschalten lässt sich das Feature über `submit.enabled: false` in `js/config.js`.

## Unterstützte Datenformate

### `format: "overpass"` (aktuelle Daten)
OSM-Overpass-Export mit `{ "elements": [...] }`. Genutzt werden `way`- und
`relation`-Elemente mit eingebetteter `geometry`. Tags wie `name`, `military`,
`addr:*`, `wikipedia`, `website` werden für die Popups ausgewertet.

So kann man die Rohdaten z. B. über <https://overpass-turbo.eu> abfragen
(Beispiel für ein Bundesland):

```
[out:json][timeout:60];
area["name"="Brandenburg"]["admin_level"="4"]->.a;
( way["landuse"="military"](area.a);
  relation["landuse"="military"](area.a); );
out geom;
```

### `format: "points"` (für spätere, einfache Quellen)
Eine Liste von Einzelpunkten. Um jeden Punkt wird ein Kreis mit `radiusMeters` gezogen:

```json
[
  { "name": "Beispielziel", "lat": 52.5, "lon": 13.4, "category": "infrastructure", "radiusMeters": 1000 }
]
```

## Kategorien (Zieltypen)

Vorhandene Kategorien in `js/config.js` → `categories`:

- `military` – Militärische Anlagen (rot)
- `infrastructure` – Kritische Infrastruktur (orange)

Eine weitere Kategorie ergänzt man dort analog, z. B.:

```js
transport: {
  label: "Verkehrsknoten",
  zoneColor: "#1e5fc8",
  zoneFill: "#3b7be2",
  zoneFillOpacity: 0.25,
  outlineColor: "#0d3a7a"
}
```

Danach in einer Datenquelle `"category": "transport"` setzen. Die Legende wird
automatisch aus den geladenen Kategorien erzeugt. Für sprechende Subtyp-Bezeichnungen
ggf. `subtypeTagKeys` und `subtypeLabels` in `js/config.js` ergänzen.

## Konfiguration (Auszug, `js/config.js`)

- `map.center` / `map.zoom` – Startausschnitt
- `vectorZoomThreshold` – ab welcher Zoomstufe von Heatmap auf Detailansicht
  umgeschaltet wird (Standard: 10)
- `defaultRiskRadiusMeters` – Standard-Pufferradius (1000 m)
- `heat.*` – Aussehen der Heatmap
- `subtypeLabels` – deutsche Bezeichnungen der OSM-`military=*`-Typen

## Bekannte Hinweise

- **Zeichenkodierung:** Einige Namen in der Berlin-Quelldatei enthalten bereits
  defekte Zeichen (z. B. „Standorthallenschie?anlage" statt „…schießanlage"). Das
  stammt aus dem Quell-Export, nicht aus dieser Anwendung. Bei Bedarf lassen sich
  betroffene Namen direkt in der Datendatei korrigieren.
- **Puffer / Gefahrenzonen:** Die interaktive Karte (`js/app.js`) zeichnet keine
  1-km-Puffer mehr, sondern nur die gestrichelte Anlagenkontur (Detailansicht) bzw.
  Kreis-Marker (Übersicht). `turf.buffer` läuft ausschließlich noch im PDF-Export
  (`js/export.js`), also einmalig pro Bericht – kein Live-Performance-Thema mehr.
  Sollten künftig wieder Zonen auf der Karte gezeigt werden, empfiehlt sich, die
  Puffer vorab (offline) in fertige GeoJSON-Dateien zu berechnen.

## Verwendete Bibliotheken (CDN)

- [Leaflet](https://leafletjs.com/) – Karte
- [Leaflet.heat](https://github.com/Leaflet/Leaflet.heat) – Heatmap
- [Turf.js](https://turfjs.org/) – Puffer-/Flächenberechnung
