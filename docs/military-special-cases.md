# Pruefliste: Alt- und Sonderfaelle

Stand: 2026-05-31

Diese Datei dokumentiert Eintraege, bei denen oeffentliche OSM-Tags auf fruehere
Namen, ehemalige Teilnutzungen oder unklare Restnutzung hinweisen.

## Bewertung

- Reine `old_name`-Tags wurden nicht entfernt. Sie belegen in OSM normalerweise
  eine Umbenennung, nicht das Ende der aktuellen Nutzung.
- Aktuelle Anlagen mit Hinweis auf eine fruehere Teilnutzung wurden behalten,
  wenn ein aktueller Name oder ein aktueller Nutzungshinweis vorhanden ist.
- Eindeutig ehemalige oder rein historische Objekte wurden aus den Daten entfernt
  und sind im Auditbericht dokumentiert.

## Weiterhin enthaltene Sonderfaelle

- `bayern way/24327040`: namenlose militaerische Flaeche mit Hinweis auf
  Blindgaenger und `Militaerischer Sicherheitsbereich`; Hinweis sagt zugleich,
  dass das Gebiet nicht mehr abgesperrt ist. Bewertung: unklare Restnutzung,
  vorerst behalten, weil `landuse=military` und Gefahrenhinweis weiterhin
  oeffentlich getaggt sind.
- `brandenburg way/161306011`: namenlose Flaeche mit `old_name=Pistolenschiessstand`.
  Bewertung: moeglicherweise alte Schiessanlage, aber kein eindeutiger
  Aufgabe-/Ruinen-Tag; vorerst behalten.
- `hessen way/28859943`: namenlose Flaeche mit `note=soll an die Stadt abgegeben
  werden`. Bewertung: Absicht/Plan, kein Nachweis der tatsaechlichen Abgabe;
  vorerst behalten.
- `bayern way/438207570`: `Trainingsgelaende Zollhundeschule`, `alt_name=Ehemalige
  Muna Neuendettelsau`. Bewertung: aktuelle Nutzung ist nicht als Bundeswehr
  benannt; fuer eine reine Bundeswehr-Karte waere dieser Eintrag ein
  Ausschlusskandidat. Fuer die vorhandene OSM-Kategorie `landuse=military` bleibt
  er vorerst enthalten.
- `schleswig-holstein way/111828498`: ehemalige HAWK-Stellung, laut OSM weiter als
  Uebungsplatz fuer Lufttransporte genutzt. Bewertung: behalten.
- `niedersachsen way/31744867`: Aussenlandeplatz des Internationalen
  Hubschrauberausbildungszentrums Bueckeburg; der OSM-Hinweis nennt eine fruehere
  Raketenstation, die aktuelle Bezeichnung und `operator=bundeswehr` sprechen aber
  fuer eine aktuelle Nutzung als Aussenlandeplatz. Bewertung: behalten.
- `sachsen way/81977999`: `General-Olbricht-Kaserne`; die Notiz nennt eine
  ehemalige Kavallerie-Kaserne, die aktuelle OSM-Bezeichnung und die enthaltenen
  Dienststellen weisen aber auf einen aktiven Standort. Bewertung: behalten.

## Ergebnis der aktuellen Suche

- `military=abandoned`: keine Treffer in den lokalen `military.json`-Dateien.
- Doppelte OSM-IDs: keine Treffer.
- Eindeutig ehemalige/resthistorische Flaechen wurden entfernt.
- Die verbleibenden Sonderfaelle sind nicht stark genug belegt, um sie ohne
  weitere Quelle automatisch zu loeschen.
