import { status, woche, datumText, schweizerZeit, istUngefaehr } from './status.js';

// Zum Ausprobieren: ?zeit=2027-07-10T10:00 zeigt die Karte zu einem anderen Zeitpunkt.
const probe = new Date(new URLSearchParams(location.search).get('zeit') ?? NaN);
const jetzt = () => (isNaN(probe) ? new Date() : probe);

const $ = id => document.getElementById(id);
const BIKE = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="8" cy="20" r="5"/><circle cx="24" cy="20" r="5"/><path d="M8 20l5-9h7l4 9M13 11l4 9H8M17 20l3-9-1-3h3M11 9h4"/></svg>';

const G = innerWidth < 500 ? 26 : 40; // Markergrösse

const karte = L.map('karte', { zoomControl: false, zoomSnap: .25 });
L.control.zoom({ position: 'topright' }).addTo(karte);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(karte);
karte.fitBounds([[45.85, 6.05], [47.75, 10.4]]);

let parks = [];
const marker = new Map();
const filter = new Set(), knoepfe = document.querySelectorAll('.legende [data-farbe]');

function icon(farbe) {
  return L.divIcon({ className: `marker ${farbe}`, html: `<span>${BIKE}</span>`, iconSize: [G, G], iconAnchor: [G / 2, G / 2] });
}

function faerben() {
  for (const p of parks) {
    const s = status(p, jetzt()), m = marker.get(p.id);
    if (m.farbe !== s.farbe) { m.setIcon(icon(s.farbe)); m.farbe = s.farbe; }
    // Ohne Auswahl sind alle sichtbar.
    const sichtbar = !filter.size || filter.has(s.farbe);
    if (sichtbar !== karte.hasLayer(m)) sichtbar ? m.addTo(karte) : m.remove();
    m.getElement()?.setAttribute('aria-label', `${p.name}: ${s.titel}`);
  }
  for (const k of knoepfe) {
    k.setAttribute('aria-pressed', filter.has(k.dataset.farbe));
    k.lastChild.textContent = parks.filter(p => marker.get(p.id).farbe === k.dataset.farbe).length;
  }
  $('alle').hidden = !filter.size;
  $('alle').closest('ul').classList.toggle('aktiv', filter.size > 0);
}

// Filter nach Status, mehrere Farben sind gleichzeitig möglich.
for (const k of knoepfe) k.onclick = () => {
  if (!filter.delete(k.dataset.farbe)) filter.add(k.dataset.farbe);
  faerben();
};
$('alle').onclick = () => { filter.clear(); faerben(); knoepfe[0].focus(); };

function oeffnen(p) {
  const s = status(p, jetzt());
  $('m-name').textContent = p.name;
  $('m-ort').textContent = `${p.ort}, ${p.kanton}`;
  $('m-status').innerHTML = `<i class="punkt ${s.farbe}"></i>`;
  $('m-status').append(s.titel);

  const tab = $('m-woche');
  tab.replaceChildren();
  const zeilen = woche(p, jetzt());
  const inBetrieb = !p.gesperrt && zeilen.some(z => z.text !== 'geschlossen');
  if (inBetrieb) {
    for (const z of zeilen) {
      const tr = tab.insertRow();
      const th = document.createElement('th');
      th.scope = 'row'; th.textContent = z.tag;
      tr.append(th);
      tr.insertCell().textContent = z.text;
    }
  }
  const hinweise = [];
  if (!inBetrieb && s.next && !p.gesperrt) hinweise.push(istUngefaehr(p, s.next)
    ? `Öffnet voraussichtlich wieder im ${new Date(s.next).toLocaleDateString('de-CH', { month: 'long', year: 'numeric' })}.`
    : `Öffnet voraussichtlich wieder am ${datumText(s.next)}.`);
  else if (p.gesperrt) hinweise.push('Der Betreiber meldet den Trail als geschlossen. Wann er wieder öffnet, ist nicht bekannt.');
  else if (s.farbe === 'rot' && !s.next) hinweise.push('Der Start der nächsten Saison ist noch nicht bekannt.');
  if (p.hinweis && (inBetrieb || s.farbe === 'grau')) hinweise.push(p.hinweis);
  $('m-hinweis').textContent = hinweise.join(' ');
  $('m-link').href = p.url;

  const st = $('m-stand');
  st.replaceChildren();
  if (p.stand) {
    const heute = schweizerZeit().datum;
    const alt = (Date.parse(heute) - Date.parse(p.stand)) / 864e5 > 2;
    st.append(p.manuell ? `Von Hand erfasst am ${datumText(p.stand)}. ` : alt ? `Letzter erfolgreicher Abruf: ${datumText(p.stand)}. ` : `Stand: ${datumText(p.stand)}. `);
  }
  const q = document.createElement('a');
  q.href = p.quelle; q.target = '_blank'; q.rel = 'noopener'; q.textContent = 'Quelle';
  st.append(q);
  st.append('. Kurzfristige Änderungen wegen des Wetters sind möglich.');
  $('modal').showModal();
}

$('modal').addEventListener('click', e => {
  if (e.target === $('modal') || e.target.closest('.zu')) $('modal').close();
});

// Suche
const feld = $('feld'), liste = $('treffer');
let treffer = [], wahl = -1;
const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function zeigen(offen) { liste.hidden = !offen; feld.setAttribute('aria-expanded', offen); }
function suchen() {
  const q = norm(feld.value.trim());
  treffer = parks.filter(p => norm(`${p.name} ${p.ort} ${p.kanton}`).includes(q));
  wahl = treffer.length && q ? 0 : -1;
  liste.replaceChildren(...treffer.map((p, i) => {
    const li = document.createElement('li');
    li.role = 'option'; li.setAttribute('aria-selected', i === wahl);
    li.innerHTML = `<i class="punkt ${status(p, jetzt()).farbe}"></i><div></div>`;
    const klein = document.createElement('small');
    klein.textContent = `${p.ort}, ${p.kanton}`;
    li.lastChild.append(p.name, klein);
    li.onpointerdown = e => e.preventDefault();
    li.onclick = () => waehlen(p);
    return li;
  }));
  if (!treffer.length) {
    const li = document.createElement('li');
    li.className = 'leer'; li.textContent = 'Kein Bikepark gefunden';
    liste.append(li);
  }
  zeigen(true);
}
function waehlen(p) {
  zeigen(false); feld.blur(); feld.value = '';
  // Die Suche findet alle Parks. Blendet der Filter den gewählten aus, wird er aufgehoben.
  if (filter.size && !filter.has(marker.get(p.id).farbe)) { filter.clear(); faerben(); }
  karte.setView([p.lat, p.lon], Math.max(karte.getZoom(), 11));
  oeffnen(p);
}
feld.addEventListener('input', suchen);
feld.addEventListener('focus', suchen);
feld.addEventListener('blur', () => zeigen(false));
feld.addEventListener('keydown', e => {
  if (e.key === 'Escape') return feld.blur();
  if (e.key === 'Enter' && treffer[wahl]) { e.preventDefault(); return waehlen(treffer[wahl]); }
  if (!['ArrowDown', 'ArrowUp'].includes(e.key) || !treffer.length) return;
  e.preventDefault();
  wahl = (wahl + (e.key === 'ArrowDown' ? 1 : -1) + treffer.length) % treffer.length;
  [...liste.children].forEach((li, i) => li.setAttribute('aria-selected', i === wahl));
  liste.children[wahl].scrollIntoView({ block: 'nearest' });
});

try {
  const r = await fetch('data/parks.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  parks = (await r.json()).parks;
  for (const p of parks) {
    const m = L.marker([p.lat, p.lon], { icon: icon('grau'), alt: p.name, keyboard: true }).addTo(karte);
    m.farbe = 'grau';
    m.on('click', () => oeffnen(p));
    marker.set(p.id, m);
  }
  karte.fitBounds(parks.map(p => [p.lat, p.lon]), { paddingTopLeft: [G, 80], paddingBottomRight: [G, 150] });
  faerben();
  setInterval(faerben, 60_000);
} catch (e) {
  console.error(e);
  feld.placeholder = 'Daten konnten nicht geladen werden';
}
