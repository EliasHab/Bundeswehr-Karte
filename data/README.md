# data/ – Datenablage

- Ein Ordner **pro Bundesland** (Slug ohne Umlaute), z. B. `bayern/`, `nordrhein-westfalen/`.
- Dateien **je Kategorie** benennen: `military.json`, `infrastructure.json`, …
- Jede Datei muss in [`sources.json`](sources.json) registriert werden (Array `sources`).
  Vorlagen stehen dort im Feld `_examples`.

Beispiel:
```
data/bayern/military.json        -> Eintrag mit category "military"
data/bayern/infrastructure.json  -> Eintrag mit category "infrastructure"
```

Formate und Overpass-Abfragen: siehe [`../AGENTS.md`](../AGENTS.md) und [`../README.md`](../README.md).
