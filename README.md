# Bikeparks Schweiz

Karte der Schweizer Bikeparks mit den aktuell geltenden Öffnungszeiten.

| Farbe | Bedeutung |
| --- | --- |
| Grün | jetzt offen |
| Orange | heute offen, aber gerade ausserhalb der Betriebszeit |
| Rot | heute zu oder Saisonpause |
| Grau | keine verlässlichen Angaben |

## So funktioniert es

- Die Seite ist statisch: `index.html`, `style.css`, `app.js` und `status.js`.
- `.github/workflows/update.yml` liest täglich die Quellseiten, speichert die Zeiten in `data/parks.json` und veröffentlicht die Seite auf GitHub Pages.
- Kann ein Park nicht gelesen werden, bleibt sein letzter Stand mit Datum sichtbar. Der Lauf zeigt dann eine Warnung.

## Lokal ausprobieren

```
npm test          # Tests
npm run update    # Zeiten neu holen (braucht pdftotext)
npm start         # Seite lokal öffnen
```

Mit `?zeit=2027-07-10T10:00` in der Adresse zeigt die Karte einen anderen Zeitpunkt.

## Park hinzufügen

Einen Eintrag in `scripts/parks.mjs` ergänzen: Name, Ort, Koordinaten, Quelle und eine Funktion `lesen`, die daraus Zeiträume macht. Lässt eine Webseite keine automatischen Abrufe zu, stehen die Angaben unter `fest` mit dem Datum der Erfassung (`stand`) und müssen von Hand gepflegt werden.
