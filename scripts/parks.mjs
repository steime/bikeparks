// Ein Eintrag pro Bikepark. `lesen` macht aus der Quellseite Betriebszeiten.
// Neuen Park hinzufügen: Eintrag ergänzen, dann `npm run update`.
import { text, xmlFeld, datum, spanne, uhr, zeiten, MONAT, jahrPassend, jeder, zwischen, muss, SA_SO, MO_FR } from './lesen.mjs';

// Sommerperioden einer Bahn aus dem Infosnow-XML von Arosa Lenzerheide.
function infosnow(xml, bahn) {
  const lift = muss(jeder(xml, /<Element>[\s\S]*?<\/Element>/g).map(m => m[0]).find(e => xmlFeld(e, 'Name') === bahn), bahn);
  return jeder(lift, /<zeitraum von="([\d-]+)" bis="([\d-]+)">([\s\S]*?)<\/zeitraum>/g)
    // Im Winter fährt die Bahn für Skifahrer: nur Sommerperioden zählen.
    .filter(([, von, bis, rest]) => !/winter|light ride/i.test(xmlFeld(rest, 'bezeichnung')) && +von.slice(5, 7) >= 4 && +bis.slice(5, 7) <= 11)
    .map(([, von, bis, rest]) => ({
      von, bis,
      tage: xmlFeld(rest, 'tage').split(',').map(t => +t % 7),
      zeiten: zeiten(xmlFeld(rest, 'zeiten')),
    }));
}

// valais.ch nennt nur Monate: "from June to October", "mid-June to end October"
function nurMonate(html, heute) {
  const m = muss(text(html).match(/Opening period\s*(?:from )?(mid-|end )?(\w+) to (?:end (?:of )?)?(\w+)/i), 'Opening period');
  const [a, b] = [MONAT(m[2]), MONAT(m[3])];
  const j = +heute.slice(0, 4);
  const p = n => String(n).padStart(2, '0');
  return [j, j + 1].map(y => ({ von: `${y}-${p(a)}-${/mid/i.test(m[1] || '') ? 15 : '01'}`, bis: `${y}-${p(b)}-${new Date(Date.UTC(y, b, 0)).getUTCDate()}`, ungefaehr: true }));
}

const plusTage = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
// "27.06.2026" oder "27.06.26" oder "27.06." mit Jahr
const punkt = (s, jahr) => { const [d, m, j] = s.trim().split('.'); return `${j ? (j.length === 2 ? '20' + j : j) : jahr}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };

export const PARKS = [
  {
    id: 'lenzerheide', name: 'Bike Kingdom Park', ort: 'Lenzerheide', kanton: 'Graubünden', lat: 46.7455, lon: 9.5565,
    url: 'https://www.bikekingdom.ch/de/Bikeparks/Bike-Kingdom-Park',
    quelle: 'https://www.bikekingdom.ch/de/Bergbahnen/Betriebszeiten',
    abruf: 'https://www.bikekingdom.ch/export/infosnow-report-summer.xml',
    lesen(xml) {
      return { perioden: infosnow(xml, 'Rothorn 1. Sektion') };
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
      return {
        perioden: nurMonate(html, heute),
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
  {
    id: 'arosa', name: 'Hörnli Trail', ort: 'Arosa', kanton: 'Graubünden', lat: 46.7727, lon: 9.6597,
    url: 'https://www.bikekingdom.ch/en/Regions/Arosa/H%C3%B6rnli-Trail',
    quelle: 'https://www.bikekingdom.ch/de/Bergbahnen/Betriebszeiten',
    abruf: 'https://www.bikekingdom.ch/export/infosnow-report-summer.xml',
    lesen: xml => ({ perioden: infosnow(xml, 'Hörnli-Express'), hinweis: 'Zeiten der Bahn Hörnli-Express.' }),
  },
  {
    id: 'jakobshorn', name: 'Jakobshorn Trails', ort: 'Davos', kanton: 'Graubünden', lat: 46.7917, lon: 9.8222,
    url: 'https://www.davosklostersmountains.ch/en/mountains/summer/summer-activities/biking',
    quelle: 'https://www.davosklostersmountains.ch/en/mountains/summer/live-info/current-operating-information?active=operationTimes',
    lesen(html) {
      const t = text(html);
      const m = muss(t.match(/^JAKOBSHORN\n(.*), (20\d\d)\n(.*)/m), 'Saison Jakobshorn');
      muss(/continuous/i.test(m[3]), 'Durchgehender Betrieb');
      return { perioden: [{ ...spanne(m[1], +m[2]), zeiten: zeiten(muss(t.match(/Uphill service from Davos\s*(.*)/), 'Zeiten Jakobshorn')[1]) }], hinweis: 'Zeiten der Bergfahrt ab Davos.' };
    },
  },
  {
    id: 'vercorin', name: 'Flowtrails Vercorin', ort: 'Vercorin', kanton: 'Wallis', lat: 46.2541, lon: 7.5342,
    url: 'https://www.vercorin.ch/',
    quelle: 'https://www.valais.ch/en/explore/activities/mountain-bike/flowtrails/cret-du-midi-flowtrail',
    lesen: (html, heute) => ({ perioden: nurMonate(html, heute), hinweis: 'Automatisch lesbar sind nur die Monate der Saison. Im Sommer 2026 fuhr die Bahn täglich von 9 bis 17 Uhr.' }),
  },
  {
    id: 'leukerbad', name: 'Flowtrails Torrent', ort: 'Leukerbad', kanton: 'Wallis', lat: 46.3737, lon: 7.6292,
    url: 'https://leukerbad.ch/en/torrent',
    quelle: 'https://leukerbad.ch/en/torrent',
    lesen(html) {
      const t = text(html);
      const z = zeiten(muss(t.match(/Leukerbad - Rinderhütte\s*(\d.*)/), 'Zeiten Rinderhütte')[1]);
      const block = zwischen(t, /Summer Season Cable Cars 20\d\d/, /Gemmi:/);
      const jahr = +block.match(/20\d\d/)[0];
      const m = muss(block.match(/Cable car: (\d+\.\d+\.) ?- ?(\d+\.\d+\.)/), 'Saison Torrent');
      const von = punkt(m[1], jahr);
      const perioden = [{ von, bis: punkt(m[2], jahr), zeiten: z }];
      if (/All weekends in June/i.test(block)) perioden.push({ von: `${jahr}-06-01`, bis: plusTage(von, -1), tage: SA_SO, zeiten: z });
      return { perioden, hinweis: 'Zeiten der Luftseilbahn Leukerbad–Rinderhütte. Die Gondelbahn ab Flaschen hat eine kürzere Saison.' };
    },
  },
  {
    id: 'zermatt', name: 'Trails Sunnegga', ort: 'Zermatt', kanton: 'Wallis', lat: 46.0226, lon: 7.7517,
    url: 'https://www.matterhornparadise.ch/en/experience/biking/bike-trails',
    quelle: 'https://www.matterhornparadise.ch/en/information/downloads',
    // Der Fahrplan hat das Jahr in der Adresse. Der neue erscheint im Frühling.
    abruf: heute => [0, -1].map(n => +heute.slice(0, 4) + n).map(j => `https://www.matterhornparadise.ch/ZBAG/17-PDF/flyer/flyer-sommer/${j}/fahrplan-sommer-${j}.pdf`),
    pdf: true,
    lesen(t) {
      const zeilen = t.split('\n');
      const i = zeilen.findIndex(z => /Zermatt – Sunnegga \(/.test(z));
      muss(i > 0, 'Zermatt – Sunnegga');
      const spalten = jeder(muss(zeilen.slice(0, i).findLast(z => /\d\d\.\d\d\. – \d\d\.\d\d\.\d\d/.test(z)), 'Zeiträume'), /(\d\d\.\d\d\.) – (\d\d\.\d\d\.\d\d)/g);
      const uhren = jeder(zeilen.slice(i, i + 2).join('\n'), /\d\d\.\d\d – \d\d\.\d\d/g).map(m => m[0]);
      // Die erste Spalte ist die Vorsaison mit einzelnen Wochenenden und hat keine Uhrzeit.
      const ohne = spalten.length - uhren.length;
      muss(uhren.length && (ohne === 0 || ohne === 1), 'Uhrzeiten Sunnegga');
      return {
        perioden: spalten.slice(ohne).map((m, n) => ({ von: punkt(m[1], '20' + m[2].slice(-2)), bis: punkt(m[2]), zeiten: zeiten(uhren[n]) })),
        hinweis: 'Zeiten der Standseilbahn Zermatt–Sunnegga. In der Vorsaison fährt sie nur an einzelnen Wochenenden.',
      };
    },
  },
  {
    id: 'marbachegg', name: 'Marbachegg Biketrails', ort: 'Marbach', kanton: 'Luzern', lat: 46.8500, lon: 7.8955,
    url: 'https://www.marbachegg.ch/de/sommer/bike',
    quelle: 'https://www.marbachegg.ch/de/bahnen/anlagen-sommer',
    lesen(html) {
      const t = zwischen(text(html), /Sommersaison 20\d\d/, /^schliessen/m);
      const tag = String.raw`(?:\S+, )?(\d+\. \S+ 20\d\d)`;
      const paar = titel => muss(t.match(new RegExp(`${titel}\\s*\\n${tag} - ${tag}`)), titel);
      const [, a, b] = paar('Hauptsaison'), [, c, d] = paar('Nachsaison');
      const s = { von: datum(a), bis: datum(b) };
      return {
        perioden: [
          { ...s, tage: [1, 2, 3, 4, 5, 6], zeiten: zeiten(muss(t.match(/Montag - Samstag,(.*)/), 'Mo-Sa')[1]) },
          { ...s, tage: [0], zeiten: zeiten(muss(t.match(/^Sonntag,(.*Uhr)/m), 'So')[1]) },
          { von: datum(c), bis: datum(d), ungefaehr: true },
        ],
        hinweis: 'Zeiten der Gondelbahn. In der Nachsaison ist nur bei schönem Wetter offen, das wird am Vortag entschieden. Bei Nässe kann der Flowtrail zu sein.',
      };
    },
  },
  {
    id: 'airolo', name: 'Airolo Bike Park', ort: 'Airolo', kanton: 'Tessin', lat: 46.5240, lon: 8.6024,
    url: 'https://www.airolo.ch/en/summer-activities/MTB-mountainbike-itineraries-airolo.php',
    quelle: 'https://www.airolo.ch/en/faq_summer.php',
    lesen(html) {
      const m = muss(text(html).match(/summer season (20\d\d) runs from (.*?)\. The resort is open daily from (.*? [ap]m to .*? [ap]m)/i), 'Sommersaison');
      return { perioden: [{ ...spanne(m[2], +m[1]), zeiten: zeiten(m[3]) }] };
    },
  },
  {
    id: 'moleson', name: 'Bike Park Moléson', ort: 'Moléson-sur-Gruyères', kanton: 'Freiburg', lat: 46.5600, lon: 7.0384,
    url: 'https://www.moleson.ch/fr/bike/',
    quelle: 'https://www.moleson.ch/en/horaires/',
    abrufe: () => ['https://www.moleson.ch/fr/bike/', 'https://www.moleson.ch/en/horaires/'],
    lesen([bike, fahrplan], heute) {
      // Ausserhalb der Saison meldet die Bike-Seite "Fermé, rendez-vous la saison prochaine".
      if (/HORAIRES\s*Fermé/i.test(text(bike))) return { perioden: [], geschlossen: [{ von: heute, bis: plusTage(heute, 3) }] };
      const t = zwischen(text(fahrplan), /Funicular\s*DURING THE DAY/, /IN THE EVENING|Cable car/);
      muss(/Every day/.test(t), 'Täglicher Betrieb');
      const m = muss(t.match(/From (\d\d\.\d\d(?:\.20\d\d)?) to (\d\d\.\d\d\.20\d\d)/), 'Zeitraum Standseilbahn');
      return { perioden: [{ von: punkt(m[1], m[2].slice(-4)), bis: punkt(m[2]), zeiten: zeiten(muss(t.match(/^\d.*[AP]M – .*[AP]M/m), 'Uhrzeiten')[0]) }], hinweis: 'Zeiten der Standseilbahn nach Plan-Francey.' };
    },
  },
  {
    id: 'schwarzsee', name: 'Flowtrail Schwarzsee', ort: 'Schwarzsee', kanton: 'Freiburg', lat: 46.6695, lon: 7.2883,
    url: 'https://fribourg.ch/de/schwarzsee/outdoor-aktivitaeten/bike-flowtrail-schwarzsee/',
    quelle: 'https://fribourg.ch/de/schwarzsee/outdoor-aktivitaeten/bike-flowtrail-schwarzsee/',
    lesen(html) {
      const m = muss(text(html).match(/Vom (\d+\. ?\S+) bis (\d+\. ?\S+) (20\d\d)/), 'Saisondaten');
      return { perioden: [{ von: datum(m[1], +m[3]), bis: datum(m[2], +m[3]) }], hinweis: 'Bekannt ist die Saison, aber keine Uhrzeiten.' };
    },
  },
  {
    id: 'valbirse', name: 'Bikepark Valbirse', ort: 'Malleray', kanton: 'Bern', lat: 47.2302, lon: 7.2709,
    url: 'https://www.bikeparkvalbirse.ch/',
    quelle: 'https://www.bikeparkvalbirse.ch/horaires-et-tarifs',
    // Die Webseite lässt keine automatischen Abrufe zu.
    fest: {
      stand: '2026-12-30', perioden: [],
      hinweis: 'Üblich sind Mittwoch 14 bis 17 Uhr sowie Samstag und Sonntag 10 bis 17 Uhr. Ende Dezember 2026 meldete der Park wegen Wetter und Trailzustand eine Schliessung auf unbestimmte Zeit.',
    },
  },
  {
    id: 'savognin', name: 'Parnoz Flowtrail', ort: 'Savognin', kanton: 'Graubünden', lat: 46.5966, lon: 9.5918,
    url: 'https://www.valsurses.ch/de/bergbahnen/savognin-bergbahnen-sommer/fahrplan',
    quelle: 'https://www.valsurses.ch/de/bergbahnen/savognin-bergbahnen-sommer/fahrplan',
    lesen(html) {
      const t = zwischen(text(html), /Betriebszeiten Savognin Bergbahnen Sommer 20\d\d/, /Letzte Talfahrt|Tarife/);
      const jahr = +t.match(/20\d\d/)[0];
      const zeilen = t.split('\n');
      const perioden = [];
      zeilen.forEach((zeile, i) => {
        const rest = zeilen.slice(i + 1, i + 3);
        if (/^\d+\. \+ \d+\./.test(zeile)) {
          for (const [, a, b, monat] of jeder(zeile, /(\d+)\. \+ (\d+)\. (\p{L}+)/gu))
            perioden.push({ von: datum(`${a}. ${monat}`, jahr), bis: datum(`${b}. ${monat}`, jahr), zeiten: zeiten(rest[0]) });
        } else if (/^\d+\. \p{L}+ – \d+\. \p{L}+ 20\d\d/u.test(zeile)) {
          const s = spanne(zeile, jahr);
          if (/^Täglich/.test(rest[0])) perioden.push({ ...s, zeiten: zeiten(rest[0]) });
          else {
            muss(/^Montag bis Freitag/.test(rest[0]) && /^Samstag und Sonntag/.test(rest[1]), 'Wochentage');
            perioden.push({ ...s, tage: MO_FR, zeiten: zeiten(rest[0]) }, { ...s, tage: SA_SO, zeiten: zeiten(rest[1]) });
          }
        }
      });
      const durch = t.match(/Am (\d+)\. \+ (\d+)\. (\p{L}+) fährt die Bahn .*durchgehend/u);
      if (durch) for (const n of [durch[1], durch[2]]) {
        const d = datum(`${n}. ${durch[3]}`, jahr), p = perioden.find(x => x.von <= d && d <= x.bis);
        if (p?.zeiten.length > 1) perioden.push({ von: d, bis: d, zeiten: [[p.zeiten[0][0], p.zeiten.at(-1)[1]]] });
      }
      return { perioden, hinweis: 'Zeiten der Gondelbahn ab Savognin.' };
    },
  },
  {
    id: 'nendaz', name: 'Flowtrail Nendaz', ort: 'Haute-Nendaz', kanton: 'Wallis', lat: 46.1799, lon: 7.2911,
    url: 'https://www.nendaz.ch/',
    quelle: 'https://www.loisirs.ch/activite/flowtrail-de-tracouet-vs/',
    lesen(html, heute) {
      const m = muss(text(html).match(/Du (\d+ \S+) au (\d+ \S+), (\S+-\S+) \(horaires de la télécabine/), 'Saison');
      // Ohne Jahr: Die Saison beginnt an einem Samstag.
      const jahr = jahrPassend([m[1]], +heute.slice(0, 4));
      return { perioden: [{ von: datum(m[1], jahr), bis: datum(m[2], jahr), zeiten: zeiten(m[3]) }], hinweis: 'Zeiten der Gondelbahn. Ausserhalb davon ist der Trail geschlossen.' };
    },
  },
  {
    id: 'anzere', name: 'Bikepark Anzère', ort: 'Anzère', kanton: 'Wallis', lat: 46.2952, lon: 7.3949,
    url: 'https://www.anzere.ch/en/the-summer',
    quelle: 'https://www.anzere.ch/en/the-summer',
    lesen(html) {
      const t = text(html);
      const m = muss(t.match(/Open from (?:\w+, )?(\w+ \d+) to (?:\w+, )?(\w+ \d+), (20\d\d)/), 'Saison');
      const z = zeiten(muss(t.match(/Continuous schedule from (.*)/), 'Uhrzeiten')[1]);
      const perioden = [{ von: datum(m[1], +m[3]), bis: datum(m[2], +m[3]), zeiten: z }];
      const abend = t.match(/Every Friday from (\d+ \w+) to (\d+ \w+) (20\d\d), .*extended until ([\d:]+ ?[ap]\.?m)/);
      if (abend) perioden.push({ von: datum(abend[1], +abend[3]), bis: datum(abend[2], +abend[3]), tage: [5], zeiten: [[z[0][0], uhr(abend[4])]] });
      return { perioden, hinweis: 'Offen nur bei passendem Wetter.' };
    },
  },
  {
    id: 'grindelwald', name: 'Trails First', ort: 'Grindelwald', kanton: 'Bern', lat: 46.6250, lon: 8.0420,
    url: 'https://www.jungfrau.ch/de-ch/grindelwaldfirst/',
    quelle: 'https://www.jungfrau.ch/de-ch/live/betriebsdaten/',
    // Die Webseite nennt keine auslesbaren Betriebszeiten.
    fest: {
      stand: '2026-12-30',
      perioden: [{ von: '2027-06-01', bis: '2027-10-24', ungefaehr: true }],
      hinweis: 'Die Bikesaison dauert ungefähr von Juni bis Oktober. Uhrzeiten veröffentlicht die Firstbahn nicht zum Auslesen.',
    },
  },
  {
    id: 'thunersee', name: 'Bikepark Thunersee', ort: 'Beatenberg', kanton: 'Bern', lat: 46.6906, lon: 7.7654,
    url: 'https://www.bikepark-thunersee.ch/',
    quelle: 'https://www.bikepark-thunersee.ch/',
    lesen(html) {
      const t = zwischen(text(html), /Niederhornbahn, Beatenbucht - Beatenberg/, /zum Fahrplan/);
      muss(/das ganze Jahr über geöffnet/.test(t), 'Ganzjährig geöffnet');
      return {
        perioden: [{ zeiten: zeiten(muss(t.match(/Täglich von\s*(.*)/), 'Uhrzeiten')[1]) }],
        hinweis: 'Zeiten der Standseilbahn Beatenbucht–Beatenberg für den Heartbeat Trail. Die Trails sind das ganze Jahr offen, einzelne Abschnitte können gesperrt sein. Der Bike-Shuttle Thun–Goldiwil fährt nur an schönen Wochenenden.',
      };
    },
  },
  {
    id: 'la-berra', name: 'Berra Bike Park', ort: 'La Roche', kanton: 'Freiburg', lat: 46.6868, lon: 7.1556,
    url: 'https://www.laberra.ch/fr/activites-details/berra-bike-park-2',
    quelle: 'https://www.laberra.ch/fr/ouverture-des-installations',
    lesen(html, heute) {
      // Im Winter listet die Seite Skipisten statt Biketrails. Betriebszeiten nennt sie nie.
      const winter = [12, 1, 2, 3].includes(+heute.slice(5, 7)) && /Téléski/.test(text(html));
      return {
        perioden: [], unbekannt: true, geschlossen: winter ? [{ von: heute, bis: plusTage(heute, 3) }] : [],
        hinweis: 'Der Park veröffentlicht keine Betriebszeiten zum Auslesen. Ob er offen ist, steht unter «Quelle».',
      };
    },
  },
  {
    id: 'engelberg', name: 'Jochpass Trails', ort: 'Engelberg', kanton: 'Obwalden', lat: 46.7902, lon: 8.3893,
    url: 'https://www.titlis.ch/en/information/timetable-lifts',
    quelle: 'https://www.titlis.ch/en/information/timetable-lifts',
    // Die Webseite lässt keine automatischen Abrufe zu.
    fest: {
      stand: '2026-12-30',
      perioden: [{ von: '2026-06-13', bis: '2026-10-18', zeiten: [['09:00', '16:45']] }],
      hinweis: 'Im Sommer 2026 fuhr die Sesselbahn Trübsee–Jochpass von 9 bis 16.45 Uhr. Die Daten für 2027 sind noch nicht erfasst.',
    },
  },
  {
    id: 'corviglia', name: 'Corviglia Flow Trails', ort: 'St. Moritz', kanton: 'Graubünden', lat: 46.5077, lon: 9.8193,
    url: 'https://www.mountains.ch/de/sommer',
    quelle: 'https://www.engadin.ch/en/guide/mountains-railways/operating-times-timetables/mountain-railways-operating-times-in-summer',
    lesen(html) {
      const m = muss(text(html).match(/^Celerina - Marguns\n(\d\d\.\d\d\.(?:20\d\d)?) ?[-–] ?(\d\d\.\d\d\.20\d\d)\n(\d\d:\d\d)\n(\d\d:\d\d)\n/m), 'Celerina - Marguns');
      return { perioden: [{ von: punkt(m[1], m[2].slice(-4)), bis: punkt(m[2]), zeiten: [[m[3], m[4]]] }], hinweis: 'Zeiten der Gondelbahn Celerina–Marguns. Andere Bahnen fahren etwas kürzer.' };
    },
  },
  {
    id: 'disentis', name: 'Flow Trail Catrina', ort: 'Disentis', kanton: 'Graubünden', lat: 46.7009, lon: 8.8411,
    url: 'https://www.andermatt-sedrun-disentis.ch/disentis-sedrun/de/stories/flow-trail-catrina',
    quelle: 'https://catrinaresort.ch/resort/bergbahnen-disentis',
    // Sommerzeiten sind noch nicht veröffentlicht, bekannt ist nur der Winterbetrieb.
    fest: {
      stand: '2026-12-30', perioden: [], geschlossen: [{ von: '2026-12-19', bis: '2027-04-04' }],
      hinweis: 'Die Sommerzeiten sind noch nicht bekannt.',
    },
  },
  {
    id: 'lauchernalp', name: 'Loichi-Trail', ort: 'Lauchernalp', kanton: 'Wallis', lat: 46.4018, lon: 7.7778,
    url: 'https://www.valais.ch/en/explore/activities/mountain-bike/flowtrails/loichi-trail-lauchernalp',
    quelle: 'https://www.loetschental.ch/en/info-service/timetables-lauchernalp-bergbahnen-178',
    lesen(html) {
      const t = zwischen(text(html), /Summer\/Autumn Timetable/, /6-seater|Winter timetable/);
      const m = muss(t.match(/from (\d+ \w+) to (\d+ \w+) (20\d\d)/), 'Zeitraum');
      // Abfahrten ohne (T) oder (B) fahren in beide Richtungen: die erste und die letzte davon zählen.
      const ab = jeder(t, /^(\d\d:\d\d) *$/gm).map(x => x[1]).sort();
      muss(ab.length > 5, 'Abfahrtszeiten');
      // Der Trail ist laut valais.ch nur von Mitte Juni bis Ende Oktober offen, die Bahn fährt länger.
      const von = [datum(m[1], +m[3]), `${m[3]}-06-15`].sort()[1], bis = [datum(m[2], +m[3]), `${m[3]}-10-31`].sort()[0];
      return { perioden: [{ von, bis, zeiten: [[ab[0], ab.at(-1)]] }], hinweis: 'Zeiten der Luftseilbahn Wiler–Lauchernalp. Der Trail ist ungefähr von Mitte Juni bis Ende Oktober offen, je nach Schnee auch später.' };
    },
  },
  {
    id: 'sunnbuel', name: 'Freeride Trail Sunnbüel', ort: 'Kandersteg', kanton: 'Bern', lat: 46.4766, lon: 7.6636,
    url: 'https://sunnbuel.ch/',
    quelle: 'https://sunnbuel.ch/',
    lesen(html) {
      // Winter- und Wochenendbetrieb gelten für Wanderer und Schneesport.
      const perioden = jeder(text(html), /(?:Frühsommer|Sommer|Herbst)betrieb täglich (\d\d\.\d\d\.20\d\d) – (\d\d\.\d\d\.20\d\d)\s*(.*Uhr)/g)
        .map(([, a, b, z]) => ({ von: punkt(a), bis: punkt(b), zeiten: zeiten(z) }));
      muss(perioden.length, 'Sommerbetrieb');
      return { perioden, hinweis: 'Zeiten der Luftseilbahn. Ob der Trail trocken und offen ist, meldet die Bahn auf ihrer Webseite.' };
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
