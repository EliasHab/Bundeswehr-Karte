# Server starten – Anleitung

Die Karte lädt ihre Daten per `fetch()` aus den JSON-Dateien im Ordner `data/`.
Browser erlauben `fetch` aus Sicherheitsgründen **nicht** über das lokale Dateisystem
(`file://`). Die Seite muss daher immer über einen **HTTP-Server** geöffnet werden.

---

## Schnellstart

Im Projektordner (`RiskManager/`) einen der folgenden Befehle ausführen,
dann **http://localhost:8000** im Browser öffnen.

### Python (empfohlen – auf jedem System vorinstalliert)

```bash
python -m http.server 8000
```

> Python-Version prüfen: `python --version`  
> Falls `python` nicht gefunden wird: `python3 -m http.server 8000`

### Node.js – npx serve

```bash
npx serve -l 8000
```

> Erfordert Node.js. Einmalig heruntergeladen, kein globales Install nötig.

### Node.js – http-server (global installiert)

```bash
npm install -g http-server   # einmalig
http-server -p 8000
```

---

## Server stoppen

Im Terminal, in dem der Server läuft: **Strg + C**

---

## Port bereits belegt?

Fehlermeldung: `Address already in use` oder `Port 8000 is already in use`

**Option A – anderen Port wählen** (z. B. 8080):
```bash
python -m http.server 8080
```
Dann http://localhost:8080 öffnen.

**Option B – Prozess auf Port 8000 beenden:**

Windows (PowerShell):
```powershell
# PID herausfinden
Get-NetTCPConnection -LocalPort 8000 -State Listen | Select-Object OwningProcess
# Prozess beenden (PID ersetzen)
Stop-Process -Id <PID> -Force
```

Linux / macOS:
```bash
lsof -ti :8000 | xargs kill -9
```

---

## Via Claude Code (Claude AI)

Wenn die Seite über **Claude Code** (diese Entwicklungsumgebung) entwickelt wird,
verwaltet das Preview-Tool den Server automatisch über `.claude/launch.json`:

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "static",
      "runtimeExecutable": "python",
      "runtimeArgs": ["-m", "http.server", "8000"],
      "port": 8000
    }
  ]
}
```

Das Preview-Tool startet und stoppt den Server selbstständig. Keinen manuellen
Server parallel starten – sonst Konflikt auf Port 8000.

---

## Häufige Fehler

| Fehlerbild | Ursache | Lösung |
|---|---|---|
| Karte lädt, aber **keine Daten / rote Fehlermeldung** | `file://` statt `http://` | Seite über Server öffnen (s. o.) |
| **„Failed to fetch"** in der Browser-Konsole | Kein Server aktiv | Server starten |
| **Leere Karte, keine Objekte** | Datei fehlt oder `sources.json` falsch | Pfad in `data/sources.json` prüfen |
| **„Address already in use"** | Port belegt | Anderen Port oder Prozess beenden (s. o.) |
| **Seite nicht erreichbar** | Falscher Port im Browser | Port im Browser-URL prüfen |

---

## Verifikation nach dem Start

Nach dem Öffnen von http://localhost:8000 erscheint zuerst die **Startseite**
(`index.html`). Über „Karte öffnen" gelangt man zur Kartenanwendung
(`karte.html`, direkt unter http://localhost:8000/karte.html erreichbar).

Auf der Kartenseite sollte Folgendes zu sehen sein:

- [ ] Rote Kopfleiste mit „Risiko-Karte Deutschland"
- [ ] OpenStreetMap-Kacheln laden
- [ ] Rote/orange Heatmap über Deutschland sichtbar (Zoom 6)
- [ ] Legende unten rechts zeigt „… Objekt(e) geladen"
- [ ] Browser-Konsole (F12) zeigt **keine** Fehler

Beim Hineinzoomen (Zoom ≥ 10) erscheinen die einzelnen Gefahrenzonen (1-km-Puffer)
und Anlagenkonturen.
