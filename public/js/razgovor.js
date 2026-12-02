// Razgovor kao stranice dnevnika: pitanje kao beleška na margini, odgovor velikim serifom,
// tekst se „upija“ reč po reč. Svaki režim ima svoju nit (istorija se ne meša).

import { stanje, el, $, javi, objavi, formatPecat } from './stanje.js';
import { razgovor as tokRazgovora, posalji, GreskaApi } from './api.js';
import { karticaIzvora, prikaziIzvore, otvoriZapis } from './izvori.js';

/** @type {Map<string, {lista: HTMLOListElement, poruke: {uloga: string, tekst: string}[], izvori: object[]|null}>} */
const niti = new Map();
let prekid = null;

export function kljucNiti() {
  if (stanje.rezim === 'dan') return `dan:${stanje.datum}`;
  if (stanje.rezim === 'kustos') return 'kustos';
  return 'razgovor';
}

function nit() {
  const k = kljucNiti();
  if (!niti.has(k)) niti.set(k, { lista: el('ol', { class: 'poruke', 'aria-label': 'Разговор' }), poruke: [], izvori: null });
  return niti.get(k);
}

export function nitJePrazna() {
  return nit().poruke.length === 0 && !nit().lista.children.length;
}

/** Prikazuje nit trenutnog režima (zamenjuje listu poruka u toku). */
export function prikaziNit() {
  prekid?.abort();
  const n = nit();
  const stara = $('#tok .poruke');
  if (stara !== n.lista) stara.replaceWith(n.lista);
  n.lista.id = 'poruke';
  prikaziIzvore(n.izvori, n.izvori === null ? 'pocetak' : stanje.rezim === 'kustos' ? 'kustos' : 'ima');
  javi('nit-promenjena');
  if (n.lista.children.length) skrolujNaDno(true);
  else $('#tok').scrollTop = 0;
}

function priDnu() {
  const t = $('#tok');
  return t.scrollHeight - t.scrollTop - t.clientHeight < 120;
}

function skrolujNaDno(odmah = false) {
  const t = $('#tok');
  const blago = !odmah && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  t.scrollTo({ top: t.scrollHeight, behavior: blago ? 'smooth' : 'auto' });
}

function pismoTeksta(tekst) {
  const c = (tekst.match(/[Ѐ-ӿ]/g) || []).length;
  const l = (tekst.match(/[A-Za-zčćžšđČĆŽŠĐ]/g) || []).length;
  return c >= l ? 'sr-Cyrl' : 'sr-Latn';
}

function pecat(izvor) {
  return el('button', {
    type: 'button', class: 'pecat', title: 'Отвори запис на који се одговор највише ослања',
    onclick: () => otvoriZapis(izvor.id, izvor.odlomak),
  }, formatPecat(izvor.datum_jul), el('span', {}, izvor.mesto));
}

function dugmadOcene(podaci) {
  const hvala = el('span', { class: 'ocena-hvala' });
  const oceni = (dugme, ocena) => async () => {
    if (dugme.closest('.odgovor-podnozje').dataset.ocenjeno) return;
    dugme.closest('.odgovor-podnozje').dataset.ocenjeno = '1';
    dugme.setAttribute('aria-pressed', 'true');
    try {
      await posalji('/api/feedback', { ocena, ...podaci() });
      hvala.textContent = 'Хвала — забележено.';
    } catch {
      hvala.textContent = 'Оцена није сачувана.';
    }
  };
  const gore = el('button', { type: 'button', class: 'ocena', 'aria-label': 'Добар одговор', 'aria-pressed': 'false' }, '👍');
  const dole = el('button', { type: 'button', class: 'ocena', 'aria-label': 'Лош одговор', 'aria-pressed': 'false' }, '👎');
  gore.addEventListener('click', oceni(gore, 'gore'));
  dole.addEventListener('click', oceni(dole, 'dole'));
  return el('div', { class: 'odgovor-podnozje' }, gore, dole, hvala);
}

/** Postavlja pitanje u trenutnoj niti i prikazuje odgovor koji pristiže. */
export async function pitaj(pitanje) {
  pitanje = pitanje.trim();
  if (!pitanje || stanje.zauzeto) return;
  if (stanje.rezim === 'dan' && !stanje.datum) return;
  stanje.zauzeto = true;
  javi('zauzeto', true);

  const n = nit();
  const rezim = stanje.rezim;
  const kustos = rezim === 'kustos';
  const istorija = n.poruke.slice(-6);
  const telo = {
    pitanje, rezim, istorija,
    datum: rezim === 'dan' ? stanje.datum : null,
    tema: rezim === 'teme' && stanje.tema ? stanje.tema.id : null,
    provajder: stanje.postavka.provajderIzbor || undefined,
  };

  const tekstEl = el('div', { class: 'odgovor-tekst', 'data-original': true },
    el('p', {}, el('span', { class: 'pise', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'))));
  const portret = !kustos && stanje.postavka && stanje.postavka.portret;
  const glava = el('div', { class: 'odgovor-glava' },
    portret ? el('img', { class: 'avatar', src: portret, alt: '', width: '28', height: '28', decoding: 'async' }) : null,
    el('span', { class: 'oznaka-glasa' }, kustos ? 'Архивиста' : 'Наталија'));
  const odgovorEl = el('li', { class: 'poruka-odgovor', 'data-rezim-poruke': rezim }, glava, tekstEl);
  n.lista.append(
    el('li', { class: 'poruka-pitanje' }, el('p', { 'data-original': true }, pitanje)),
    odgovorEl);
  javi('nit-promenjena');
  skrolujNaDno();

  let pasus = tekstEl.firstElementChild;
  let pocelo = false;
  let ceoTekst = '';
  let izvori = [];
  const bezAnimacije = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const dodaj = (deo) => {
    const drzi = priDnu();
    if (!pocelo) {
      pocelo = true;
      pasus.textContent = '';
    }
    ceoTekst += deo;
    const delovi = deo.split(/\n+/);
    delovi.forEach((d, i) => {
      if (i > 0 && pasus.textContent.trim()) {
        pasus = el('p');
        tekstEl.append(pasus);
      }
      if (!d) return;
      if (bezAnimacije) pasus.append(d);
      else pasus.append(el('span', { class: 'rec' }, d));
    });
    if (drzi) skrolujNaDno(true);
  };

  const zavrsi = (kraj) => {
    const konacno = (kraj?.tekst || ceoTekst).trim();
    // posle animacije: čist tekst po pasusima (lakši DOM, pravilno čitanje naglas)
    tekstEl.textContent = '';
    for (const p of konacno.split(/\n+/)) if (p.trim()) tekstEl.append(el('p', {}, p.trim()));
    tekstEl.lang = pismoTeksta(konacno);
    n.poruke.push({ uloga: 'posetilac', tekst: pitanje }, { uloga: 'natalija', tekst: konacno });
    n.izvori = izvori;
    if (izvori.length) {
      glava.prepend(pecat(izvori[0]));
      odgovorEl.append(el('details', { class: 'izvori-uz-odgovor' },
        el('summary', {}, `Из дневника (${izvori.length})`),
        izvori.map(karticaIzvora)));
    }
    odgovorEl.append(dugmadOcene(() => ({
      rezim, datum: telo.datum, pitanje, odgovor: konacno, izvori: izvori.map((i) => i.id),
    })));
    prikaziIzvore(izvori, kustos ? 'kustos' : 'ima');
    javi('odgovor-gotov', { predlozi: kraj?.predlozi || [], tema: kraj?.tema || null, rezim });
    objavi(`${kustos ? 'Архивиста' : 'Наталија'}: ${konacno}`);
  };

  const greska = (poruka, detalj) => {
    tekstEl.replaceWith(el('div', { class: 'odgovor-greska', role: 'alert' },
      poruka,
      detalj ? el('small', {}, detalj) : null,
      el('button', {
        type: 'button', class: 'dugme-tiho', onclick: () => {
          odgovorEl.previousElementSibling?.remove();
          odgovorEl.remove();
          pitaj(pitanje);
        },
      }, 'Покушај поново')));
    objavi(poruka);
  };

  prekid = new AbortController();
  let gotovo = false;
  try {
    await tokRazgovora(telo, {
      meta: (d) => {
        // gotov odgovor (unapred napisan za ponuđeno pitanje) je jasno označen
        if (d.provajder === 'gotov') glava.append(el('span', { class: 'oznaka-gotov', title: 'Овај одговор је унапред написан на основу проверених записа из дневника' }, 'припремљен одговор'));
      },
      // odgovor pravog modela je prošao automatsku proveru (ili je zamenjen odlomkom iz dnevnika)
      provera: (d) => {
        if (d.status === 'zamenjeno') glava.append(el('span', { class: 'oznaka-gotov', title: 'Одговор модела није прошао проверу, па се уместо њега приказује одломак из дневника' }, 'одломак из дневника'));
        else glava.append(el('span', { class: 'oznaka-gotov oznaka-provereno', title: 'Сви наводи, бројеви, датуми и имена у одговору аутоматски су проверени у записима из дневника' }, 'проверено у дневнику'));
      },
      token: (d) => dodaj(d.t),
      izvori: (d) => { izvori = d.izvori; },
      kraj: (d) => { gotovo = true; zavrsi(d); },
      greska: (d) => { gotovo = true; greska(d.poruka, d.detalj); },
    }, prekid.signal);
    if (!gotovo) (pocelo ? zavrsi(null) : greska('Мастило је нестало — покушајте поново за тренутак.'));
  } catch (e) {
    if (e.name === 'AbortError') {
      odgovorEl.previousElementSibling?.remove();
      odgovorEl.remove();
    } else {
      greska(e instanceof GreskaApi ? e.message : 'Веза са сервером је прекинута — покушајте поново за тренутак.');
    }
  } finally {
    stanje.zauzeto = false;
    javi('zauzeto', false);
    javi('nit-promenjena');
  }
}
