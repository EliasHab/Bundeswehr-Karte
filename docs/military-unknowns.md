# Pruefliste: unbenannte militaerische Flaechen

Stand: 2026-05-31

Diese Datei fasst die Eintraege zusammen, die in OSM keinen eigenen Namen haben und
deshalb in der Karte frueher als unbekannte militaerische Anlage erschienen. Die
vollstaendige maschinenlesbare Liste liegt in `docs/military-unknowns.json`.

## Ergebnis

- Unbenannte Eintraege: 361.
- Eintraege mit abgeleitetem grobem Typ: 361.
- Eintraege ohne abgeleiteten Typ: 0.
- Geometrisch einer benannten militaerischen Flaeche zugeordnet: 112.

## Typen der unbenannten Eintraege

- Militaerische Flaeche: 193
- Bunker: 86
- Hindernisparcours: 17
- Gefahrengebiet: 16
- Truppenuebungsplatz: 14
- Kaserne: 11
- Depot / Lager: 8
- Radar- / Funkanlage: 4
- Schiessplatz / Uebungsanlage: 3
- Militaerstuetzpunkt: 3
- Radaranlage: 1
- Sperrgebiet: 1
- Unterstuetzungseinrichtung: 1
- Militaerische Wohnanlage: 1
- Militaerflugplatz: 1
- Militaerische Dienststelle: 1

## Haeufige uebergeordnete Flaechen

Diese Namen stammen aus umschliessenden, benannten OSM-Flaechen:

- Truppenuebungsplatz Senne: 36 Teilflaechen
- Wehrtechnische Dienststelle fuer Waffen und Munition: 30 Teilflaechen
- Fallschirmjaeger-Kaserne: 5 Teilflaechen
- Truppenuebungsplatz Oberlausitz: 5 Teilflaechen
- Truppenuebungsplatz Heuberg: 3 Teilflaechen
- Camp Aachen: 3 Teilflaechen
- Truppenuebungsplatz Hammelburg: 3 Teilflaechen
- Standortuebungsplatz Hohenpeissenberg-Guselried: 2 Teilflaechen
- Standortuebungsplatz Ohrdruf: 2 Teilflaechen

## Oeffentliche Hinweise

Bei 31 unbenannten Eintraegen enthalten die OSM-Tags zusaetzliche Klartext-Hinweise
in `description`, `description:de`, `designation`, `operator`, `note` oder `old_name`.
Beispiele:

- `baden-wuerttemberg way/550947288`: Gefahrengebiet, Beschreibung zu Kampfmittelbelastung.
- `baden-wuerttemberg way/1229499039`: Standortuebungsplatz.
- `bayern way/40759742`: Schiessanlage.
- `bayern way/801392868`: Munitionsdepot.
- `berlin way/112602532`: Radaranlage, Betreiber Bundeswehr.
- `brandenburg way/229467894`: Abgesetzter Technischer Zug 354.
- `mecklenburg-vorpommern way/55139196`: Abgesetzter Technischer Zug 352, Betreiber Bundeswehr.
- `schleswig-holstein way/33787158`: Radarstellung, Betreiber Bundeswehr.
- `schleswig-holstein way/95994358`: Panzerverladerampe.

## Grenze der Pruefung

Viele Eintraege sind in OSM nur als `landuse=military` ohne weiteren Klartext
getaggt. Fuer diese Flaechen kann aus oeffentlichen OSM-Daten nur die grobe Nutzung
als militaerische Flaeche abgeleitet werden. Eine genauere Bezeichnung wurde nicht
geraten.
