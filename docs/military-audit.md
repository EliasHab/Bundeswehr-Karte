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

- Aktuell in der Karte nutzbar: 1199 militaerische OSM-Flaechen (`way`/`relation`; einzelne OSM-`node`-Objekte werden vom Loader ignoriert) plus 52 grobe Wikipedia-Punktstandorte.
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
- `brandenburg way/433723061`: `Bunker Koralle`, `ruins=yes`, heute als Fledermausquartier beschrieben.
- `mecklenburg-vorpommern way/868097086`: namenlose Ruinenflaeche mit `ruins:military=depot`.
- `schleswig-holstein way/762649569`: namenloses Ruinen-/Bunkerobjekt.
- `niedersachsen way/758604617` und `way/1485003874`: kleinteilige Verladestationsobjekte mit `ref=ehem. Panzergleis - Verladebahnhof`.

Zusaetzlich ergaenzt nach Standortkarten-Abgleich:

- `schleswig-holstein way/34037104`: `Schießgebiet Todendorf`, `military=range`.
- `schleswig-holstein way/128989477`: `Nördlicher Gefahrenbereich`, `military=range`.
- `bayern way/33647608`: `Flugplatz Ingolstadt-Manching`, oeffentlich als Flugplatzflaeche in OSM.

Bewusst behalten:

- Aktive Kasernen mit `old_name`, weil das nur fruehere Namen dokumentiert.
- `Theodor-Blank-Kaserne`, obwohl die Beschreibung auf den ehemaligen Flugplatz verweist; die aktuelle Flaeche ist als Kaserne getaggt.
- Ehemalige HAWK-Stellung in Schleswig-Holstein, weil der OSM-Hinweis eine weitere Nutzung als Uebungsplatz fuer Lufttransporte nennt.
- Weitere Sonderfaelle sind in `docs/military-special-cases.md` dokumentiert.

## Typisierung der groben Flaechen

Die exakte Grenzgeometrie wird nicht als entscheidend behandelt. Relevant ist die grobe genutzte Flaeche und der erkennbare Anlagentyp. Die Karte leitet den Subtyp jetzt auch aus oeffentlichen OSM-Hinweisen wie `name`, `description`, `designation`, `note` und `operator` ab, wenn kein aussagekraeftiges `military=*` vorhanden ist.

## Wikipedia-Standortabgleich

- Quelle: Wikipedia `Liste der Bundeswehrstandorte in Deutschland` und die verlinkten Bundeslandlisten.
- Filter: nur aktuelle Inlandsstandorte; Eintraege mit `weniger als 15` wurden ausgeschlossen.
- Ergebnis vor Ergaenzung: 295 Wikipedia-Standorte, davon 243 bereits durch lokale OSM-Militaerdaten abgedeckt und 52 fehlend.
- Ergaenzt wurden 52 grobe Punktstandorte in separaten `military_wikipedia_points.json`-Dateien je betroffenem Bundesland.
- Ergebnis nach Ergaenzung: 295 von 295 Wikipedia-Standorten abgedeckt.
- Details: `docs/wikipedia-bundeswehr-audit.md`, `docs/wikipedia-bundeswehr-abgleich.json`, `docs/wikipedia-bundeswehr-missing-added.json`.

Aktuelle Subtyp-Verteilung:

- Truppenuebungsplatz: 348
- Kaserne: 304
- Militaerische Flaeche: 165
- Bunker: 96
- Depot / Lager: 74
- Militaerflugplatz: 46
- Gefahrengebiet: 42
- Radar- / Funkanlage: 41
- Militaerische Dienststelle: 28
- Treibstofflager: 22
- Militaerstuetzpunkt: 21
- Hindernisparcours: 20
- Marinestuetzpunkt: 14
- Schiessplatz / Uebungsanlage: 11
- Radaranlage: 5
- Militaerische Forschungs- / Pruefstelle: 4
- Sperrgebiet: 2
- Krankenhaus: 2
- Einzelne Sondertypen: Kontrollpunkt, Schutzbau, Unterstuetzungseinrichtung, Raketenstellung, Militaergefaengnis, militaerische Wohnanlage.

## Unbenannte Eintraege

- Eintraege ohne eigenen Namen: 361.
- Davon ohne erkennbaren Subtyp nach der neuen Auswertung: 0.
- 112 unbenannte Eintraege konnten geometrisch einer benannten militaerischen Flaeche zugeordnet werden, z. B. Truppenuebungsplatz Senne, WTD 91, Fallschirmjaeger-Kaserne, Truppenuebungsplatz Oberlausitz, Truppenuebungsplatz Heuberg oder Standortuebungsplatz Ohrdruf.
- Weitere unbenannte Eintraege sind anhand ihrer Tags als Radar-/Funkanlage, Depot, Treibstofflager, Schiessanlage, Uebungsplatz, Bunker oder Gefahrengebiet erkennbar.
- Die vollstaendige Liste liegt in `docs/military-unknowns.json`; die Zusammenfassung liegt in `docs/military-unknowns.md`.

## Bereinigung nicht-militaerischer Objekte (Branch military-objets)

Auf dem Branch `military-objets` wurden 16 Objekte entfernt, deren Namen keine militaerische Nutzung der Bundeswehr erkennen lassen:

- `BW way/36988412`: Polizeipräsidium Einsatz Göppingen (amenity=police)
- `BW way/189735001`: Polizei (kein Bundeswehrbezug)
- `SH way/67743830`: Bundespolizeiabteilung Ratzeburg
- `NI way/141604918`: Bundespolizeiabteilung Duderstadt
- `NI way/557823662`: Übungsgelände Feuerwehr
- `HE way/37416512`: Bundespolizei
- `HE way/107702850`: Fahrtrainingszentrum der Polizei Hessen
- `BY way/30994371`: Bundespolizei
- `BY way/44134660`: Bundespolizeiabteilung Bayreuth
- `BY way/93902503`: Bundespolizeiaus- und fortbildungszentrum Oerlenbach
- `BY way/172407122`: Bundespolizeisportschule Bad Endorf
- `BY way/234046341`: Übungsgelände Bundespolizei
- `BY way/247003837`: Bundespolizei
- `BY way/438207570`: Trainingsgelände Zollhundeschule
- `NRW way/556446931`: Übungsplatz Feuerwehr
- `NRW way/1307751331`: Übungsgelände Landespolizei NRW

Gleichzeitig wurde der Pufferradius für alle 16 militaerischen Quellen in `data/sources.json` von 1000 m auf 0 m gesetzt (nur die eigentliche Anlagenfläche wird angezeigt, kein zusaetzlicher Risikopuffer).

Bewusst behalten: Alle Einrichtungen der Bundeswehr (inkl. Bundeswehr-Schulen, Bundeswehrkrankenhäuser, Bundeswehr-Sportanlagen), da diese genuine Bundeswehr-Liegenschaften sind.

## Bestaetigte Fehlstelle: Kaufbeuren

Die Bundeswehr-Standortkarte listet KAUFBEUREN (matchCount: 0). In den lokalen
OSM-Militaerdaten gibt es keinen Eintrag mit `military=*` oder `landuse=military`
innerhalb von 0,25 Grad um das Stadtzentrum (47,88°N / 10,62°E). Das
Logistikzentrum der Bundeswehr am ehemaligen Fliegerhorst Kaufbeuren (Kemptener Str.)
ist in OSM vermutlich nicht als militaerische Liegenschaft getaggt. Empfehlung:
Overpass-Abfrage fuer den Standort wiederholen oder manuellen Punkt-Eintrag ergaenzen.

## Noch offen

- Der konservative Standortkarten-Abgleich ergab 157 Orts-Treffer und 127 offene Prueforte. Die Bundeswehr-Standortkarte listet Orte, nicht immer einzelne Flaechen. Ein fehlender Ortsname ist daher nur ein Pruefhinweis, kein automatischer Karteneintrag.
- Fuer verbleibende `Militaerische Flaeche` ohne genaueren oeffentlichen Hinweis kann nur der grobe Nutzungsstatus aus OSM angegeben werden.
