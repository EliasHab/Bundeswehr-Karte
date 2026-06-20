# Abgleich: Wikipedia-Bundeswehrstandorte

Stand: 2026-05-31

Quelle: `https://de.wikipedia.org/wiki/Liste_der_Bundeswehrstandorte_in_Deutschland`
und die dort verlinkten Bundeslandlisten.

## Filter

- Ausgewertet wurden nur aktuelle Inlandsstandorte aus den Bundeslandlisten.
- Eintraege mit dem Hinweis `weniger als 15` wurden ausgeschlossen.
- Hamburg wurde als ein Standort aus den aktuellen Liegenschaften zusammengefasst.
- Ehemalige Liegenschaften und auskommentierte Altstandorte wurden nicht uebernommen.

## Ergebnis

- Wikipedia-Standorte nach Filter: 295.
- Bereits durch lokale OSM-Militaerdaten abgedeckt: 243.
- Fehlende grobe Standorte: 52.
- Nach Ergaenzung der Wikipedia-Punktquellen offen: 0.

## Ergaenzte Daten

Die 52 fehlenden Standorte wurden als grobe Punktquellen ergaenzt. Die Punkte
stammen aus den Wikipedia-Positionskarten; wo dort keine Koordinate vorhanden war,
wurde eine grobe oeffentliche OSM/Nominatim-Position verwendet.

Neue Quelldateien:

- `data/baden-wuerttemberg/military_wikipedia_points.json`
- `data/bayern/military_wikipedia_points.json`
- `data/brandenburg/military_wikipedia_points.json`
- `data/hessen/military_wikipedia_points.json`
- `data/mecklenburg-vorpommern/military_wikipedia_points.json`
- `data/niedersachsen/military_wikipedia_points.json`
- `data/nordrhein-westfalen/military_wikipedia_points.json`
- `data/rheinland-pfalz/military_wikipedia_points.json`
- `data/sachsen/military_wikipedia_points.json`
- `data/sachsen-anhalt/military_wikipedia_points.json`
- `data/schleswig-holstein/military_wikipedia_points.json`

Maschinenlesbare Pruefdateien:

- `docs/wikipedia-bundeswehr-standorte.json`
- `docs/wikipedia-bundeswehr-abgleich.json`
- `docs/wikipedia-bundeswehr-missing-added.json`

## Grenze

Die Wikipedia-Punkte sind bewusst keine Anlagenkonturen. Sie markieren nur grob
den oeffentlich genannten Standort, weil die exakte Flaeche fuer diesen Abgleich
nicht entscheidend ist.
