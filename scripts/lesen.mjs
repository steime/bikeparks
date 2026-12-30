// Kleine Helfer, um Text, Daten und Uhrzeiten aus Webseiten zu lesen (de/fr/en).
export const SA_SO = [6, 0];
export const MO_FR = [1, 2, 3, 4, 5];

const ENT = { nbsp: ' ', amp: '&', ndash: '–', mdash: '–', lt: '<', gt: '>', quot: '"', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ucirc: 'û', ccedil: 'ç', rsquo: '’' };

export function text(html) {
  return html
    .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d|\/td|\/th)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16)))
    .replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(+x))
    .replace(/&(\w+);/g, (m, x) => ENT[x] ?? m)
    .replace(/[ \t\u00a0\u202f]+/g, ' ')
    .replace(/ *\n\s*/g, '\n').trim();
}

export function muss(wert, was) {
  if (!wert) throw new Error(`${was} nicht gefunden, Seite wurde wohl umgebaut`);
  return wert;
}
export const jeder = (s, re) => [...s.matchAll(re)];
export const xmlFeld = (xml, name) => (xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`)) || [])[1]?.trim() ?? '';

export function zwischen(t, a, b) {
  const start = muss(t.match(a), a);
  const rest = t.slice(start.index);
  const ende = rest.slice(start[0].length).search(b);
  return ende < 0 ? rest : rest.slice(0, start[0].length + ende);
}

const MONATE = [/^jan/, /^(feb|f[ée]v)/, /^(mar|mär|mrz)/, /^(apr|avr)/, /^(may|mai)/, /^(jun|juin)/, /^(jul|juil)/, /^(aug|ao[uû])/, /^sep/, /^(oct|okt)/, /^nov/, /^(dec|dez|déc)/];
export function MONAT(s) {
  const i = MONATE.findIndex(r => r.test(s.toLowerCase()));
  if (i < 0) throw new Error(`Unbekannter Monat "${s}"`);
  return i + 1;
}

const iso = (j, m, d) => {
  const s = `${j}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (new Date(s + 'T00:00Z').toISOString().slice(0, 10) !== s) throw new Error(`Ungültiges Datum ${s}`);
  return s;
};

function teile(s) {
  const jahr = s.match(/\b20\d\d\b/)?.[0];
  const r = s.replace(/\b20\d\d\b/, ' ');
  return { tag: +(r.match(/\d{1,2}/) || [])[0] || null, monat: (r.match(/[a-zäéû]{3,}/i) || [])[0], jahr: jahr && +jahr };
}

export function datum(s, jahr) {
  const t = teile(s);
  return iso(t.jahr || jahr, MONAT(muss(t.monat, `Monat in "${s}"`)), muss(t.tag, `Tag in "${s}"`));
}

// "5 . Juni – 25. Oktober 2026", "June 26 - 28", "20 au 26 juin", "28 Nov. – 17 Dec. 2026"
export function spanne(s, jahr) {
  const [a, b] = s.split(/\s*[–—-]\s*|\s+(?:to|bis|au)\s+/).map(teile);
  if (!b) return null;
  const mA = MONAT(muss(a.monat || b.monat, `Monat in "${s}"`));
  const mB = MONAT(b.monat || a.monat);
  const jB = b.jahr || (a.jahr || jahr) + (mB < mA ? 1 : 0);
  const jA = a.jahr || (mB < mA ? jB - 1 : jB);
  return { von: iso(jA, mA, a.tag), bis: iso(jB, mB, b.tag) };
}

export function uhr(s) {
  const [, h, m, ap] = muss(s.trim().match(/^(\d{1,2})(?:[.:h](\d{2})?)?\s*(a\.?m|p\.?m)?/i), `Uhrzeit in "${s}"`);
  const std = +h % (ap ? 12 : 25) + (/^p/i.test(ap || '') ? 12 : 0);
  return `${String(std).padStart(2, '0')}:${m || '00'}`;
}

const T = String.raw`\d{1,2}[.:h](?:\d{2})?(?:\s*[ap]\.?m\.?)?`;
export function zeiten(s) {
  const z = jeder(s, new RegExp(`(${T})\\s*(?:Uhr)?\\s*(?:[–-]|to|bis)\\s*(${T})`, 'gi')).map(([, a, b]) => [uhr(a), uhr(b)]);
  return muss(z.length && z, `Uhrzeiten in "${s.slice(0, 60)}"`);
}

export function jahrPassend(samstage, basis) {
  for (const j of [basis, basis + 1, basis - 1]) {
    if (samstage.length && samstage.every(s => new Date(datum(s, j) + 'T12:00Z').getUTCDay() === 6)) return j;
  }
  throw new Error('Jahr nicht bestimmbar');
}
