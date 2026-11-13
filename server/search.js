// Pretraga dnevnika: MiniSearch nad odlomcima (chunks.json).
// Upit se uvek svodi na ćirilicu; proširuje se nadimcima (Предраг → Драган) i rečima teme.
// CLI proba:  npm run search -- "питање" [--do=1916-01-20] [--tema=hrana] [--dan=1915-10-22]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import MiniSearch from 'minisearch';
import { latUCir, imaLatinicu, jeEngleski } from './translit.js';

const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(KOREN, 'data');
const ucitaj = (ime) => JSON.parse(fs.readFileSync(path.join(DATA, ime), 'utf8'));

export const zapisi = ucitaj('entries.json');
export const odlomci = ucitaj('chunks.json');
export const teme = ucitaj('teme.json');
export const porodica = ucitaj('porodica.json');
export const dogadjaji = ucitaj('dogadjaji.json');
export const zapisPoId = new Map(zapisi.map((z) => [z.id, z]));
const odlomakPoId = new Map(odlomci.map((o) => [o.id, o]));

const MESECI = ['јануар', 'фебруар', 'март', 'април', 'мај', 'јун', 'јул', 'август', 'септембар', 'октобар', 'новембар', 'децембар'];
const MESEC_PREF = ['јан', 'феб', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'нов', 'дец'];

const STOP = new Set(`и у је да се на су за са од не што као а али или ни па те то та ти ми ви он она оно они оне
 сам си смо сте би бих био била било били биле ће ћу ћеш ћемо ћете ли по из до при о ка к код над под пред без кроз
 ово овај ова тај тог том тим тих ту ове ови овом мој моја моје твој ваш ваша ваше вам вас нас нам им их га му јој ју је
 како шта што где кад када зашто који која које којем коју чији колико да ли јесте јесам нисам није нису још већ само
 врло веома тако онда сад сада тада има имали имате може можете реците рећи кажите ми опишите шта мислите мислили
 током време тих ваш ваше свој своје своја себе се све сви сва свега нешто неко један једна једно`.split(/\s+/));

const NASTAVCI = ['овима', 'евима', 'ијама', 'има', 'ама', 'ога', 'ему', 'ому', 'ем', 'ом', 'ог', 'ој', 'их', 'им', 'ју', 'а', 'е', 'и', 'о', 'у'];

/** Lako svođenje reči na osnovu (skida padežni nastavak; osnova ostaje bar 3 slova). */
export function osnova(rec) {
  for (const n of NASTAVCI) {
    if (rec.length - n.length >= 3 && rec.endsWith(n)) return rec.slice(0, -n.length);
  }
  return rec;
}

function tokeni(tekst) {
  return tekst.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function obradiTermin(t) {
  t = t.toLowerCase();
  if (STOP.has(t) || t.length < 2) return null;
  if (imaLatinicu(t)) return t; // strane reči u dnevniku (belegt, hilfe…) ostaju kakve jesu
  return osnova(t);
}

function datumTekst(z) {
  const [g, m, d] = z.datum_jul.split('-').map(Number);
  const mes = MESECI[m - 1];
  return `${d} ${mes} ${m === 10 ? 'октомбар' : ''} ${g} ${z.dan || ''} ${z.praznik || ''}`;
}

const imenaTema = new Map(teme.map((t) => [t.id, t.naziv]));

const indeks = new MiniSearch({
  fields: ['tekst', 'osobe', 'teme', 'mesto', 'datum'],
  storeFields: ['entry_id'],
  tokenize: tokeni,
  processTerm: obradiTermin,
  searchOptions: {
    boost: { tekst: 1, osobe: 1.5, teme: 1.2, mesto: 1.5, datum: 2 },
    fuzzy: (t) => (t.length >= 5 ? 0.2 : false),
    prefix: (t) => t.length >= 4,
    combineWith: 'OR',
  },
});
indeks.addAll(odlomci.map((o) => ({
  id: o.id,
  entry_id: o.entry_id,
  tekst: o.tekst,
  osobe: o.osobe.join(' '),
  teme: o.teme.map((t) => imenaTema.get(t) || '').join(' '),
  mesto: o.mesto || '',
  datum: datumTekst(zapisPoId.get(o.entry_id)),
})));

// proširenje upita: puno ime / srodstvo → oblik iz dnevnika
const PROSIRENJA = new Map();
for (const o of porodica.osobe) {
  for (const u of [...(o.upit || []), o.puno_ime.split(' ')[0]]) {
    const k = osnova(u.toLowerCase());
    if (k !== osnova(o.ime.toLowerCase())) PROSIRENJA.set(k, o.ime);
  }
}

/** Teme koje upit pominje (po okidačima iz teme.json; `en` za engleske upite). */
export function prepoznajTeme(upitCir, upitIzvorni = '') {
  const mali = ' ' + upitCir.toLowerCase();
  const en = ' ' + upitIzvorni.toLowerCase() + ' ';
  return teme.filter((t) =>
    (t.okidaci || []).some((o) => mali.includes(' ' + o) || mali.includes('„' + o)) ||
    (jeEngleski(upitIzvorni) && (t.en || []).some((o) => new RegExp(`\\b${o}`, 'i').test(en))));
}

/** Ključni događaji (dogadjaji.json) koje upit pominje: svaka grupa iz „sve“ mora imati bar jedan pogodak. */
export function prepoznajDogadjaje(upitCir) {
  const mali = ' ' + upitCir.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
  return dogadjaji.filter((d) => d.sve.every((grupa) => grupa.some((o) => mali.includes(' ' + o))));
}

/** Godina / mesec / dan koje upit pominje („у марту 1917“, „22. октобра 1915“). */
export function prepoznajDatum(upitCir) {
  const mali = upitCir.toLowerCase();
  const god = (mali.match(/\b(191[5-8])\b/) || [])[1];
  let mes = null;
  for (const rec of tokeni(mali)) {
    const i = MESEC_PREF.findIndex((p) => rec.startsWith(p) && rec.length >= 3 && /^(јануар|фебруар|март|април|мај|јун|јул|август|септемб|октоб|октомб|новемб|децемб)/.test(rec));
    if (i >= 0) { mes = i + 1; break; }
  }
  const dan = (mali.match(/\b(\d{1,2})\.\s*(?=\p{L})/u) || [])[1];
  if (!god && !mes) return null;
  return { god: god ? Number(god) : null, mes, dan: mes && dan ? Number(dan) : null };
}

function uDatumu(z, d) {
  const [g, m, dan] = z.datum_jul.split('-').map(Number);
  return (!d.god || d.god === g) && (!d.mes || d.mes === m) && (!d.dan || d.dan === dan);
}

/**
 * Glavna pretraga.
 * @param {string} upit
 * @param {{doDatuma?: string, tema?: string, dan?: string, n?: number}} opcije
 *   doDatuma – horizont (datum_jul <= doDatuma); tema – id teme; dan – zapis tog dana ide prvi
 * @returns {{odlomci: object[], teme: string[], upitCir: string}}
 */
export function trazi(upit, opcije = {}) {
  const { doDatuma = null, tema = null, dan = null, n = 6 } = opcije;
  const upitCir = imaLatinicu(upit) && !jeEngleski(upit) ? latUCir(upit) : upit;
  const temeUpita = prepoznajTeme(upitCir, upit);
  const datum = prepoznajDatum(upitCir);

  const dodatno = [];
  for (const t of tokeni(upitCir)) {
    const p = PROSIRENJA.get(osnova(t));
    if (p) dodatno.push(p);
  }
  const jezgro = temeUpita.flatMap((t) => t.jezgro || []);
  const periodi = temeUpita.filter((t) => t.period).map((t) => t.period);

  const filter = (r) => {
    const z = zapisPoId.get(r.entry_id);
    if (doDatuma && z.datum_jul > doDatuma) return false;
    if (tema && !odlomakPoId.get(r.id).teme.includes(tema) && !z.teme.includes(tema)) return false;
    return true;
  };
  const boostDocument = (id, _term, stored) => {
    const z = zapisPoId.get(stored.entry_id);
    const o = odlomakPoId.get(id);
    let b = 1;
    if (temeUpita.some((t) => o.teme.includes(t.id))) b *= 2;
    if (datum && uDatumu(z, datum)) b *= datum.dan ? 6 : datum.mes ? 3 : 1.8;
    if (periodi.some(([od, doo]) => z.datum_jul >= od && z.datum_jul <= doo)) b *= 2;
    return b;
  };

  const sabrano = new Map();
  const dodaj = (rez, tezina) => {
    for (const r of rez) sabrano.set(r.id, (sabrano.get(r.id) || 0) + r.score * tezina);
  };
  const glavni = [upitCir, ...dodatno].join(' ');
  if (tokeni(glavni).some(obradiTermin)) dodaj(indeks.search(glavni, { filter, boostDocument }), 1);
  if (jezgro.length) dodaj(indeks.search(jezgro.join(' '), { filter, boostDocument }), 0.6);

  // ključni događaji: njihovi zapisi dobijaju veliku prednost (ako prolaze filter horizonta/teme)
  const maks = Math.max(1, ...sabrano.values());
  for (const d of prepoznajDogadjaje(upitCir)) {
    d.zapisi.forEach((ref, i) => {
      const [eid, deo] = ref.split('#');
      for (const o of odlomci) {
        if (o.entry_id !== eid || (deo && o.deo !== Number(deo))) continue;
        if (!filter({ id: o.id, entry_id: o.entry_id })) continue;
        sabrano.set(o.id, (sabrano.get(o.id) || 0) + maks * (1.5 - i * 0.12 - (o.deo - 1) * 0.05));
      }
    });
  }

  let poredak = [...sabrano.entries()].sort((a, b) => b[1] - a[1]);

  // najviše 2 odlomka po zapisu, da izvori budu raznovrsni
  const poZapisu = new Map();
  const izabrani = [];
  const uzmi = (id, ocena) => {
    const o = odlomakPoId.get(id);
    const k = poZapisu.get(o.entry_id) || 0;
    if (k >= 2 || izabrani.some((x) => x.id === id)) return;
    poZapisu.set(o.entry_id, k + 1);
    izabrani.push({ ...o, ocena: Math.round(ocena * 100) / 100 });
  };

  // režim „Један дан“: zapis izabranog dana (ili poslednji pre njega) ide prvi
  if (dan) {
    const kandidati = zapisi.filter((z) => z.datum_jul <= dan);
    const z = kandidati.findLast((x) => x.datum_jul === dan || (x.datum_do && x.datum_do >= dan)) || kandidati.at(-1);
    if (z) {
      // do 3 odlomka tog dana (ako ih je više — najrelevantniji), hronološkim redom
      let delovi = odlomci.filter((o) => o.entry_id === z.id);
      if (delovi.length > 3) {
        const rang = new Map(poredak);
        delovi = delovi.sort((a, b) => (rang.get(b.id) || 0) - (rang.get(a.id) || 0) || a.deo - b.deo).slice(0, 3);
      }
      delovi.sort((a, b) => a.deo - b.deo);
      for (const o of delovi) {
        poZapisu.set(o.entry_id, 2);
        izabrani.push({ ...o, ocena: 999 });
      }
    }
  }
  for (const [id, ocena] of poredak) {
    if (izabrani.length >= n) break;
    uzmi(id, ocena);
  }
  return { odlomci: izabrani, teme: temeUpita.map((t) => t.id), upitCir };
}

/** Zapis najbliži datumu (tog dana ili poslednji pre njega). */
export function zapisZaDan(dan) {
  return zapisi.findLast((z) => z.datum_jul <= dan) || zapisi[0];
}

// ---- CLI ----
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv.slice(2);
  const opc = {};
  const reci = [];
  for (const a of arg) {
    const m = a.match(/^--(do|tema|dan)=(.+)$/);
    if (m) opc[{ do: 'doDatuma', tema: 'tema', dan: 'dan' }[m[1]]] = m[2];
    else reci.push(a);
  }
  const upit = reci.join(' ');
  if (!upit) {
    console.log('Upotreba: npm run search -- "питање" [--do=1916-01-20] [--tema=hrana] [--dan=1915-10-22]');
    process.exit(1);
  }
  const rez = trazi(upit, opc);
  console.log(`Upit: ${rez.upitCir}   teme: ${rez.teme.join(', ') || '—'}`);
  rez.odlomci.forEach((o, i) => {
    console.log(`${i + 1}. [${o.id}] ${o.mesto}, str. ${o.strana}, ocena ${o.ocena} | ${o.tekst.slice(0, 160).replace(/\n/g, ' ⏎ ')}…`);
  });
}
