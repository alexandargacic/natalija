// Kartice izvora („Из дневника“) i bočna fioka sa celim zapisom.

import { el, $, javi, objavi } from './stanje.js';
import { uzmi } from './api.js';
import { ucitajRecnik, obelezi } from './recnik.js';

/** Kartica izvora — isečak papira sa datumom, mestom, stranom i odlomkom. */
export function karticaIzvora(i) {
  const strane = i.strana_od === i.strana_do ? `стр. ${i.strana_od}` : `стр. ${i.strana_od}–${i.strana_do}`;
  return el('article', { class: 'isecak' },
    el('div', { class: 'isecak-glava' },
      el('span', { class: 'isecak-datum' }, i.datum_tekst.replace(/\.$/, '')),
      el('span', { class: 'isecak-strana' }, strane)),
    el('p', { class: 'isecak-meta' },
      `${i.dan}, ${i.mesto} · по новом ${i.datum_greg_tekst.replace(/\.$/, '')}`,
      i.praznik ? [' · ', el('b', {}, i.praznik)] : null),
    el('blockquote', {}, `„${i.odlomak}“`),
    el('button', { type: 'button', class: 'dugme-tiho', onclick: () => otvoriZapis(i.id, i.odlomak) }, 'Прочитај цео запис'));
}

/** Desna kolona: izvori poslednjeg (ili izabranog) odgovora. */
export function prikaziIzvore(izvori, stanjeOdgovora = 'ima') {
  const lista = $('#izvori-lista');
  lista.textContent = '';
  if (stanjeOdgovora === 'pocetak') {
    lista.append(el('p', { class: 'izvori-prazno' }, 'Уз сваки одговор овде се појављују записи из дневника на којима је заснован: датум по старом и новом календару, место, страна издања и одломак.'));
    return;
  }
  if (!izvori || !izvori.length) {
    lista.append(el('p', { class: 'izvori-prazno' }, stanjeOdgovora === 'kustos'
      ? 'Овај одговор се не ослања на поједине записе из дневника, већ на пратећу грађу: податке о породици, појмовник, реч приређивача или историјски контекст.'
      : 'За овај одговор нема записа из дневника — о томе Наталија није писала, или питање излази из оквира дневника.'));
    return;
  }
  lista.append(el('p', { class: 'izvori-opis' }, izvori.length === 1 ? 'Одговор је заснован на овом запису.' : `Одговор је заснован на ова ${izvori.length} записа.`));
  for (const i of izvori) lista.append(karticaIzvora(i));
  lista.parentElement.scrollTop = 0;
}

// ---------- fioka ----------

let prethodniFokus = null;

function zatvoriFioku() {
  $('#fioka').hidden = true;
  $('#fioka-pozadina').hidden = true;
  document.removeEventListener('keydown', tasteriFioke);
  prethodniFokus?.focus?.();
  prethodniFokus = null;
}

function tasteriFioke(e) {
  if (e.key === 'Escape') {
    zatvoriFioku();
    return;
  }
  if (e.key !== 'Tab') return;
  const fokusni = [...$('#fioka').querySelectorAll('button:not(:disabled), [href], [tabindex="0"]')];
  if (!fokusni.length) return;
  const prvi = fokusni[0];
  const poslednji = fokusni.at(-1);
  if (e.shiftKey && (document.activeElement === prvi || document.activeElement === $('#fioka'))) {
    e.preventDefault();
    poslednji.focus();
  } else if (!e.shiftKey && document.activeElement === poslednji) {
    e.preventDefault();
    prvi.focus();
  }
}

/** Pasus sa istaknutim odlomkom (ako se odlomak nalazi u njemu) i podvučenim pojmovima iz rečnika. */
function pasus(tekst, istakni, vec) {
  const kljuc = istakni ? istakni.slice(0, 60) : '';
  const poz = kljuc ? tekst.indexOf(kljuc) : -1;
  if (poz === -1) return el('p', {}, obelezi(tekst, vec));
  const kraj = Math.min(tekst.length, poz + istakni.length);
  return el('p', {}, obelezi(tekst.slice(0, poz), vec), el('mark', {}, obelezi(tekst.slice(poz, kraj), vec)), obelezi(tekst.slice(kraj), vec));
}

export async function otvoriZapis(id, istakni = '') {
  const fioka = $('#fioka');
  if (fioka.hidden) prethodniFokus = document.activeElement;
  let z;
  try {
    [z] = await Promise.all([uzmi(`/api/zapis/${encodeURIComponent(id)}`), ucitajRecnik()]);
  } catch (e) {
    objavi(e.message);
    return;
  }
  const strane = z.strana_od === z.strana_do ? `стр. ${z.strana_od}` : `стр. ${z.strana_od}–${z.strana_do}`;
  const naslov = z.datum_do_tekst
    ? `${z.datum_tekst.replace(/\.$/, '')} – ${z.datum_do_tekst.replace(/\.$/, '')}`
    : z.datum_tekst.replace(/\.$/, '');
  fioka.textContent = '';
  fioka.append(
    el('div', { class: 'fioka-glava' },
      el('div', { class: 'fioka-red' },
        el('span', { class: 'fioka-oznaka' }, `Запис из дневника · ${z.mesto}`),
        el('button', { type: 'button', class: 'fioka-zatvori', 'aria-label': 'Затвори запис', onclick: zatvoriFioku }, '×')),
      el('h2', { id: 'fioka-naslov' }, naslov),
      el('p', { class: 'fioka-meta' },
        `${z.dan}${z.praznik ? ` · ${z.praznik}` : ''} · по новом календару ${z.datum_greg_tekst.replace(/\.$/, '')} · ${strane}`,
        z.napomena ? ` · ${z.napomena}` : null)),
    el('div', { class: 'fioka-telo', tabindex: '0' },
      (() => { const vec = new Set(); return z.tekst.split('\n').map((p) => pasus(p, istakni, vec)); })(),
      z.fusnote.length ? el('div', { class: 'fioka-fusnote' },
        el('h3', {}, 'Напомене приређивача'),
        el('ul', {}, z.fusnote.map((f) => el('li', {}, f)))) : null),
    el('div', { class: 'fioka-noge' },
      el('button', { type: 'button', class: 'dugme-tiho', disabled: !z.prethodni, onclick: () => otvoriZapis(z.prethodni) }, '‹ Претходни запис'),
      el('button', {
        type: 'button', class: 'dugme-tiho', onclick: () => {
          zatvoriFioku();
          javi('izaberi-dan', z.datum_jul);
        },
      }, 'Разговарај о овом дану'),
      el('button', { type: 'button', class: 'dugme-tiho', disabled: !z.sledeci, onclick: () => otvoriZapis(z.sledeci) }, 'Следећи запис ›')),
  );
  fioka.hidden = false;
  $('#fioka-pozadina').hidden = false;
  document.removeEventListener('keydown', tasteriFioke);
  document.addEventListener('keydown', tasteriFioke);
  fioka.focus();
  const oznaceno = fioka.querySelector('mark');
  if (oznaceno) oznaceno.scrollIntoView({ block: 'center' });
  else fioka.querySelector('.fioka-telo').scrollTop = 0;
}

$('#fioka-pozadina').addEventListener('click', zatvoriFioku);
