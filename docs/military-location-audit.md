# Abgleich: Bundeswehr-Standortkarte gegen lokale OSM-Daten

Stand: 2026-05-31

Quelle: Bundeswehr Karriere, Standortkarte `Bundeswehrstandorte in Deutschland`.
Die Standortkarte listet Orte, nicht einzelne Flaechen. Ein fehlender Texttreffer
ist deshalb ein Pruefhinweis und kein automatischer Beweis, dass eine Anlage in
der Karte fehlt.

## Ergebnis

- Aus der Standortkarte extrahierte Orte: 284.
- Orte mit konservativem Texttreffer in lokalen militaerischen OSM-Daten: 157.
- Orte ohne konservativen Texttreffer in lokalen militaerischen OSM-Daten: 127.
- Vollstaendige maschinenlesbare Liste: `docs/military-location-audit.json`.

## Beispiele fuer bestaetigte Treffer

- `RAMSTEIN-MIESENBACH`: Treffer `Ramstein Air Base`.
- `DOBERLUG-KIRCHHAIN`: Treffer `Heeresinstandsetzungslogistik Gesellschaft`.
- `WILHEMSHAVEN`: Treffer `Materialdepot Wilhelmshaven` (PDF-Text schreibt den Ort ohne zweites `L`).
- `FRANFURT AM MAIN`: Treffer `Kaserne Frankfurt-Hausen` (PDF-Text schreibt den Ort ohne `K`).
- `MUNSTER`: Treffer u. a. `Panzertruppenschule`, ohne Fehlmatch auf `Muenchsmuenster`.
- `MANCHING`: Treffer `Flugplatz Ingolstadt-Manching`.

## Offene Prueforte

Diese Orte haben keinen Texttreffer in den lokalen `military.json`-Dateien. Einige
koennen trotzdem korrekt abgedeckt sein, wenn OSM die Flaeche nur mit einem
Anlagennamen ohne Ortsnamen fuehrt. Andere Orte koennen Karriere-/Verwaltungs- oder
zivile Bundeswehrstandorte ohne relevante Flaeche sein.

## Bestaetigte Fehlstelle aus der Pruefliste

- `Putlos`: Die Bundeswehr veroeffentlicht eigene Datenblaetter zum
  `Truppenuebungsplatz Putlos`. Im lokalen Datenbestand fehlten die in OSM
  benannten Schiess-/Gefahrenbereiche vor Putlos/Todendorf. Ergaenzt wurden:
  - `schleswig-holstein way/34037104`: `Schießgebiet Todendorf`,
    `military=range`.
  - `schleswig-holstein way/128989477`: `Nördlicher Gefahrenbereich`,
    `military=range`.

## Manuell geklaerter Ort ohne Texttreffer

- `Erding`: In den lokalen OSM-Militaerdaten ist das
  `Wehrwissenschaftliches Institut fuer Werk- und Betriebsstoffe (WIWeB)` als
  grobe Flaeche enthalten (`bayern way/211144741`, Betreiber `BAAINBw`). Die
  grosse Flugplatz-/Fliegerhorst-Flaeche Erding ist in OSM oeffentlich als
  ehemalig/disused markiert und bleibt daher ausgeschlossen.

Auszug der offenen Prueforte:

- Gnoien
- Panker
- Bad Suelze
- Viereck
- Warnemuende
- Visselhoevede
- Rotenburg (Wuemme)
- Neustadt am Ruebenberge
- Holzminden
- Homberg (Efze)
- Friedrichsdorf
- Offenbach am Main
- Langen (Hessen)
- Kriegsfeld
- Lauda-Koenigshofen
- Kuelsheim
- Oberarnbach
- Nuernberg
- Dillingen an der Donau
- Setzingen
- Ellwangen (Jagst)
- Poecking
- Taufkirchen
- Freising
- Feldkirchen
- Neckarzimmern
- Muellheim
- Todtnau
- Pforzheim
- Greding
- Erding
- Neubiberg
- Bad Reichenhall
- Bayerisch Eisenstein
- Volkach
- Nobitz
- Koenigsbrueck
- Blankenburg (Harz)
- Maerkische Heide
- Amberg

Die vollstaendige Liste steht in `docs/military-location-audit.json` unter
`matchCount: 0`.

## Bewertung

Der Abgleich ist bewusst konservativ und sucht normalisierte Wortgruppen statt
beliebiger Teilstrings. Dadurch werden falsche Treffer wie `Amberg` in `Bamberg`
vermieden. Texttreffer sind trotzdem nur ein Indiz: Bei sehr allgemeinen Ortsnamen
wie `Heide`, `Burg`, `Hof` oder `Waren` kann ein Treffer weiterhin mehrdeutig sein.

Der Abgleich zeigt keine automatisch uebernehmbaren fehlenden Flaechen, weil die
Standortkarte keine Geometrien und keine eindeutigen Anlagennamen liefert. Sie
liefert aber eine konkrete Liste von Orten, die bei spaeterer manueller Recherche
priorisiert werden sollten.
