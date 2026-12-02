// Zajedničko stanje, mali DOM pomoćnik i formatiranje datuma.

export const stanje = {
  rezim: 'razgovor', // razgovor | dan | teme | kustos
  datum: null,       // izabrani dan (ISO, stari kalendar) u režimu „Један дан“
  trazeno: null,     // reči iz pretrage koje se ističu u zapisu izabranog dana
  danInfo: null,     // odgovor /api/dan/:datum
  tema: null,        // izabrana tema {id, naziv, …}
  biraTemu: false,   // prikazana mreža tema preko razgovora
  kalendar: null,
  teme: [],
  postavka: {},
  zauzeto: false,
};

export const PRVI_DAN = '1915-10-21';
export const POSLEDNJI_DAN = '1918-10-19';

export const MESECI = ['јануар', 'фебруар', 'март', 'април', 'мај', 'јун', 'јул', 'август', 'септембар', 'октобар', 'новембар', 'децембар'];
export const MESECI_KRATKO = ['јан', 'феб', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'нов', 'дец'];
const RIMSKI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** '1917-03-14' → '14. март 1917' */
export function formatDatum(iso) {
  const [g, m, d] = iso.split('-').map(Number);
  return `${d}. ${MESECI[m - 1]} ${g}`;
}

/** '1917-03-14' → '14. III 1917' (za pečat) */
export function formatPecat(iso) {
  const [g, m, d] = iso.split('-').map(Number);
  return `${d}. ${RIMSKI[m - 1]} ${g}`;
}

export function pomeriDan(iso, n) {
  const d = new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  return d < PRVI_DAN ? PRVI_DAN : d > POSLEDNJI_DAN ? POSLEDNJI_DAN : d;
}

/** el('button', {class: 'x', onclick: f, 'aria-label': '…'}, 'tekst', dete…) */
export function el(oznaka, atributi = {}, ...deca) {
  const e = document.createElement(oznaka);
  for (const [k, v] of Object.entries(atributi || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const d of deca.flat()) {
    if (d === null || d === undefined || d === false) continue;
    e.append(d.nodeType ? d : document.createTextNode(String(d)));
  }
  return e;
}

export const $ = (selektor, koren = document) => koren.querySelector(selektor);

const slusaoci = new Map();
export function na(dogadjaj, f) {
  if (!slusaoci.has(dogadjaj)) slusaoci.set(dogadjaj, []);
  slusaoci.get(dogadjaj).push(f);
}
export function javi(dogadjaj, podaci) {
  for (const f of slusaoci.get(dogadjaj) || []) f(podaci);
}

/** Objava za čitače ekrana (aria-live). */
export function objavi(tekst) {
  const o = $('#objava');
  o.textContent = '';
  requestAnimationFrame(() => { o.textContent = tekst; });
}
