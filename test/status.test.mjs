import test from 'node:test';
import assert from 'node:assert/strict';
import { status, woche, zeitenAm, tageslicht } from '../status.js';
import { spanne, zeiten, uhr, jahrPassend } from '../scripts/lesen.mjs';

const z = [['09:00', '17:00']];
const park = { perioden: [{ von: '2027-06-01', bis: '2027-10-10', zeiten: z }] };
const am = (p, t) => status(p, new Date(t)).farbe;

test('Ampelfarben im Tagesverlauf (Sommerzeit)', () => {
  assert.equal(am(park, '2027-07-01T06:59Z'), 'orange');
  assert.equal(am(park, '2027-07-01T07:00Z'), 'gruen');
  assert.equal(am(park, '2027-07-01T14:59Z'), 'gruen');
  assert.equal(am(park, '2027-07-01T15:00Z'), 'orange');
});
test('Saisonpause, fehlende und veraltete Daten', () => {
  assert.equal(am(park, '2027-01-10T10:00Z'), 'rot');
  assert.equal(status(park, new Date('2027-01-10T10:00Z')).next, '2027-06-01');
  assert.equal(am(park, '2027-12-10T10:00Z'), 'rot');
  assert.equal(am(park, '2028-02-10T10:00Z'), 'rot');
  assert.equal(am(park, '2028-06-10T10:00Z'), 'grau');
  assert.equal(am({ perioden: [] }, '2027-07-01T10:00Z'), 'grau');
  assert.equal(am({ perioden: [], geschlossen: [{ von: '2027-07-01', bis: '2027-07-01' }] }, '2027-07-01T10:00Z'), 'rot');
  assert.equal(am({ perioden: [{ von: '2027-06-01', bis: '2027-10-10' }] }, '2027-07-01T10:00Z'), 'grau');
});
test('Wochentage, Mittagspause, Ausnahmetage und Überlappung', () => {
  const p = { perioden: [
    { von: '2027-08-01', bis: '2027-08-31', tage: [1, 2, 3, 4, 5], zeiten: [['09:00', '12:00'], ['13:00', '17:00']] },
    { von: '2027-08-01', bis: '2027-08-31', tage: [5], zeiten: [['09:00', '19:00']] },
  ], geschlossen: [{ von: '2027-08-17', bis: '2027-08-17' }] };
  assert.equal(am(p, '2027-08-16T10:30Z'), 'orange');
  assert.equal(status(p, new Date('2027-08-16T10:30Z')).titel, 'Öffnet heute um 13:00 Uhr');
  assert.equal(zeitenAm(p, '2027-08-17'), null);
  assert.equal(zeitenAm(p, '2027-08-21'), null);
  assert.deepEqual(zeitenAm(p, '2027-08-20'), [['09:00', '19:00']]);
  assert.equal(woche(p, new Date('2027-08-16T10:30Z'))[0].text, '09:00–12:00 und 13:00–17:00');
});
test('Daten und Uhrzeiten lesen', () => {
  assert.deepEqual(spanne('5 . Juni – 25. Oktober 2026', 2026), { von: '2026-06-05', bis: '2026-10-25' });
  assert.deepEqual(spanne('20 au 26 juin', 2026), { von: '2026-06-20', bis: '2026-06-26' });
  assert.deepEqual(spanne('18 Dec. 2026 – 29 Mar. 2027', 2026), { von: '2026-12-18', bis: '2027-03-29' });
  assert.deepEqual(spanne('September 11 - 12', 2027), { von: '2027-09-11', bis: '2027-09-12' });
  assert.deepEqual(zeiten('8h30 - 17h'), [['08:30', '17:00']]);
  assert.deepEqual(zeiten('8:15 a.m. – 4:30 p.m.'), [['08:15', '16:30']]);
  assert.deepEqual(zeiten('08:30-16:00,16:30T'), [['08:30', '16:00']]);
  assert.equal(uhr('12:15 p.m.'), '12:15');
  assert.equal(jahrPassend(['September 26'], 2027), 2026);
});
test('Tageslicht und gemeldete Sperrung', () => {
  const min = s => +s.slice(0, 2) * 60 + +s.slice(3);
  const nah = (ist, soll) => ist.forEach((s, i) => assert.ok(Math.abs(min(s) - min(soll[i])) <= 6, `${s} statt ${soll[i]}`));
  nah(tageslicht('2027-06-21', 46.95, 7.45), ['05:35', '21:29']); // Bern
  nah(tageslicht('2027-12-21', 46.95, 7.45), ['08:13', '16:42']);
  const p = { lat: 46.95, lon: 7.45, perioden: [{ tageslicht: true }] };
  assert.equal(am(p, '2027-12-21T11:00Z'), 'gruen');
  assert.equal(am(p, '2027-12-21T16:30Z'), 'orange');
  assert.equal(am({ ...p, gesperrt: true }, '2027-12-21T11:00Z'), 'rot');
});
