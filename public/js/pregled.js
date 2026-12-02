// Stranica /pregled: urednik čita pripremljene odgovore, ispravlja ih i označava kao pregledane.

import { el, $ } from './stanje.js';

const RE_NAVOD = /„([^„“]+)“/g;
let odgovori = [];
let filter = 'svi';
let izabran = null; // indeks u predlozi.json
let izmenjeno = false;
const zapisi = new Map(); // id → zapis (keš)

const imaGresku = (o) => o.provera.greske.length > 0;
const vidljiv = (o) => filter === 'svi' || (filter === 'da' && o.pregledano) || (filter === 'ne' && !o.pregledano) || (filter === 'greska' && imaGresku(o));

async function json(url, telo) {
  const r = await fetch(url, telo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(telo) });
  const podaci = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(podaci.greska || `Грешка ${r.status}`), { podaci });
  return podaci;
}

async function zapis(id) {
  if (!zapisi.has(id)) zapisi.set(id, await json(`/api/zapis/${encodeURIComponent(id)}`));
  return zapisi.get(id);
}

// ---------- lista i brojač ----------

function osveziSkor() {
  const da = odgovori.filter((o) => o.pregledano).length;
  const gr = odgovori.filter(imaGresku).length;
  const s = $('#skor');
  s.textContent = `Прегледано ${da} од ${odgovori.length}${gr ? ` · са грешком: ${gr}` : ''}`;
  s.append(el('progress', { max: String(odgovori.length), value: String(da), 'aria-hidden': 'true' }));
}

function osveziListu() {
  const l = $('#lista');
  l.textContent = '';
  for (const o of odgovori.filter(vidljiv)) {
    const status = imaGresku(o) ? 'greska' : o.pregledano ? 'ok' : '';
    l.append(el('li', {}, el('button', {
      type: 'button', 'aria-current': String(o.i === izabran), onclick: () => izaberi(o.i),
    },
    el('span', { class: `tacka ${status}`, title: status === 'greska' ? 'Неисправан навод' : status === 'ok' ? 'Прегледано' : 'Није прегледано' }),
    el('span', {}, o.pitanje, el('small', {}, `${o.rezim === 'kustos' ? 'Архивиста' : 'Наталија'}${o.pregledano ? ' · прегледано' : ''}`)))));
  }
  if (!l.children.length) l.append(el('li', { class: 'prazno' }, el('p', { style: 'padding:12px;color:var(--sek)' }, 'Нема одговора у овом приказу.')));
  osveziSkor();
}

// ---------- isticanje navoda u zapisima ----------

const uzorak = (t) => new RegExp(t.trim().split(/\s+/).map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g');

/** Pasus sa označenim navodima (žuto) i frazama iz „zapisi“ (plavo). */
function pasus(tekst, navodi, fraze) {
  const pogoci = [];
  for (const [lista, klasa] of [[navodi, ''], [fraze, 'fraza']]) {
    for (const n of lista) for (const m of tekst.matchAll(uzorak(n))) pogoci.push({ od: m.index, do: m.index + m[0].length, klasa });
  }
  pogoci.sort((a, b) => a.od - b.od);
  const p = el('p');
  let poz = 0;
  for (const g of pogoci) {
    if (g.od < poz) continue;
    p.append(tekst.slice(poz, g.od), el('mark', { class: g.klasa || null }, tekst.slice(g.od, g.do)));
    poz = g.do;
  }
  p.append(tekst.slice(poz));
  return p;
}

async function prikaziIzvore(o, tekstOdgovora) {
  const kutija = $('#izvori-pregled');
  if (!kutija) return;
  const navodi = [...tekstOdgovora.matchAll(RE_NAVOD)].map((m) => m[1]).filter((n) => n.split(/\s+/).length >= 3);
  const delovi = [];
  for (const id of o.izvori) {
    try {
      const z = await zapis(id);
      const fraze = o.zapisi.filter((r) => r.startsWith(id) && r.includes('~')).map((r) => r.split('~')[1]);
      const strane = z.strana_od === z.strana_do ? `стр. ${z.strana_od}` : `стр. ${z.strana_od}–${z.strana_do}`;
      delovi.push(el('article', { class: 'zapis-pregled' },
        el('h4', {}, `${z.datum_tekst.replace(/\.$/, '')}`, el('small', {}, `${z.mesto} · ${strane} · ${id}`)),
        z.tekst.split('\n').filter((p) => p.trim()).map((p) => pasus(p, navodi, fraze))));
    } catch (e) {
      delovi.push(el('p', { class: 'stanje-cuvanja greska' }, `Запис ${id}: ${e.message}`));
    }
  }
  if (izabran !== o.i) return; // u međuvremenu je izabran drugi odgovor
  kutija.textContent = '';
  kutija.append(el('h3', {}, `Наведени записи (${o.izvori.length}) — жуто: навод из одговора, плаво: проверена фраза`), ...delovi);
}

// ---------- urednik ----------

function prikaziProveru(provera) {
  const p = $('#provera');
  p.textContent = '';
  const ul = el('ul');
  for (const n of provera.navodi) ul.append(el('li', { class: n.nadjen ? 'ok' : 'ne' }, `„${n.navod}“`));
  for (const g of provera.greske.filter((g) => !g.startsWith('Навод'))) ul.append(el('li', { class: 'ne' }, g));
  p.append(el('p', {}, provera.greske.length
    ? el('strong', { style: 'color:var(--visnja)' }, `Проблема: ${provera.greske.length}`)
    : el('strong', { style: 'color:#4E7A4B' }, `Сви наводи (${provera.navodi.length}) стоје дословно у записима.`)), ul);
}

let tajmer = null;
function naKucanje() {
  izmenjeno = true;
  $('#stanje-cuvanja').textContent = 'Има несачуваних измена.';
  clearTimeout(tajmer);
  tajmer = setTimeout(async () => {
    const o = odgovori.find((x) => x.i === izabran);
    const tekst = $('#odgovor').value;
    try {
      prikaziProveru(await json(`/api/pregled/${o.i}/provera`, { odgovor: tekst }));
      prikaziIzvore(o, tekst);
    } catch { /* provera nije bitna dok se kuca */ }
  }, 400);
}

async function sacuvaj() {
  const o = odgovori.find((x) => x.i === izabran);
  const s = $('#stanje-cuvanja');
  s.classList.remove('greska');
  s.textContent = 'Чувам…';
  try {
    const novo = await json(`/api/pregled/${o.i}`, { odgovor: $('#odgovor').value, napomena: $('#napomena').value, pregledano: $('#pregledano').checked });
    Object.assign(o, novo);
    izmenjeno = false;
    s.textContent = `Сачувано у data/predlozi.json (${new Date().toLocaleTimeString('sr-RS', { hour: '2-digit', minute: '2-digit' })}).`;
    prikaziProveru(o.provera);
    osveziListu();
  } catch (e) {
    s.classList.add('greska');
    s.textContent = e.message;
    if (e.podaci?.provera) prikaziProveru(e.podaci.provera);
  }
}

function izaberi(i) {
  if (izmenjeno && i !== izabran && !confirm('Има несачуваних измена. Да ли да их одбаците?')) return;
  izabran = i;
  izmenjeno = false;
  const o = odgovori.find((x) => x.i === i);
  const u = $('#urednik');
  u.textContent = '';
  u.append(
    el('h2', {}, o.pitanje),
    el('div', { class: 'oznake' },
      el('span', { class: o.rezim === 'kustos' ? 'kustos' : null }, o.rezim === 'kustos' ? 'Архивиста' : 'Наталија'),
      o.tema ? el('span', {}, `тема: ${o.tema}`) : null,
      el('span', {}, `${o.odgovor.split(/\s+/).length} речи`)),
    el('label', { class: 'naslov', for: 'odgovor' }, 'Одговор'),
    el('textarea', { id: 'odgovor', lang: 'sr-Cyrl', spellcheck: 'false', oninput: naKucanje }, o.odgovor),
    el('div', { class: 'provera', id: 'provera' }),
    el('label', { class: 'naslov', for: 'napomena' }, 'Напомена (необавезно — за друге који прегледају)'),
    el('textarea', { id: 'napomena', oninput: () => { izmenjeno = true; $('#stanje-cuvanja').textContent = 'Има несачуваних измена.'; } }, o.napomena),
    el('div', { class: 'dugmad' },
      el('label', {}, el('input', { type: 'checkbox', id: 'pregledano', checked: o.pregledano, onchange: () => { izmenjeno = true; } }), 'Прегледано — одговор је тачан и може да се приказује'),
      el('button', { type: 'button', class: 'dugme-glavno', onclick: sacuvaj }, 'Сачувај'),
      el('span', { class: 'stanje-cuvanja', id: 'stanje-cuvanja', role: 'status' }, 'Ctrl+S чува.')),
    el('section', { class: 'izvori-pregled', id: 'izvori-pregled' }, el('p', {}, 'Учитавам записе…')),
  );
  prikaziProveru(o.provera);
  prikaziIzvore(o, o.odgovor);
  osveziListu();
}

// ---------- pokretanje ----------

for (const d of document.querySelectorAll('.filter button')) {
  d.addEventListener('click', () => {
    filter = d.dataset.filter;
    for (const x of document.querySelectorAll('.filter button')) x.setAttribute('aria-pressed', String(x === d));
    osveziListu();
  });
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && izabran !== null) {
    e.preventDefault();
    sacuvaj();
  }
});
window.addEventListener('beforeunload', (e) => { if (izmenjeno) e.preventDefault(); });

try {
  odgovori = (await json('/api/pregled')).odgovori;
  osveziListu();
  const prvi = odgovori.find((o) => !o.pregledano) || odgovori[0];
  if (prvi) izaberi(prvi.i);
} catch (e) {
  $('#urednik').textContent = `Одговори нису учитани: ${e.message}`;
}
