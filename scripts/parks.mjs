// Ein Eintrag pro Bikepark. `lesen` macht aus der Quellseite Betriebszeiten.
// Neuen Park hinzufügen: Eintrag ergänzen, dann `npm run update`.
import { text, xmlFeld, datum, spanne, uhr, zeiten, MONAT, jahrPassend, jeder, zwischen, muss, SA_SO, MO_FR } from './lesen.mjs';

export const PARKS = [
  {
    id: 'lenzerheide', name: 'Bike Kingdom Park', ort: 'Lenzerheide', kanton: 'Graubünden', lat: 46.7455, lon: 9.5565,
    url: 'https://www.bikekingdom.ch/de/Bikeparks/Bike-Kingdom-Park',
    quelle: 'https://www.bikekingdom.ch/de/Bergbahnen/Betriebszeiten',
    abruf: 'https://www.bikekingdom.ch/export/infosnow-report-summer.xml',
    lesen(xml) {
      const lift = muss(jeder(xml, /<Element>[\s\S]*?<\/Element>/g).map(m => m[0]).find(e => xmlFeld(e, 'Name') === 'Rothorn 1. Sektion'), 'Rothorn 1. Sektion');
      const perioden = jeder(lift, /<zeitraum von="([\d-]+)" bis="([\d-]+)">([\s\S]*?)<\/zeitraum>/g)
        // Im Winter fährt die Bahn für Skifahrer: nur Sommerperioden zählen.
        .filter(([, von, bis, rest]) => !/winter|light ride/i.test(xmlFeld(rest, 'bezeichnung')) && +von.slice(5, 7) >= 4 && +bis.slice(5, 7) <= 11)
        .map(([, von, bis, rest]) => ({
          von, bis,
          tage: xmlFeld(rest, 'tage').split(',').map(t => +t % 7),
          zeiten: zeiten(xmlFeld(rest, 'zeiten')),
        }));
      return { perioden };
    },
  },
  {
    id: 'chur', name: 'Alpenbikepark Chur', ort: 'Chur', kanton: 'Graubünden', lat: 46.8465, lon: 9.5265,
    url: 'https://www.alpenbikepark.ch/',
    quelle: 'https://www.churbergbahnen.ch/de/Bergbahnen/Betriebszeiten-Tarife',
    lesen(html) {
      const t = zwischen(text(html), /Sommersaison (20\d\d)/, /Tarife Sommer/);
      const jahr = +t.match(/20\d\d/)[0];
      const moFr = zeiten(muss(t.match(/Montag – Freitag(.*)/), 'Mo-Fr')[1]);
      const saSo = zeiten(muss(t.match(/Samstag – Sonntag(.*)/), 'Sa-So')[1]);
      const perioden = [];
      const plus = (von, bis) => perioden.push({ von, bis, tage: MO_FR, zeiten: moFr }, { von, bis, tage: SA_SO, zeiten: saSo });
      for (const [, art, rest] of jeder(t, /^(Wochenendbetrieb|Täglicher Betrieb|Feiertagsbetrieb|Feiertage[^:]*): (.*)$/gm)) {
        if (/^Feiertag/.test(art)) {
          for (const d of feiertage(rest, jahr)) perioden.push({ daten: [d], von: d, bis: d, tage: MO_FR, zeiten: moFr }, { daten: [d], von: d, bis: d, tage: SA_SO, zeiten: saSo });
          continue;
        }
        const s = /\//.test(rest)
          ? (([a, b]) => ({ von: datum(a, jahr), bis: datum(b, jahr) }))(rest.split('/'))
          : spanne(rest, jahr);
        if (art === 'Täglicher Betrieb') plus(s.von, s.bis);
        else perioden.push({ ...s, tage: SA_SO, zeiten: saSo });
      }
      const abend = t.match(/Samstag Abendbetrieb: (.*?),.*bis (\d+[.:]\d\d) Uhr/);
      if (abend) perioden.push({ ...spanne(abend[1], jahr), tage: [6], zeiten: [[saSo[0][0], uhr(abend[2])]] });
      return { perioden, hinweis: 'Je nach Schnee und Wetter öffnen die Trails später als die Bahn.' };
    },
  },
  {
    id: 'laax', name: 'Biketrails Flims Laax', ort: 'Laax', kanton: 'Graubünden', lat: 46.8180, lon: 9.2640,
    url: 'https://www.laax.com/biken',
    quelle: 'https://www.laax.com/en/opening-hours',
    lesen(html) {
      const t = text(html);
      const kopf = muss(t.match(/Season times (Winter|Summer) (20\d\d)(?:\/\d\d)?/), 'Season times');
      const block = t.slice(kopf.index + kopf[0].length).split('\n').slice(0, 6);
      const spannen = block.filter(z => /season:/i.test(z)).map(z => spanne(z.split(':')[1].replace(/\(.*?\)/g, ''), +kopf[2])).filter(Boolean);
      muss(spannen.length, 'Saisondaten');
      return kopf[1] === 'Winter'
        ? { perioden: [], geschlossen: spannen }
        : { perioden: spannen, hinweis: 'Die Bahnen haben unterschiedliche Betriebszeiten. Schau sie bitte auf der Webseite nach.' };
    },
  },
  {
    id: 'klosters', name: 'Gotschna Freeride', ort: 'Klosters', kanton: 'Graubünden', lat: 46.8690, lon: 9.8805,
    url: 'https://www.davosklostersmountains.ch/en/mountains/summer/summer-activities/biking',
    quelle: 'https://www.davosklostersmountains.ch/en/mountains/summer/live-info/current-operating-information?active=operationTimes',
    lesen(html) {
      const t = text(html);
      const z = zeiten(muss(t.match(/Klosters to Gotschnaboden\s*(.*)/), 'Zeiten Gotschna')[1]);
      const zeilen = zwischen(t, /PARSENN KLOSTERS/, /JAKOBSHORN/).split('\n');
      const perioden = [];
      zeilen.forEach((zeile, i) => {
        const jahr = +zeile.match(/, (20\d\d)$/)?.[1];
        if (!jahr) return;
        const wochenende = /weekend/i.test(zeilen[i + 1] || '');
        let monat = '';
        for (let teil of zeile.replace(/, 20\d\d$/, '').split(/,|&|\band\b/).map(s => s.trim()).filter(Boolean)) {
          if (/^[A-Z]/.test(teil)) monat = teil.split(' ')[0]; else teil = `${monat} ${teil}`;
          perioden.push({ ...spanne(teil, jahr), ...(wochenende && { tage: SA_SO }), zeiten: z });
        }
      });
      return { perioden, hinweis: 'Zeiten der Bergfahrt ab Klosters.' };
    },
  },
  {
    id: 'verbier', name: 'Verbier Bikepark', ort: 'Verbier', kanton: 'Wallis', lat: 46.0945, lon: 7.2345,
    url: 'https://verbierbikepark.ch/',
    quelle: 'https://verbierbikepark.ch/horaires_fr.php',
    lesen(html) {
      const t = text(html).replace(/\*/g, '');
      const jahr = +muss(t.match(/Horaires (20\d\d)/), 'Jahr')[1];
      const perioden = [];
      let tage = null;
      for (const zeile of t.split('\n')) {
        if (/DH 01/.test(zeile) && /\d/.test(zeile[0])) tage = zeile.split('(')[0].trim();
        const m = zeile.match(/Verbier - Ruinettes : (.*)/);
        if (!m || !tage) continue;
        const z = zeiten(m[1]);
        const monat = tage.split(' ').at(-1);
        for (let teil of tage.split('/').map(s => s.trim())) {
          if (!/[a-zéû]{3}/i.test(teil)) { const n = teil.split('-'); teil = `${n[0]} - ${n.at(-1)} ${monat}`; }
          perioden.push({ ...spanne(teil, jahr), zeiten: z });
        }
        tage = null;
      }
      return { perioden, hinweis: 'Zeiten der Bahn Verbier–Ruinettes. Andere Sektoren sind kürzer offen.' };
    },
  },
  {
    id: 'crans-montana', name: 'Crans-Montana Bikepark', ort: 'Crans-Montana', kanton: 'Wallis', lat: 46.3135, lon: 7.4660,
    url: 'https://www.mycma.ch/en-US/bikepark/',
    quelle: 'https://www.mycma.ch/en-US/bikepark/',
    lesen(html) {
      const m = muss(text(html).match(/Bikepark will be open from (.*?), (20\d\d)/i), 'Saisondaten');
      return { perioden: [spanne(m[1], +m[2])], hinweis: 'Der Park veröffentlicht die Saison, aber keine Uhrzeiten zum Auslesen.' };
    },
  },
  {
    id: 'bellwald', name: 'Bikepark Bellwald', ort: 'Bellwald', kanton: 'Wallis', lat: 46.4270, lon: 8.1610,
    url: 'https://www.bikeparkbellwald.com/',
    quelle: 'https://www.bellwald.ch/en/destination/service-providers-businesses/mountain-lifts',
    lesen(html) {
      const t = zwischen(text(html), /Summer Season 20\d\d/, /iXS|Visit Online Shop/);
      const jahr = +t.match(/20\d\d/)[0];
      const perioden = [];
      const teile = t.split(/^(?=(?:Spring|Summer|Autumn|Autumn Holidays) \| )/m).slice(1);
      for (const teil of teile) {
        const s = spanne(teil.split('\n')[0].split('|')[1], jahr);
        const erste = zwischen(teil, /1st Section:/, /2nd Section:/);
        if (/only on the following dates/i.test(erste)) {
          const z = zeiten(erste.split('\n')[0]);
          for (const [, monat, liste] of jeder(erste, /^([A-Z][a-z]+): ([\d–| -]+)$/gm))
            for (const r of liste.split('|')) perioden.push({ ...spanne(`${monat} ${r.trim()}`, jahr), zeiten: z });
        } else if (/Monday to Friday/.test(erste)) {
          perioden.push({ ...s, tage: MO_FR, zeiten: zeiten(zwischen(erste, /Monday to Friday:/, /Saturday/)) });
          perioden.push({ ...s, tage: SA_SO, zeiten: zeiten(erste.split(/Sunday:/)[1]) });
        } else {
          const z = zeiten(muss(erste.match(/Daily(.*)/), 'Daily')[1]);
          perioden.push({ ...s, zeiten: z });
          const spaet = erste.match(/Every Friday until (\d\d:\d\d)/);
          if (spaet) perioden.push({ ...s, tage: [5], zeiten: [[z[0][0], spaet[1]]] });
        }
      }
      const zu = t.match(/Bike Park will be closed from (.*?) due/);
      return { perioden, geschlossen: zu ? [spanne(zu[1], jahr)] : [] };
    },
  },
  {
    id: 'st-luc', name: 'Bikepark St-Luc', ort: 'St-Luc', kanton: 'Wallis', lat: 46.2224, lon: 7.5942,
    url: 'https://www.valdanniviers.ch/en/G4527/bike-park-st-luc',
    quelle: 'https://www.valais.ch/en/explore/activities/mountain-bike/bikeparks/bikepark-st-luc',
    lesen(html, heute) {
      const m = muss(text(html).match(/Opening period\s*from (\w+) to (?:end of )?(\w+)/i), 'Opening period');
      const [a, b] = [MONAT(m[1]), MONAT(m[2])];
      const j = +heute.slice(0, 4);
      const p = n => String(n).padStart(2, '0');
      return {
        perioden: [j, j + 1].map(y => ({ von: `${y}-${p(a)}-01`, bis: `${y}-${p(b)}-${new Date(Date.UTC(y, b, 0)).getUTCDate()}`, ungefaehr: true })),
        hinweis: 'Bekannt sind nur die Monate der Saison, nicht die genauen Tage und Uhrzeiten.',
      };
    },
  },
  {
    id: 'dents-du-midi', name: 'Bikepark Champéry – Les Crosets – Morgins', ort: 'Champéry', kanton: 'Wallis', lat: 46.1790, lon: 6.8730,
    url: 'https://www.regiondentsdumidi.ch/en/recreation/bike/bikepark',
    quelle: 'https://en.portesdusoleil.com/in-summer/our-5-bikeparks/bikepark-champery-les-crosets-morgins/',
    lesen(html, heute) {
      const t = zwischen(text(html), /PRE-OPENINGS/, /Please note/).replace(/(\d)(st|nd|rd|th)\b/g, '$1');
      // Die Seite nennt kein Jahr. Es ergibt sich daraus, dass Wochenenden an einem Samstag beginnen.
      const wochenenden = jeder(t, /weekends from (\w+ \d+)|^(\w+\.? \d+) – .*: weekends/gm).map(m => m[1] || m[2]);
      const jahr = jahrPassend(wochenenden, +heute.slice(0, 4));
      const perioden = [];
      const vor = t.split('\n').find(z => / – /.test(z) && /–\d+–|\d–\d/.test(z) && !/:/.test(z));
      if (vor) for (const g of vor.split(' – ')) {
        const [, monat, a, b] = g.match(/^(\w+) (\d+)(?:.*?(\d+))?$/);
        perioden.push(spanne(`${monat} ${a} - ${b || a}`, jahr));
      }
      for (const zeile of t.split('\n')) {
        let m;
        if ((m = zeile.match(/^On weekends from (.*)/))) perioden.push({ ...spanne(m[1], jahr), tage: SA_SO });
        else if ((m = zeile.match(/^Daily from (.*)/))) perioden.push(spanne(m[1], jahr));
        else if ((m = zeile.match(/^(.*?): (daily|weekends)(?: \+ (.*))?/))) {
          perioden.push({ ...spanne(m[1], jahr), ...(m[2] === 'weekends' && { tage: SA_SO }) });
          if (m[3]) { const d = datum(m[3], jahr); perioden.push({ von: d, bis: d }); }
        }
      }
      return { perioden, hinweis: 'Nicht alle Sektoren sind an jedem Tag offen. Uhrzeiten nennt die Seite nicht.' };
    },
  },
  {
    id: 'wiriehorn', name: 'Bikepark Wiriehorn', ort: 'Diemtigtal', kanton: 'Bern', lat: 46.6121, lon: 7.5319,
    url: 'https://www.wiriehorn.ch/bikepark',
    quelle: 'https://www.interlaken.swiss/erlebnisse/poi/bikepark-wiriehorn',
    lesen(html) {
      const perioden = jeder(text(html), /^\S.*?(\d\d\.\d\d\.) ?[-–] ?(\d\d\.\d\d\.)(20\d\d) *\n(.*Uhr)/gm).map(([, a, b, jahr, rest]) => {
        const iso = s => `${jahr}-${s.slice(3, 5)}-${s.slice(0, 2)}`;
        const tage = /Donnerstag bis Sonntag/.test(rest) ? [4, 5, 6, 0] : /Samstag & Sonntag/.test(rest) ? SA_SO : /Täglich/.test(rest) ? null : muss(null, `Wochentage in "${rest}"`);
        return { von: iso(a), bis: iso(b), ...(tage && { tage }), zeiten: zeiten(rest) };
      });
      return { perioden };
    },
  },
  {
    id: 'oberried', name: 'Swiss Bike Park', ort: 'Oberried bei Köniz', kanton: 'Bern', lat: 46.8800, lon: 7.4140,
    url: 'https://www.swissbikepark.ch/',
    quelle: 'https://www.swissbikepark.ch/',
    lesen(html) {
      const m = muss(text(html).match(/Montag bis Samstag (.*Uhr)/), 'Öffnungszeiten');
      return {
        perioden: [{ tage: [1, 2, 3, 4, 5, 6], zeiten: zeiten(m[1]) }],
        hinweis: 'Zusätzlich an zwei Sonn- oder Feiertagen pro Monat offen. An Feiertagen und bei Schnee bitte auf der Webseite prüfen.',
      };
    },
  },
  {
    id: 'flumserberg', name: 'BikerBerg Flumserberg', ort: 'Flumserberg', kanton: 'St. Gallen', lat: 47.0905, lon: 9.2830,
    url: 'https://www.flumserberg.ch/bikerberg',
    quelle: 'https://www.flumserberg.ch/en/information/Operating-hours',
    folge: html => 'https://www.flumserberg.ch' + muss(html.match(/href="(\/PDFs\/[^"]*Fahrplanperiode[^"]*\.pdf)"/), 'Fahrplan-PDF')[1],
    pdf: true,
    lesen(t) {
      const m = muss(t.match(/^ *(\d+\. \S+ – \d+\. \S+) (20\d\d) +(\S+ – \S+) Uhr +12er-Gondelbahn Prodalp-Express/m), 'Prodalp-Express');
      return { perioden: [{ ...spanne(m[1], +m[2]), zeiten: zeiten(m[3]) }], hinweis: 'Zeiten der Bahn Prodalp-Express. Einzelne Bahnen machen unter der Woche Mittagspause.' };
    },
  },
  {
    id: 'leysin', name: 'Leysin Bikepark', ort: 'Leysin', kanton: 'Waadt', lat: 46.3455, lon: 7.0190,
    url: 'https://www.leysinpark.ch/',
    quelle: 'https://www.leysinpark.ch/',
    // Kalender zeigt je einen Monat: diesen und den nächsten holen.
    abrufe: heute => [0, 1].map(n => {
      const d = new Date(Date.UTC(+heute.slice(0, 4), +heute.slice(5, 7) - 1 + n, 1));
      return `https://www.leysinpark.ch/?mo=${d.getUTCMonth() + 1}&yr=${d.getUTCFullYear()}`;
    }),
    lesen(seiten) {
      const offen = new Map(), zu = new Set();
      for (const html of seiten)
        for (const [, d, m, j, h1, m1, h2, m2, titel] of jeder(text(html), /(\d\d)\/(\d\d)\/(20\d\d)\s+(\d+) h (\d+) min(?: - (\d+) h (\d+) min)?\s+(.*)/g)) {
          const tag = `${j}-${m}-${d}`;
          if (/ferm/i.test(titel)) zu.add(tag);
          else if (/ouvert/i.test(titel) && h2) offen.set(tag, [uhr(`${h1}:${m1}`), uhr(`${h2}:${m2}`)]);
        }
      const block = tage => {
        const out = [];
        for (const d of [...tage].sort()) {
          const l = out.at(-1), z = offen.get(d)?.join();
          if (l && l.z === z && Date.parse(d) - Date.parse(l.bis) === 864e5) l.bis = d; else out.push({ von: d, bis: d, z });
        }
        return out;
      };
      return {
        perioden: block(offen.keys()).map(({ von, bis, z }) => ({ von, bis, zeiten: [z.split(',')] })),
        geschlossen: block([...zu].filter(d => !offen.has(d))).map(({ von, bis }) => ({ von, bis })),
      };
    },
  },
  {
    id: 'gurten', name: 'Gurtentrail', ort: 'Wabern bei Bern', kanton: 'Bern', lat: 46.9195, lon: 7.4440,
    url: 'https://www.gurtenpark.ch/de-ch/freizeit/downhill-trail',
    quelle: 'https://www.gurtenpark.ch/en/leisure/mountainbike',
    lesen(html) {
      const t = text(html);
      const m = muss(t.match(/Opening hours\s*all year round\s*daily, (.*)/), 'Öffnungszeiten');
      const lage = muss(t.match(/Bike Trail\s*(Open|Closed)/), 'Status Bike Trail')[1];
      return {
        perioden: [{ zeiten: zeiten(m[1]) }], gesperrt: lage === 'Closed',
        hinweis: 'Hochfahren mit der Gurtenbahn. Sonntags von 11 bis 16 Uhr kann der Biketransport eingeschränkt sein.',
      };
    },
  },
  {
    id: 'biel', name: 'BielTrail', ort: 'Magglingen–Biel', kanton: 'Bern', lat: 47.1382, lon: 7.2246,
    url: 'https://www.trailnet.ch/de/trails/biel-trail',
    quelle: 'https://www.trailnet.ch/de/trails/biel-trail',
    lesen(html) {
      muss(/täglich befahrbar bei Tagess?licht/i.test(text(html)), 'Tageslicht-Regel');
      return {
        perioden: [{ tageslicht: true }],
        hinweis: 'Offen bei Tageslicht, angezeigt sind Sonnenauf- und -untergang. Hochfahren mit der Magglingenbahn, Fahrplan und Revisionen unter vb-tpb.ch. Kurzfristige Sperrungen erscheinen hier nicht.',
      };
    },
  },
  {
    id: 'weissenstein', name: 'Bike Trail Weissenstein', ort: 'Oberdorf', kanton: 'Solothurn', lat: 47.2510, lon: 7.5090,
    url: 'https://www.seilbahn-weissenstein.ch/Biketrail.html',
    quelle: 'https://www.seilbahn-weissenstein.ch/index.html',
    lesen(html) {
      const t = text(html);
      const lage = muss(t.match(/BIKE TRAIL:\s*(OFFEN|GESCHLOSSEN)/i), 'Status Bike Trail')[1];
      const tag = (s, jahr) => { const [d, m, j] = s.split('.'); return `20${j || jahr}-${m}-${d}`; };
      const perioden = [];
      for (const [, von, bis, werktag, sonntag] of jeder(t, /^Fahrplan .*?(\d\d\.\d\d\.(?:\d\d)?) - (\d\d\.\d\d\.\d\d)\b.*\nMontag - Samstag (.*)\nSonn- und Feiertage (.*)/gm)) {
        const s = { von: tag(von, bis.slice(-2)), bis: tag(bis) };
        perioden.push({ ...s, tage: [1, 2, 3, 4, 5, 6], zeiten: zeiten(werktag) }, { ...s, tage: [0], zeiten: zeiten(sonntag) });
      }
      muss(perioden.length, 'Fahrplan');
      const geschlossen = jeder(t, /Revision [^\n]*\s+vom (\d\d\.\d\d\.) - (\d\d\.\d\d\.)20(\d\d)/g).map(([, a, b, j]) => ({ von: tag(a, j), bis: tag(b, j) }));
      return { perioden, geschlossen, gesperrt: /geschl/i.test(lage), hinweis: 'Der Trail ist nur während der Betriebszeiten der Seilbahn offen.' };
    },
  },
];

// "3. April (Karfreitag), 14. / 15. Mai (Auffahrt)"
function feiertage(s, jahr) {
  const out = [];
  for (const teil of s.replace(/\(.*?\)/g, '').replace(/20\d\d/g, '').split(',')) {
    const monat = teil.match(/[A-Za-zä]{3,}/)?.[0];
    if (monat) for (const [n] of teil.matchAll(/\d+/g)) out.push(datum(`${n} ${monat}`, jahr));
  }
  return out;
}
