# Feature-Ideen & Roadmap

Ideensammlung zur Weiterentwicklung der Risiko-Karte – mit dem Ziel, ein
**verkaufsfähiges Ergebnis (PDF-Bericht)** zu erzeugen. Sortiert nach Aufwand.
Bitte vor der Umsetzung `AGENTS.md` beachten (kein Build-Schritt, nur öffentliche
Daten, OSM-Attribution erhalten).

---

## Bereits umgesetzt
- **PDF-/Bericht-Export** (`js/export.js`): Button „PDF-Bericht" erzeugt über den
  Druckdialog ein A4-quer-PDF mit Kopfzeile (Titel, Datum, Auswahl,
  Objektzahlen je Typ) und Fußzeile (Haftungshinweis + OSM-Quelle).
- **Außenlandeplätze** werden als Trainings-/Übungsplätze klassifiziert.
- Überarbeitete, modernere Oberfläche (Design-Tokens in `css/styles.css`).
- **Standort-Suche**: Adresse/Ort suchen, Karte springt zum Treffer und startet
  die Umkreis-Auswertung.
- **„In meiner Nähe"-Analyse**: Standort per Suche, Browser-Standort oder
  Kartenklick setzen; Ergebnisliste zeigt Anlagen im Umkreis mit Entfernung
  und Richtung.
- **Mehrere Karten-Hintergründe**: Standard, Satellit und Gelände per
  Layer-Switcher.

---

## Schnell umsetzbar (kleiner Aufwand)

## Mittlerer Aufwand – steigert den Verkaufswert

7. **Mehrseitiger PDF-Report mit jsPDF + Tabellen** statt reinem Druck:
   Deckblatt, Übersichtskarte, Tabelle aller Objekte (Name, Typ, Bundesland,
   Koordinaten, Gefahrenradius), Quellenverzeichnis. → echtes „Produkt".
8. **CSV-/Excel-Export** der gefilterten Objektliste (B2B-Kunden lieben Rohdaten).
9. **Distanz-/Umkreis-Werkzeug**: Kreis mit einstellbarem Radius zeichnen →
   automatische Auswertung „X Anlagen, davon Y Kasernen, Z Übungsplätze".
10. **Schweregrad/Priorisierung pro Anlage** (z. B. Flugplatz > Kaserne > Depot)
    mit Gewichtung in Heatmap und PDF-Zusammenfassung.
11. **Wasserzeichen/Branding im PDF** (Logo, Lizenz-/Bezugskennung) – schützt das
    verkaufte Dokument und ermöglicht Wiedererkennung.
12. **Bundesland-Schnellauswahl**: Dropdown „Bayern, Hessen …" zoomt + filtert.

## Größerer Aufwand – Produkt-/Geschäftsmodell

13. **Lizenz-/Bezahlschranke**: kostenlose Übersicht, Detailansicht & PDF-Export
    nur nach Freischaltung (z. B. Lizenzschlüssel, später Zahlungsanbieter).
14. **Server-seitige PDF-Erzeugung** (z. B. via Headless-Browser) für gleichbleibende,
    hochwertige Reports unabhängig vom Browser des Kunden.
15. **Datenaktualität & Versionsstand**: „Stand: <Datum>" pro Datenquelle,
    automatischer Overpass-Abgleich. Verkaufsargument: Aktualität.
16. **Weitere Zielkategorien** (kritische Infrastruktur ist im Datenmodell schon
    vorgesehen): Kraftwerke, Umspannwerke, Häfen, Bahnknoten, Rüstungsindustrie.
    Mehr Inhalt = höherer Preis.
17. **Mehrsprachigkeit** (DE/EN) für internationale Käufer.

---

## Rechtliche Hinweise (vor dem Verkauf klären!)
- **OSM-Lizenz (ODbL)**: Attribution ist Pflicht und muss im PDF/der UI bleiben.
  Bei Weiterverkauf abgeleiteter Daten ggf. Share-Alike-Pflichten prüfen.
- **Wikipedia-Inhalte**: Lizenz (CC BY-SA) beim Übernehmen beachten.
- **Haftungsausschluss**: „Kein Anspruch auf Vollständigkeit" im Dokument behalten;
  ausschließlich öffentliche, nicht-operative Informationen.
