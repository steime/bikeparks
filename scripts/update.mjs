// Holt die Betriebszeiten aller Parks und schreibt data/parks.json.
// Scheitert ein Park, bleibt sein letzter Stand samt Datum erhalten.
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { PARKS } from './parks.mjs';
import { schweizerZeit } from '../status.js';

const DATEI = new URL('../data/parks.json', import.meta.url);
const heute = schweizerZeit().datum;

async function holen(url, binaer) {
  for (let versuch = 1; ; versuch++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BikeparkKarte/1.0)' }, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return binaer ? Buffer.from(await r.arrayBuffer()) : await r.text();
    } catch (e) {
      if (versuch === 3 || /HTTP 404/.test(e.message)) throw e;
      await new Promise(f => setTimeout(f, 5000 * versuch));
    }
  }
}

// Mehrere Adressen möglich: die erste erreichbare gilt (z. B. neues Jahr, sonst altes).
async function erste(adressen, binaer) {
  for (const [i, u] of adressen.entries()) {
    try { return await holen(u, binaer); } catch (e) { if (i === adressen.length - 1) throw e; }
  }
}

const pdfText = pdf => execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' });

export function pruefen({ perioden = [], geschlossen = [], unbekannt }) {
  if (!unbekannt && !perioden.length && !geschlossen.length) throw new Error('keine Betriebszeiten gefunden');
  for (const p of [...perioden, ...geschlossen]) {
    if (p.von && !(p.von <= p.bis)) throw new Error(`Zeitraum verdreht: ${p.von} bis ${p.bis}`);
    if (p.von && Math.abs(+p.von.slice(0, 4) - +heute.slice(0, 4)) > 1) throw new Error(`Jahr unplausibel: ${p.von}`);
    for (const [a, b] of p.zeiten || []) if (!(a < b)) throw new Error(`Uhrzeit unplausibel: ${a} bis ${b}`);
  }
}

async function park(p, alt) {
  const { id, name, ort, kanton, lat, lon, url, quelle } = p;
  const basis = { id, name, ort, kanton, lat, lon, url, quelle };
  if (p.fest) return { ...basis, manuell: true, geschlossen: [], perioden: [], ...p.fest };
  try {
    let inhalt;
    if (p.abrufe) inhalt = await Promise.all(p.abrufe(heute).map(u => holen(u)));
    else if (p.folge) inhalt = await holen(p.folge(await holen(quelle)), p.pdf);
    else if (typeof p.abruf === 'function') inhalt = await erste(p.abruf(heute), p.pdf);
    else inhalt = await holen(p.abruf || quelle);
    if (p.pdf) inhalt = pdfText(inhalt);
    const neu = p.lesen(inhalt, heute);
    pruefen(neu);
    // Zeigt die Seite schon die nächste Saison, läuft die alte trotzdem noch zu Ende.
    const erstes = neu.perioden.map(x => x.von).filter(Boolean).sort()[0];
    const rest = erstes ? (alt?.perioden || []).filter(x => x.bis >= heute && x.von?.slice(0, 4) < erstes.slice(0, 4)) : [];
    console.log(`ok      ${id}: ${neu.perioden.length} Perioden`);
    return { ...basis, stand: heute, ...(neu.hinweis && { hinweis: neu.hinweis }), ...(neu.gesperrt && { gesperrt: true }), perioden: [...rest, ...neu.perioden], geschlossen: neu.geschlossen || [] };
  } catch (e) {
    console.log(`::warning::${id}: ${e.message}. Letzter Stand bleibt: ${alt?.stand || 'keiner'}`);
    const { stand = null, hinweis, gesperrt, perioden = [], geschlossen = [] } = alt || {};
    return { ...basis, stand, ...(hinweis && { hinweis }), ...(gesperrt && { gesperrt }), perioden, geschlossen };
  }
}

const bisher = JSON.parse(await readFile(DATEI, 'utf8').catch(() => '{"parks":[]}')).parks;
const parks = await Promise.all(PARKS.map(p => park(p, bisher.find(b => b.id === p.id))));
await writeFile(DATEI, JSON.stringify({ abgerufen: heute, parks }, null, 1) + '\n');
if (parks.every(p => p.stand !== heute)) { console.error('Kein einziger Park konnte gelesen werden.'); process.exit(1); }
