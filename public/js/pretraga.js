// Pretraga celog dnevnika i „На данашњи дан“ (početni ekran i ekran izbora dana).

import { el, javi, objavi } from './stanje.js';
import { uzmi } from './api.js';
import { obelezi } from './recnik.js';

let poslednja = null; // {q, odgovor} — ostaje kad se posetilac vrati sa izabranog dana
let danasnji = null;  // keš odgovora /api/na-danasnji-dan
const MESECI_GEN = ['јануара', 'фебруара', 'марта', 'априла', 'маја', 'јуна', 'јула', 'августа', 'септембра', 'октобра', 'новембра', 'децембра'];

const izraz = (reci) => new RegExp(`(?<!\\p{L})(?:${reci.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\p{L}*`, 'giu');

/**
 * Tekst sa označenim traženim rečima (<mark>) i podvučenim pojmovima iz rečnika.
 * @param {string} tekst  @param {string[]|null} reci  @param {Set<string>} vec
 */
export function oznaciTrazeno(tekst, reci, vec) {
  if (!reci || !reci.length) return obelezi(tekst, vec);
  const delovi = [];
  let poz = 0;
  for (const m of tekst.matchAll(izraz(reci))) {
    delovi.push(...obelezi(tekst.slice(poz, m.index), vec), el('mark', { class: 'trazeno' }, m[0]));
    poz = m.index + m[0].length;
  }
  delovi.push(...obelezi(tekst.slice(poz), vec));
  return delovi;
}

function isecak(tekst, reci) {
  const p = el('p', { class: 'pogodak-isecak' });
  let poz = 0;
  for (const m of tekst.matchAll(izraz(reci))) {
    p.append(tekst.slice(poz, m.index), el('mark', {}, m[0]));
    poz = m.index + m[0].length;
  }
  p.append(tekst.slice(poz));
  return p;
}

const otvoriDan = (iso, reci = null) => javi('izaberi-dan', { iso, reci });

// ---------- pretraga ----------

function prikaziRezultate(kutija, d) {
  kutija.textContent = '';
  if (!d.reci.length) return;
  const reci = d.reci;
  kutija.append(el('p', { class: 'pretraga-skor', role: 'status' }, d.ukupno
    ? `„${d.upit}“ — у ${d.ukupno} ${d.ukupno % 10 === 1 && d.ukupno % 100 !== 11 ? 'запису' : 'записа'}${d.ukupno > d.rezultati.length ? ` (приказано првих ${d.rezultati.length})` : ''}`
    : `„${d.upit}“ — нема у дневнику.`));
  if (d.takodje && d.takodje.length) {
    kutija.append(el('p', { class: 'pretraga-takodje' }, 'Наталија пише и: ',
      d.takodje.map((r) => el('button', { type: 'button', class: 'cip', onclick: () => trazi(r, kutija) }, r))));
  }
  kutija.append(el('ol', { class: 'pogoci' }, d.rezultati.map((r) => el('li', {},
    el('button', { type: 'button', class: 'pogodak', onclick: () => otvoriDan(r.datum_jul, reci) },
      el('span', { class: 'pogodak-glava' },
        el('strong', {}, r.datum_tekst.replace(/\.$/, '')),
        ` · ${r.mesto}${r.praznik ? ` · ${r.praznik}` : ''}`,
        r.broj > 1 ? el('small', {}, ` · ${r.broj} пута`) : null),
      isecak(r.isecak, reci))))));
}

async function trazi(q, kutija) {
  const polje = document.getElementById('pretraga-polje');
  if (polje && polje.value !== q) polje.value = q; // i kad se traži klikom na predloženu reč
  const upit = q.trim();
  if (!upit) {
    kutija.textContent = '';
    poslednja = null;
    return;
  }
  try {
    const d = await uzmi(`/api/pretraga?q=${encodeURIComponent(upit)}`);
    poslednja = { q: upit, odgovor: d };
    prikaziRezultate(kutija, d);
    objavi(d.ukupno ? `Нађено у ${d.ukupno} записа.` : 'Нема резултата.');
  } catch (e) {
    kutija.textContent = '';
    kutija.append(el('p', { class: 'odgovor-greska', role: 'alert' }, e.message));
  }
}

/** Polje za pretragu sa rezultatima (ekran izbora dana). */
export function sekcijaPretrage() {
  const kutija = el('div', { class: 'rezultati-pretrage', 'aria-live': 'polite' });
  const polje = el('input', {
    type: 'search', id: 'pretraga-polje', name: 'q', maxlength: '120', autocomplete: 'off',
    placeholder: 'нпр. брашно, Ројка, аероплан, Божић…', 'aria-label': 'Реч или израз из дневника',
  });
  const forma = el('form', { class: 'pretraga', role: 'search', onsubmit: (e) => { e.preventDefault(); trazi(polje.value, kutija); } },
    polje, el('button', { type: 'submit', class: 'dugme-glavno' }, 'Тражи'));
  if (poslednja) {
    polje.value = poslednja.q;
    prikaziRezultate(kutija, poslednja.odgovor);
  }
  return [
    el('h3', {}, 'Претражите дневник'),
    forma,
    el('p', { class: 'pretraga-pomoc' }, 'Налази записе у којима стоје све тражене речи (и њихови облици: „хлеб“ налази и „хлеба“). Може и латиницом.'),
    kutija,
  ];
}

// ---------- „На данашњи дан“ ----------

/** Zapisi pisani na današnji dan po novom kalendaru, pre 107–111 godina. Prazno ako ih nema. */
export function sekcijaDanasnji() {
  const s = el('section', { class: 'danasnji', 'aria-labelledby': 'danasnji-naslov', hidden: true });
  const sad = new Date();
  const mmdd = `${String(sad.getMonth() + 1).padStart(2, '0')}-${String(sad.getDate()).padStart(2, '0')}`;
  const popuni = (d) => {
    if (!d.zapisi.length) return;
    s.append(
      el('h3', { id: 'danasnji-naslov' }, 'На данашњи дан'),
      el('p', { class: 'danasnji-uvod' }, `Шта је Наталија записала ${sad.getDate()}. ${MESECI_GEN[sad.getMonth()]} по данашњем (новом) календару — она је тај дан бележила по старом, 13 дана раније.`),
      el('div', { class: 'danasnji-lista' }, d.zapisi.map((z) =>
        el('button', { type: 'button', class: 'kartica-pitanje kartica-danasnji', onclick: () => otvoriDan(z.datum_jul) },
          el('span', { class: 'danasnji-godina' }, `${z.godina} · пре ${sad.getFullYear() - z.godina} година`),
          el('strong', {}, `${z.datum_tekst.replace(/\.$/, '')} по старом · ${z.mesto}`),
          el('small', {}, z.isecak)))),
    );
    s.hidden = false;
  };
  if (danasnji && danasnji.mmdd === mmdd) popuni(danasnji);
  else {
    uzmi(`/api/na-danasnji-dan?mmdd=${mmdd}`).then((d) => {
      danasnji = d;
      popuni(d);
    }).catch(() => { /* bez ovog dela početni ekran radi i dalje */ });
  }
  return s;
}
