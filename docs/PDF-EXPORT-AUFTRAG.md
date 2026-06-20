# Auftrag: Mehrseitiger PDF-Bericht (Übergabe an nächsten Agenten)

Stand: 2026-06-03. Diese Datei beschreibt **vollständig**, was noch umzusetzen ist.
Bitte zuerst `AGENTS.md` lesen (kein Build-Schritt, reines HTML/CSS/Vanilla-JS,
Bibliotheken nur per CDN, Oberfläche/Inhalte auf Deutsch, OSM-Attribution erhalten).

---

## 1. Ziel (vom Nutzer bestätigt)

Der bestehende „PDF-Bericht"-Export (`js/export.js`, aktuell nur `window.print()`
einer Einzelansicht) soll durch eine **mehrseitige, automatisch generierte PDF**
ersetzt werden. Der Bericht soll echten Mehrwert bieten und alle Informationen
enthalten. Die PDF darf **beliebig viele Seiten** haben.

**Vom Nutzer getroffene Entscheidungen (verbindlich):**
1. **Gliederung:** Pro **Anlagentyp ein Kapitel** (Flugplätze, Kasernen,
   Übungsplätze, Radar/Funk, Häfen/Marine, Krankenhäuser, Schulen, Depots/Lager,
   Tanklager, Wehrtechnische Dienststellen, Dienststellen, Sonstige – siehe
   `CONFIG.militarySubtypeFilters` in `js/config.js`).
2. Pro Kapitel:
   - **eine Übersichtskarte von ganz Deutschland** (alle Anlagen dieses Typs), und
   - **Detailkarten gruppiert pro Landkreis / kreisfreie Stadt** – jeweils so nah
     herangezoomt, dass die **einzelnen Liegenschaften unterscheidbar** sind.
3. **Keine Tabellen** – ausschließlich Karten.

Nur Kreise, die mindestens eine Anlage des jeweiligen Typs enthalten, bekommen
eine Detailkarte. Nur Anlagentypen mit ≥ 1 Objekt bekommen ein Kapitel.

---

## 2. Bereits erledigt (Vorarbeit)

- **Landkreis-Grenzen liegen vor:** `data/kreise.geojson` (400 Kreise, Stand 2023,
  vereinfacht auf ~1,1 MB). **Lizenz: dl-de/by-2-0 (kommerziell nutzbar!)** –
  Attribution `© GeoBasis-DE / BKG (2023)` ist Pflicht und muss im PDF erscheinen.
  Diese Datei ist **bewusst NICHT** in `data/sources.json` eingetragen (sie ist
  keine Risiko-Datenquelle, sondern nur Geometrie für die Kreis-Zuordnung).
  Schema je Feature:
  ```json
  {
    "type": "Feature",
    "properties": {
      "name": "Nordfriesland",          // Kurzname
      "full": "Kreis Nordfriesland",     // Langname
      "type": "Kreis",                   // oder "Kreisfreie Stadt", "Landkreis", ...
      "bundesland": "Schleswig-Holstein",
      "code": "01054",                   // amtlicher Kreisschlüssel (AGS)
      "center": [54.6155, 8.8961]        // [lat, lon]
    },
    "geometry": { "type": "Polygon"|"MultiPolygon", "coordinates": [...] }  // [lon,lat]
  }
  ```
- Die übrige UI/Klassifizierung ist bereits fertig (PDF-Button existiert,
  Außenlandeplätze → `training_area`). **NICHT** anfassen.

---

## 3. Umzusetzen

### 3.1 Bibliotheken einbinden (`index.html`, vor `js/export.js`)
Per CDN ergänzen (Versionen pinnen, möglichst mit SRI):
- **jsPDF** (`jspdf.umd.min.js`, z. B. 2.5.x) → globales `window.jspdf.jsPDF`.
- **html2canvas** (1.4.x) → globales `window.html2canvas`.

### 3.2 `js/export.js` neu schreiben
Bestehende Print-Logik ersetzen. Der Klick auf `#export-pdf` startet die
asynchrone Generierung. Empfohlener Ablauf:

1. **Kreis-Daten laden** (einmalig, gecacht): `data/kreise.geojson` via `fetch`.
2. **Kreis-Zuordnung** je Feature: Punkt-in-Polygon mit dem bereits geladenen
   **turf** (`turf.booleanPointInPolygon(turf.point([lon,lat]), polygon)`).
   - Feature-Mittelpunkt steht in `f.center = [lat, lon]` → für turf `[lon, lat]`.
   - Vorfilter zur Beschleunigung: erst Bounding-Box-Test je Kreis, dann turf.
   - Treffer am Feature cachen (z. B. `f._kreis = {name, full, bundesland, code}`).
   - Kein Treffer (z. B. knapp außerhalb): Kreis „Ohne Zuordnung" / nach
     `f.bundesland` einsortieren. Robust bleiben, nicht abbrechen.
3. **Dedizierte Export-Karte** (nicht die sichtbare Karte stören):
   - Eigenes Container-DIV mit **fester Größe** (z. B. 1123×794 px ≈ A4 quer @96dpi),
     per CSS offscreen (`position:fixed; left:-10000px; top:0`), aber gerendert.
   - Eigene `L.map(container, {preferCanvas:true, zoomControl:false,
     attributionControl:false, …})` + Tile-Layer aus `CONFIG.tiles`.
   - **WICHTIG für html2canvas:** Tile-Layer mit `crossOrigin: true` erstellen,
     sonst „tainted canvas". (OSM-Tiles liefern `Access-Control-Allow-Origin: *`.)
4. **Pro Kapitel (Anlagentyp):**
   - a) **Übersichtskarte:** Export-Karte auf Deutschland-Bounds fitten
        (`map.fitBounds([[47.2,5.8],[55.1,15.1]])`), Layer mit allen Anlagen des
        Typs (Kreis-Marker wie in `app.js makeOverviewMarker`/`L.circle`), Tiles
        abwarten → mit html2canvas abfotografieren → als Seite in jsPDF.
   - b) **Detailkarten je Kreis:** Für jeden Kreis mit ≥1 Anlage dieses Typs:
        Export-Karte auf die Anlagen-Bounds dieses Kreises fitten (mit etwas
        Padding; eine Mindest-/Maximalzoomstufe setzen, damit einzelne
        Liegenschaften erkennbar sind, z. B. Zoom 11–15), Layer mit
        Gefahrenzonen-Kreisen/Konturen rendern → abfotografieren → Seite.
   - Jede Seite mit **Kopfzeile** versehen: Anlagentyp, „Übersicht Deutschland"
     bzw. „<Kreisname>, <Bundesland>", Objektanzahl, Seitennummer.
5. **Titelseite** (Seite 1): Titel, Erstelldatum, Gesamt-Objektzahl,
   Inhaltsübersicht (Kapitel + Objektzahlen je Typ).
6. **Fußzeile auf jeder Seite:** Haftungshinweis („Kein Anspruch auf
   Vollständigkeit …") + Quellen: `© OpenStreetMap-Mitwirkende (ODbL)`,
   `© GeoBasis-DE / BKG (2023)`.
7. **Speichern:** `doc.save("Risiko-Bericht-Deutschland.pdf")`.

### 3.3 Tile-Ladewartung (kritisch für Bildqualität)
Vor jedem html2canvas-Shot sicherstellen, dass alle Kacheln geladen sind:
- Auf `tileLayer` `'load'`-Event warten **plus** Sicherheits-Timeout (z. B.
  Promise.race aus Event und ~2500 ms), zusätzlich nach `setView/fitBounds` ein
  `map.invalidateSize()` und kurze Wartezeit. Nie ohne Timeout blockieren.

### 3.4 Fortschritt & UX
- Vollflächiges Overlay mit Fortschrittsbalken („Kapitel X/Y · Kreis A/B · Seite N")
  und **Abbrechen-Button** (Generierung sauber stoppbar machen).
- Da hunderte Seiten möglich sind (z. B. Kasernen über viele Kreise), kann die
  Erzeugung mehrere Minuten dauern. Zwischen den Captures `await yieldToUI()`
  (existiert in `app.js`) einstreuen, damit der Browser reaktionsfähig bleibt.
- Nach Abschluss/Abbruch Export-Container entfernen.

---

## 4. Wichtige Integrationspunkte (vorhandener Code)

- `js/config.js`: `CONFIG.tiles`, `CONFIG.categories`, `CONFIG.subtypeLabels`,
  `CONFIG.militarySubtypeFilters` (Kapitel-Definition: `id`, `label`, `subtypes`).
- `js/app.js` (globaler Scope, ohne `window.`-Präfix erreichbar):
  `allFeatures` (alle Features), `displayedFeatures`, `makeOverviewMarker(f,style)`,
  `yieldToUI()`, `escapeHtml()`. Ein Feature hat:
  `{id, name, category, subtype, center:[lat,lon], geometry, riskRadiusMeters,
    bundesland, tags, _area}`.
- Kapitel-Zuordnung eines Features zum Anlagentyp: über
  `filter.subtypes.indexOf(f.subtype || "military_area") !== -1`
  (analog `matchesActiveMilitarySubtypeFilter` in `app.js`). Nur
  `f.category === "military"` berücksichtigen (Kapitel sind militärische Typen).
- `js/export.js`: aktueller Inhalt (Print-Header/-Footer) darf entfernt werden.
  Die zugehörigen `@media print`-Regeln und `#print-header/#print-footer` in
  `index.html`/`css/styles.css` können bleiben oder entfernt werden (optional
  aufräumen). Der Button `#export-pdf` bleibt der Auslöser.

---

## 5. Lokal starten & verifizieren

Server: `python -m http.server 8000` → `http://localhost:8000`
(oder Preview-Konfig `.claude/launch.json`, Name `static`).

**Verifikations-Checkliste:**
1. Browser-Konsole ohne Fehler (insb. **kein** „tainted canvas"/CORS-Fehler beim
   Capturen – sonst fehlt `crossOrigin` am Tile-Layer).
2. PDF wird heruntergeladen und öffnet sich; Seite 1 = Titel/Inhalt.
3. Pro Anlagentyp: 1 Deutschland-Übersicht + Detailseiten je Kreis; Kacheln und
   Marker sind sichtbar (nicht leer/grau).
4. Detailkarten sind nah genug, um einzelne Liegenschaften zu unterscheiden.
5. Quellen/Attribution (OSM **und** BKG) stehen im PDF.
6. Abbrechen funktioniert; danach ist die sichtbare Haupt-Karte unverändert.

**Performance-Stichprobe:** Zuerst mit nur einem kleinen Typ testen
(z. B. „Häfen/Marine", 11 Objekte) bevor der Volllauf über alle Typen gestartet
wird.

---

## 6. Stolpersteine
- **GeoJSON-Reihenfolge:** `[lon, lat]` in Geometrien, aber `f.center` ist `[lat, lon]`.
- **CORS/tainted canvas:** Tile-Layer der Export-Karte zwingend mit `crossOrigin: true`.
- **Leaflet braucht Containergröße:** Export-Container muss eine echte Pixelgröße
  haben und im DOM hängen (offscreen ist ok), sonst laden keine Kacheln.
- **`fitBounds` bei einzelnem Punkt:** Bounds künstlich aufweiten oder
  `setView(center, zoom)` nutzen, sonst extremer Zoom.
- **Speicher:** Viele große Canvas-Bilder → JPEG mit moderater Qualität in jsPDF
  einfügen (`addImage(dataURL,'JPEG',...)`), Bilder nach Gebrauch dereferenzieren.
- **Lizenz/Verkauf:** `data/kreise.geojson` ist dl-de/by-2-0 (verkaufstauglich) –
  Attribution Pflicht. Keine GADM-Daten verwenden (nicht kommerziell nutzbar).
