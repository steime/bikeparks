// Berechnet aus den gespeicherten Betriebszeiten, was gerade gilt.
// Zeiten sind immer Schweizer Ortszeit, egal wo der Besucher ist.
const TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function schweizerZeit(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(x => [x.type, x.value]));
  return { datum: `${p.year}-${p.month}-${p.day}`, zeit: `${p.hour}:${p.minute}` };
}

const wochentag = d => new Date(d + 'T12:00:00Z').getUTCDay();
const plusTage = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const datumText = d => `${+d.slice(8)}.${+d.slice(5, 7)}.${d.slice(0, 4)}`;

const imZeitraum = (p, d) => (!p.von || p.von <= d) && (!p.bis || d <= p.bis);
const amTag = (p, d) => imZeitraum(p, d)
  && (!p.tage || p.tage.includes(wochentag(d)))
  && (!p.daten || p.daten.includes(d));

function zusammenfassen(zeiten) {
  const s = zeiten.map(z => [...z]).sort((a, b) => a[0].localeCompare(b[0]));
  const out = [];
  for (const z of s) {
    const l = out.at(-1);
    if (l && z[0] <= l[1]) { if (z[1] > l[1]) l[1] = z[1]; } else out.push(z);
  }
  return out;
}

// Sonnenauf- und -untergang in Schweizer Zeit, auf wenige Minuten genau.
export function tageslicht(d, lat, lon) {
  const rad = Math.PI / 180, mittag = Date.parse(d + 'T12:00:00Z');
  const n = mittag / 864e5 - 10957.5 - lon / 360; // Tage seit 1.1.2000, 12 Uhr
  const g = (357.5291 + .98560028 * n) * rad;
  const l = (280.4665 + .98564736 * n + 1.9148 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad;
  const dekl = Math.asin(Math.sin(l) * Math.sin(23.44 * rad));
  const gleichung = .0053 * Math.sin(g) - .0069 * Math.sin(2 * l);
  const bogen = Math.acos((Math.sin(-.833 * rad) - Math.sin(lat * rad) * Math.sin(dekl)) / (Math.cos(lat * rad) * Math.cos(dekl))) / rad / 360;
  const hoch = mittag + (gleichung - lon / 360) * 864e5;
  return [hoch - bogen * 864e5, hoch + bogen * 864e5].map(t => schweizerZeit(new Date(t)).zeit);
}

// null = zu, [] = offen aber Zeiten unbekannt
export function zeitenAm(park, d) {
  if ((park.geschlossen || []).some(g => g.von <= d && d <= g.bis)) return null;
  const p = (park.perioden || []).filter(x => amTag(x, d));
  if (!p.length) return null;
  return zusammenfassen(p.flatMap(x => (x.tageslicht ? [tageslicht(d, park.lat, park.lon)] : x.zeiten || [])));
}

export const istUngefaehr = (park, d) => (park.perioden || []).some(p => p.ungefaehr && amTag(p, d));

export function naechsterTag(park, ab) {
  for (let i = 1; i <= 400; i++) {
    const d = plusTage(ab, i);
    if (zeitenAm(park, d)) return d;
  }
  return null;
}

const zeitText = z => z.map(([a, b]) => `${a}–${b}`).join(' und ');

export function status(park, now = new Date()) {
  const { datum, zeit } = schweizerZeit(now);
  const perioden = park.perioden || [];
  const zu = (park.geschlossen || []).some(g => g.von <= datum && datum <= g.bis);
  if (!perioden.length) {
    return zu ? { farbe: 'rot', titel: 'Saisonpause', heute: null, next: null }
      : { farbe: 'grau', titel: 'Keine verlässlichen Angaben', heute: null };
  }

  // Der Betreiber meldet den Trail als geschlossen, das geht dem Fahrplan vor.
  if (park.gesperrt) return { farbe: 'rot', titel: 'Trail geschlossen', heute: null, next: null };

  const heute = zeitenAm(park, datum);
  if (heute && !heute.length) return { farbe: 'grau', titel: perioden.some(p => p.ungefaehr) ? 'Saison läuft, Zeiten unbekannt' : 'Heute offen, Uhrzeiten unbekannt', heute };
  if (heute) {
    const jetzt = heute.find(([a, b]) => a <= zeit && zeit < b);
    if (jetzt) return { farbe: 'gruen', titel: `Jetzt offen, bis ${jetzt[1]} Uhr`, heute };
    const spaeter = heute.find(([a]) => a > zeit);
    return { farbe: 'orange', titel: spaeter ? `Öffnet heute um ${spaeter[0]} Uhr` : 'Für heute geschlossen', heute };
  }

  const next = naechsterTag(park, datum);
  // Kurze Lücken zwischen zwei Betriebstagen sind keine Saisonpause.
  const saisonLaeuft = perioden.some(p => imZeitraum(p, datum)) || (next && next <= plusTage(datum, 14));
  if (saisonLaeuft) return { farbe: 'rot', titel: 'Heute geschlossen', heute, next };
  // Nur alte Daten und die neue Saison könnte schon laufen: lieber grau als falsch rot.
  const letzte = perioden.map(p => p.bis || '9999').sort().at(-1);
  const monat = +datum.slice(5, 7);
  if (!next && letzte.slice(0, 4) < datum.slice(0, 4) && monat >= 4 && monat <= 11) {
    return { farbe: 'grau', titel: 'Neue Saisondaten fehlen noch', heute };
  }
  return { farbe: 'rot', titel: 'Saisonpause', heute, next };
}

// Nur die aktuell geltenden Zeiten: die laufende Woche.
export function woche(park, now = new Date()) {
  const { datum } = schweizerZeit(now);
  return Array.from({ length: 7 }, (_, i) => {
    const d = plusTage(datum, i);
    const z = zeitenAm(park, d);
    return {
      tag: i === 0 ? 'Heute' : TAGE[wochentag(d)], datum: d,
      text: z === null ? 'geschlossen' : z.length ? zeitText(z) : 'Zeiten unbekannt',
    };
  });
}
