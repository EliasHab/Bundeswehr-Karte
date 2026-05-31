# Audit: Militaerische Anlagen

Stand: 2026-05-31

## Oeffentliche Quellen

- OpenStreetMap / Overpass-ID-Abgleich: alle lokal enthaltenen OSM-Objekte wurden gegen den aktuellen OSM-Stand geprueft.
- Bundeswehr Karriere: oeffentliche Standortkarte `Bundeswehrstandorte in Deutschland` (`https://www.bundeswehrkarriere.de/downloads/bundeswehrstandorte-in-deutschland/916`).
- Bundeswehr/BMVg: `Die Stationierung der Bundeswehr in Deutschland` (`https://www.bundeswehr.de/resource/blob/61186/3cd279dd2baa05276c91a4911955075b/20190620-stationierung-der-bundeswehr-data.pdf`).
- BKG/GDZ: Produktseite `Liegenschaften der Bundeswehr (LiegenschaftenBW)` (`https://gdz.bkg.bund.de/index.php/default/liegenschaftenbw-liegenschaftenbw.html`), offizieller Flaechendatensatz mit Aktualitaetsstand 04.2025. Der Datensatz ist nicht frei herunterladbar und wurde nicht in die Karte uebernommen.

Der Textauszug der Bundeswehr-Standortkarte liegt als Kontrollliste in
`docs/bundeswehr-standortkarte-extract.txt`. Die Liste enthaelt Ortsnamen, aber
keine einzelnen Flaechen oder Anlagengrenzen.
Der Abgleich dieser Ortsliste mit den lokalen OSM-Daten liegt in
`docs/military-location-audit.json` und `docs/military-location-audit.md`.

## Ergebnis der Bereinigung

- Aktuell in der Karte nutzbar: 1214 militaerische OSM-Flaechen (`way`/`relation`; einzelne OSM-`node`-Objekte werden vom Loader ignoriert).
- Doppelte OSM-IDs: 0.
- `military=abandoned`: 0.
- Alle aktuell enthaltenen Objekte waren beim ID-Abgleich weiterhin in OSM vorhanden.
- Entfernt wurden doppelte Eintraege, `military=abandoned`, klar als ehemalig markierte Anlagen, reine historische Ruinen/Westwall-Objekte und namenlose Einzelgebaeude innerhalb groesserer militaerischer Flaechen.

Zusaetzlich entfernt nach der letzten Sichtung:

- `bayern way/26498312`: `designation=Ehemalige Standortschiessanlage`.
- `nordrhein-westfalen way/813929462`: `description:de=ehem. Truppenuebungsplatz Geisheide`.
- `rheinland-pfalz way/408385771`: `Reste der Panzersperre - Drachenzaehne`.
- `rheinland-pfalz way/408601216`: historisches Westwall-/Ruinenobjekt.
- `rheinland-pfalz way/546820074`: `historic=ruins`.

Zusaetzlich ergaenzt nach Standortkarten-Abgleich:

- `schleswig-holstein way/34037104`: `Schießgebiet Todendorf`, `military=range`.
- `schleswig-holstein way/128989477`: `Nördlicher Gefahrenbereich`, `military=range`.

Bewusst behalten:

- Aktive Kasernen mit `old_name`, weil das nur fruehere Namen dokumentiert.
- `Theodor-Blank-Kaserne`, obwohl die Beschreibung auf den ehemaligen Flugplatz verweist; die aktuelle Flaeche ist als Kaserne getaggt.
- Ehemalige HAWK-Stellung in Schleswig-Holstein, weil der OSM-Hinweis eine weitere Nutzung als Uebungsplatz fuer Lufttransporte nennt.
- Weitere Sonderfaelle sind in `docs/military-special-cases.md` dokumentiert.

## Typisierung der groben Flaechen

Die exakte Grenzgeometrie wird nicht als entscheidend behandelt. Relevant ist die grobe genutzte Flaeche und der erkennbare Anlagentyp. Die Karte leitet den Subtyp jetzt auch aus oeffentlichen OSM-Hinweisen wie `name`, `description`, `designation`, `note` und `operator` ab, wenn kein aussagekraeftiges `military=*` vorhanden ist.

Aktuelle Subtyp-Verteilung:

- Militaerische Flaeche: 371
- Kaserne: 290
- Truppenuebungsplatz: 161
- Bunker: 98
- Depot / Lager: 75
- Militaerflugplatz: 43
- Gefahrengebiet: 41
- Radar- / Funkanlage: 38
- Treibstofflager: 22
- Hindernisparcours: 20
- Militaerstuetzpunkt: 16
- Marinestuetzpunkt: 14
- Militaerische Dienststelle: 9
- Schiessplatz / Uebungsanlage: 5
- Radaranlage: 2
- Sperrgebiet: 2
- Einzelne Sondertypen: Kontrollpunkt, Schutzbau, Unterstuetzungseinrichtung, Raketenstellung, Militaergefaengnis, militaerische Wohnanlage, Krankenhaus.

## Unbenannte Eintraege

- Eintraege ohne eigenen Namen: 363.
- Davon ohne erkennbaren Subtyp nach der neuen Auswertung: 0.
- 112 unbenannte Eintraege konnten geometrisch einer benannten militaerischen Flaeche zugeordnet werden, z. B. Truppenuebungsplatz Senne, WTD 91, Fallschirmjaeger-Kaserne, Truppenuebungsplatz Oberlausitz, Truppenuebungsplatz Heuberg oder Standortuebungsplatz Ohrdruf.
- Weitere unbenannte Eintraege sind anhand ihrer Tags als Radar-/Funkanlage, Depot, Treibstofflager, Schiessanlage, Uebungsplatz, Bunker oder Gefahrengebiet erkennbar.
- Die vollstaendige Liste liegt in `docs/military-unknowns.json`; die Zusammenfassung liegt in `docs/military-unknowns.md`.

## Noch offen

- Der konservative Standortkarten-Abgleich ergab 156 Orts-Treffer und 128 offene Prueforte. Die Bundeswehr-Standortkarte listet Orte, nicht immer einzelne Flaechen. Ein fehlender Ortsname ist daher nur ein Pruefhinweis, kein automatischer Karteneintrag.
- Fuer verbleibende `Militaerische Flaeche` ohne genaueren oeffentlichen Hinweis kann nur der grobe Nutzungsstatus aus OSM angegeben werden.
- Browser-Verifikation im In-App-Browser war technisch nicht moeglich, weil die Browser-Automationsschicht beim Start abgebrochen ist. Die Daten- und Syntaxpruefung erfolgte lokal ueber die laufende Seite und die JSON-/JS-Dateien.
