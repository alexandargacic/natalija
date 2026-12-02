// Objašnjenja u tekstu zapisa: reči iz pojmovnika i članovi porodice su podvučeni; klik (ili
// Enter) otvara mali oblačić sa objašnjenjem. Obeležava se samo prvo pojavljivanje svakog pojma
// u jednom zapisu, da tekst ostane čitljiv.

import { el } from './stanje.js';
import { uzmi } from './api.js';

let recnik = null; // Map: oblik → stavka
let ucitavanje = null;

const RE_REC = /\p{L}+/gu;
// oblici koji u tekstu češće znače nešto drugo („ока“ = oka, ali i „ока“ od „око“; „хвата“ = glagol;
// „њихов“ = „њихов датум“, ali najčešće samo „njihov“) — za pretragu su korisni, za objašnjenje nisu
const NE_OBELEZAVAJ = new Set(['ока', 'оке', 'оку', 'хвата', 'хвати', 'њихов', 'к']);

/** Učitava rečnik jednom; dok se ne učita, tekst se prikazuje bez obeležavanja. */
export function ucitajRecnik() {
  if (!ucitavanje) {
    ucitavanje = uzmi('/api/recnik').then((r) => {
      const m = new Map();
      // porodica: tačan oblik (velika slova), da „нада“ (nada) ne bi bila Nada
      for (const o of r.porodica) {
        for (const f of o.oblici) if (!/\s/.test(f)) m.set(f, { vrsta: 'osoba', kljuc: o.puno_ime, ...o });
      }
      // pojmovnik: bez obzira na veličinu slova
      for (const p of r.pojmovnik) {
        if (/\s/.test(p.rec)) continue; // pojam od više reči (npr. „стари и нови календар“) nije reč iz teksta
        for (const f of new Set([p.rec, ...p.oblici])) {
          if (!/\s/.test(f) && !NE_OBELEZAVAJ.has(f.toLowerCase())) m.set('~' + f.toLowerCase(), { vrsta: 'pojam', kljuc: p.rec, ...p });
        }
      }
      recnik = m;
      return m;
    }).catch(() => null);
  }
  return ucitavanje;
}

const nadji = (rec) => recnik && (recnik.get(rec) || recnik.get('~' + rec.toLowerCase()));

// Isto ime nosi i neko drugi: „Николе Пашића“, „Св. Никола“, „краљ Никола“, „Наде Трифуновић“,
// „малог Драгана“, „Лаза Надин“. Takvo pojavljivanje se ne obeležava kao član porodice.
const TITULE = new Set(['св', 'свети', 'светог', 'светом', 'светога', 'краљ', 'краља', 'краљу', 'краљем', 'цар', 'цара', 'кнез', 'кнеза',
  'принц', 'г', 'гђа', 'гђе', 'гђи', 'гђу', 'госп', 'господин', 'господина', 'госпођа', 'госпође', 'чика', 'ујка', 'тетка', 'бата',
  'поп', 'попа', 'доктор', 'др', 'мали', 'малог', 'малом', 'мала', 'мале', 'малу', 'новинар', 'економ', 'пуковник', 'мајор', 'капетан']);
const PORODICNO_PREZIME = /^(бајалов|аранђелов)/i;
const jeClan = (rec) => recnik && recnik.get(rec)?.vrsta === 'osoba';

function nekoDrugi(tekst, od, doo) {
  const ispred = tekst.slice(0, od).match(/(\p{L}+)(\.?)\s*$/u);
  if (ispred) {
    const r = ispred[1];
    if (TITULE.has(r.toLowerCase())) return true;
    // tuđe ime ili prisvojni pridev velikim slovom neposredno ispred („Лаза Надин“, „Љупчетова мама“),
    // osim kad je ispred kraj rečenice ili drugi član porodice
    if (!ispred[2] && /^\p{Lu}/u.test(r) && !jeClan(r) && !PORODICNO_PREZIME.test(r) && tekst.slice(0, od).trim().length > r.length) {
      const preIspred = tekst.slice(0, od - ispred[0].length).trimEnd();
      if (preIspred && !/[.!?…:„“"]$/.test(preIspred)) return true;
    }
  }
  // prezime iza imena koje nije porodično („Николе Пашића“, „Наде Трифуновић“)
  const iza = tekst.slice(doo).match(/^\s+(\p{Lu}\p{L}*)/u);
  if (iza && !PORODICNO_PREZIME.test(iza[1]) && !jeClan(iza[1])) return true;
  return false;
}

/**
 * Tekst kao niz čvorova, sa dugmićima za pojmove. `vec` je skup već obeleženih pojmova u tom zapisu.
 * @param {string} tekst
 * @param {Set<string>} vec
 */
export function obelezi(tekst, vec) {
  if (!recnik) return [tekst];
  const delovi = [];
  let poz = 0;
  for (const m of tekst.matchAll(RE_REC)) {
    const s = nadji(m[0]);
    if (!s || vec.has(s.kljuc)) continue;
    if (s.vrsta === 'osoba' && nekoDrugi(tekst, m.index, m.index + m[0].length)) continue;
    vec.add(s.kljuc);
    delovi.push(tekst.slice(poz, m.index), dugme(m[0], s));
    poz = m.index + m[0].length;
  }
  delovi.push(tekst.slice(poz));
  return delovi.filter((d) => d !== '');
}

// ---------- oblačić ----------

let otvoren = null; // dugme čiji je oblačić otvoren
const oblacic = el('div', { class: 'objasnjenje', id: 'objasnjenje', role: 'tooltip', hidden: true });
document.body.append(oblacic);

function sadrzaj(s) {
  if (s.vrsta === 'osoba') {
    const srodstvo = s.srodstvo === 'мајка' ? 'Наталијина мајка' : `Наталијин${['ћерка', 'сестра', 'снаја'].includes(s.srodstvo) ? 'а' : ''} ${s.srodstvo}`;
    return [
      el('strong', {}, s.puno_ime, s.godine ? ` (${s.godine})` : ''),
      el('span', { class: 'objasnjenje-vrsta' }, srodstvo),
      el('p', {}, s.opis),
    ];
  }
  return [
    el('strong', {}, s.rec),
    el('span', { class: 'objasnjenje-vrsta' }, /приређ/.test(s.izvor) ? 'објашњење приређивача' : 'објашњење (контекст)'),
    el('p', {}, s.znacenje),
  ];
}

function zatvori() {
  if (!otvoren) return;
  otvoren.setAttribute('aria-expanded', 'false');
  otvoren = null;
  oblacic.hidden = true;
}

function otvori(dugmeEl, s) {
  if (otvoren === dugmeEl) {
    zatvori();
    return;
  }
  zatvori();
  oblacic.textContent = '';
  oblacic.append(...sadrzaj(s));
  oblacic.hidden = false;
  const r = dugmeEl.getBoundingClientRect();
  const sirina = Math.min(340, window.innerWidth - 24);
  oblacic.style.width = `${sirina}px`;
  oblacic.style.left = `${Math.max(12, Math.min(r.left, window.innerWidth - sirina - 12))}px`;
  const visina = oblacic.offsetHeight;
  const dole = r.bottom + 8 + visina < window.innerHeight;
  oblacic.style.top = `${dole ? r.bottom + 8 : Math.max(8, r.top - visina - 8)}px`;
  dugmeEl.setAttribute('aria-expanded', 'true');
  otvoren = dugmeEl;
}

function dugme(tekst, s) {
  // <span role="button">, a ne <button>: dugme je u Chrome-u uvek inline-block, pa bi se zarez
  // posle reči prelamao u novi red
  const d = el('span', {
    role: 'button', tabindex: '0', class: `pojam pojam-${s.vrsta}`, 'aria-expanded': 'false', 'aria-controls': 'objasnjenje',
    title: s.vrsta === 'osoba' ? s.puno_ime : s.rec,
  }, tekst);
  d.addEventListener('click', (e) => {
    e.stopPropagation();
    otvori(d, s);
  });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      otvori(d, s);
    }
  });
  return d;
}

document.addEventListener('click', (e) => { if (otvoren && !oblacic.contains(e.target)) zatvori(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && otvoren) {
    const d = otvoren;
    zatvori();
    d.focus();
    e.stopPropagation();
  }
}, true);
document.addEventListener('scroll', zatvori, true);
window.addEventListener('resize', zatvori);
