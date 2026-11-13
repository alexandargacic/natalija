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
 током тих ваш ваше какав каква какво какве какви каквом каквој свој своје своја себе се све сви сва свега нешто неко један једна једно
 неког некога неки нека неке неку неком неким нико никога никог ништа ничега сваки свака сваког свако
 њих њима њега њему њој њен њена њено његов њихов њихова наш наша наше наши наших мене мени тебе теби
 овде онде тамо овако онако толико некад никад увек опет баш ипак иако јер док чим ако пошто него нити
 био би бити буде буду беше беху бејах јесу јеси нисте нисмо хоће хоћу неће нећу могу могло могли морали
 изгледао изгледала изгледало изгледали изгледа доживели дочекали десило дешавало знали знате
 кроз међу око после пре против ради због осим сем према поред између изнад испод тек чак већином
 вама вами вашу ваших ваши вашег вашем годинама године година тим тој тога томе тај`.split(/\s+/));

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

// ---------- ocenjivanje na nivou rečenica ----------
// Odlomak od ~200 reči često sadrži deset vesti; važno je da se nađe ONAJ deo koji odgovara
// na pitanje. Zato se kandidati ponovo rangiraju po najboljem „prozoru“ od tri rečenice,
// a taj prozor se koristi i kao isečak na kartici izvora i kao citat u probnom (mock) režimu.

const ucestalost = new Map(); // osnova → broj odlomaka u kojima se javlja
for (const o of odlomci) {
  for (const s of new Set(tokeni(o.tekst).map(obradiTermin).filter(Boolean))) ucestalost.set(s, (ucestalost.get(s) || 0) + 1);
}
const retkost = (s) => Math.min(5, Math.max(0.3, Math.log(1 + odlomci.length / (1 + (ucestalost.get(s) || 0)))));

const regexiTema = new Map(teme.map((t) => [t.id, t.kljucne_reci.map((k) => {
  const cela = k.endsWith('$');
  const rec = (cela ? k.slice(0, -1) : k).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![а-яёјљњћђџ])${rec}${cela ? '(?![а-яёјљњћђџ])' : ''}`);
})]));

const RE_RECENICA = /[^.!?…]+[.!?…]+[“”"’»]*\s*|[^.!?…]+$/g;
const RE_CENA_UPIT = /кошта|цен[аеу]|скуп|плаћа|плати|по чему|пошто је/;
const RE_CENA_TEKST = /\d[\d.,½¼]*\s*(кр\.|кр(?![а-яёјљњћђџ])|крун|динар|дин\.|дин(?![а-яёјљњћђџ])|пара(?![а-яёјљњћђџ])|грош|банк)/;

// skraćenice posle kojih tačka ne završava rečenicu („г. Триша“, „гђа. Мица“, „Св. Сава“)
const RE_SKRACENICA = /(^|[\s(„])(г|гђа|гђ|гђи|гђе|гђу|гђом|гђица|гца|др|тј|нпр|пк|ппк|кап|св|бр|ул|тзв|проф|ген|пуков|мајор|Љ|Ђ|М|Н|С|Д|В|Ј|К|П|Р|Т|Б|А|Ж|З|Л|О|Ч|Ш)\.\s*$/;
const RE_BROJ_NA_KRAJU = /\d\.\s*$/;

/** Deli tekst na rečenice; ne seče posle rednog broja („15. фебруара“) ni posle skraćenice. */
export function recenice(tekst) {
  const sirove = tekst.replace(/\n/g, ' ').match(RE_RECENICA) || [tekst];
  const izlaz = [];
  for (const r of sirove) {
    const pret = izlaz.at(-1);
    const malimPocinje = /^[\s„"]*[\p{Ll}\d]/u.test(r);
    if (pret !== undefined && (RE_SKRACENICA.test(pret) || (RE_BROJ_NA_KRAJU.test(pret) && malimPocinje) || (/\s(год|кр|дин)\.\s*$/.test(pret) && malimPocinje))) {
      izlaz[izlaz.length - 1] = pret + r;
    } else {
      izlaz.push(r);
    }
  }
  return izlaz;
}

/** Šta upit traži: osnove reči (sa težinom po retkosti), regexi prepoznatih tema, pitanje o ceni. */
/**
 * Šta upit traži. Svaka sadržajna reč pitanja je jedna „grupa“; sinonimi i nadimci (prosirenja)
 * pripadaju grupi reči iz koje su nastali, sa manjom težinom. Broj pogođenih grupa govori
 * koliko pouzdano prozor odgovara na pitanje.
 * @param {Map<string, string[]>} prosirenja  grupa → dodatne reči
 */
function kontekstUpita(upitCir, temeUpita, prosirenja, engleski) {
  const osnove = new Map(); // osnova → {tezina, grupa}
  const dodaj = (rec, grupa, faktor) => {
    const s = obradiTermin(rec);
    if (!s || s.length < 3) return;
    const tezina = retkost(s) * faktor;
    const p = osnove.get(s);
    if (!p || p.tezina < tezina) osnove.set(s, { tezina, grupa });
  };
  if (!engleski) for (const t of tokeni(upitCir)) dodaj(t, obradiTermin(t), 1);
  for (const [grupa, reci] of prosirenja) for (const r of reci.flatMap(tokeni)) dodaj(r, grupa, 0.7);
  return {
    osnove,
    // prepoznata tema računa se kao još jedna grupa (pogođena kad prozor ima bar dve njene ključne reči)
    brojGrupa: new Set([...osnove.values()].map((v) => v.grupa)).size + (temeUpita.length ? 1 : 0),
    regexi: temeUpita.flatMap((t) => regexiTema.get(t.id) || []),
    cena: RE_CENA_UPIT.test(upitCir.toLowerCase()),
  };
}

function ocenaProzora(prozor, k) {
  const mali = prozor.toLowerCase();
  const pogodjene = new Set();
  for (const rec of tokeni(mali)) {
    if (STOP.has(rec) || rec.length < 3) continue;
    const s = osnova(rec);
    for (const q of k.osnove.keys()) {
      if (pogodjene.has(q)) continue;
      if (s === q || (q.length >= 4 && s.startsWith(q)) || (s.length >= 4 && q.startsWith(s) && q.length - s.length <= 2)) pogodjene.add(q);
    }
  }
  // po grupi se računa najjači pogodak; dodatni pogoci iste grupe vrede malo
  const poGrupi = new Map();
  let ocena = 0;
  for (const q of pogodjene) {
    const { tezina, grupa } = k.osnove.get(q);
    if (poGrupi.has(grupa)) ocena += 0.3;
    poGrupi.set(grupa, Math.max(poGrupi.get(grupa) || 0, tezina));
  }
  for (const t of poGrupi.values()) ocena += t;
  let tema = 0;
  for (const rx of k.regexi) if (rx.test(mali)) tema++;
  ocena += Math.min(4, tema) * 0.9;
  if (k.cena && RE_CENA_TEKST.test(mali)) ocena += 2.5;
  return { ocena, grupe: poGrupi.size + (tema >= 2 ? 1 : 0) };
}

/** Najbolji prozor od `sirina` uzastopnih rečenica u tekstu odlomka. */
export function najboljiProzor(tekst, k, sirina = 3) {
  const rec = recenice(tekst);
  let naj = { ocena: -1, grupe: 0, tekst: '' };
  for (let i = 0; i < Math.max(1, rec.length - sirina + 1); i++) {
    const prozor = rec.slice(i, i + sirina).join('').trim();
    const o = ocenaProzora(prozor, k);
    if (o.ocena > naj.ocena) naj = { ...o, tekst: prozor };
  }
  if (naj.tekst.length > 520) naj.tekst = naj.tekst.slice(0, 500).replace(/\s+\S*$/, '') + '…';
  return naj;
}

// današnje reči → rečnik dnevnika (sinonimi.json)
const SINONIMI = Object.entries(ucitaj('sinonimi.json').parovi);

/** Proširenja upita po grupama: nadimci iz porodice i sinonimi. */
function prosirenjaUpita(upitCir) {
  const prosirenja = new Map();
  const dodaj = (grupa, reci) => prosirenja.set(grupa, [...(prosirenja.get(grupa) || []), ...reci]);
  const mali = upitCir.toLowerCase();
  for (const t of tokeni(mali)) {
    if (STOP.has(t)) continue;
    const s = osnova(t);
    const nadimak = PROSIRENJA.get(s);
    if (nadimak) dodaj(s, [nadimak]);
    for (const [kljuc, reci] of SINONIMI) {
      if (kljuc.includes(' ')) continue;
      if (kljuc.endsWith('$') ? t === kljuc.slice(0, -1) : t.startsWith(kljuc)) dodaj(s, reci);
    }
  }
  for (const [kljuc, reci] of SINONIMI) if (kljuc.includes(' ') && mali.includes(kljuc)) dodaj(kljuc, reci);
  return prosirenja;
}

/** Prozor od tri rečenice koji počinje rečenicom u kojoj je zadata fraza. */
export function prozorOko(tekst, fraza, sirina = 3) {
  const rec = recenice(tekst);
  let i = rec.findIndex((r) => r.includes(fraza));
  if (i === -1) {
    // fraza prelazi granicu rečenice: nađi rečenicu u kojoj počinje
    let poz = tekst.replace(/\n/g, ' ').indexOf(fraza);
    i = 0;
    while (i < rec.length - 1 && poz >= rec[i].length) poz -= rec[i++].length;
  }
  i = Math.max(0, Math.min(i, rec.length - sirina));
  let prozor = rec.slice(i, i + sirina).join('').trim();
  if (prozor.length > 520) prozor = prozor.slice(0, 500).replace(/\s+\S*$/, '') + '…';
  return prozor;
}

// ponuđena pitanja (predlozi.json) mogu imati ručno proverene zapise („zapisi“)
export const predlozi = ucitaj('predlozi.json');
export const normPitanje = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const PROVERENI = new Map(predlozi.filter((p) => p.zapisi && p.zapisi.length).map((p) => [normPitanje(p.pitanje), p.zapisi]));

/** Član porodice o kome pitanje pita („Ко је Мигод?“, „Ko je bila Rojka?“), ili null. */
export function osobaIzPitanja(upitCir) {
  const mali = ' ' + upitCir.toLowerCase().replace(/[^\p{L}]+/gu, ' ') + ' ';
  if (!/ ко (је|су|беше|вам је|ти је) /.test(mali)) return null;
  return porodica.osobe.find((o) => [o.ime, o.puno_ime.split(' ')[0], ...(o.oblici || [])]
    .some((x) => x.length > 3 && mali.includes(' ' + x.toLowerCase() + ' '))) || null;
}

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

  const engleski = jeEngleski(upit);
  const prosirenja = engleski ? new Map() : prosirenjaUpita(upitCir);
  const dodatno = [...prosirenja.values()].flat();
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
  // engleski upit se ne traži leksički (reči bi pogađale samo strane navode u dnevniku), već preko teme
  if (!engleski && tokeni(glavni).some(obradiTermin)) dodaj(indeks.search(glavni, { filter, boostDocument }), 1);
  if (jezgro.length) dodaj(indeks.search(jezgro.join(' '), { filter, boostDocument }), 0.6);

  // ponovno rangiranje: najboljih 80 kandidata ocenjuje se po najboljem prozoru od tri rečenice
  const k = kontekstUpita(upitCir, temeUpita, prosirenja, engleski);
  const prozori = new Map();
  const prozorZa = (id) => {
    if (!prozori.has(id)) prozori.set(id, najboljiProzor(odlomakPoId.get(id).tekst, k));
    return prozori.get(id);
  };
  const kandidati = [...sabrano.entries()].sort((a, b) => b[1] - a[1]).slice(0, 80);
  const maksMS = Math.max(1e-9, ...kandidati.map((x) => x[1]));
  sabrano.clear();
  for (const [id, ms] of kandidati) sabrano.set(id, prozorZa(id).ocena + 3 * (ms / maksMS));

  // ručno provereni zapisi: ključni događaji (dogadjaji.json) i ponuđena pitanja (predlozi.json)
  // dobijaju veliku prednost, ako prolaze filter horizonta/teme
  const maks = Math.max(1, ...sabrano.values());
  // Oblik reference: "1915-10-22", "1915-10-22#2" (određeni odlomak) ili "1915-10-22~фраза"
  // (odlomak koji sadrži frazu; isečak se tada uzima oko nje).
  const istaknuti = new Set();
  const istakni = (reference, jacina) => reference.forEach((ref, i) => {
    const [glava, fraza] = ref.split('~');
    const [eid, deo] = glava.split('#');
    for (const o of odlomci) {
      if (o.entry_id !== eid || (deo && o.deo !== Number(deo)) || istaknuti.has(o.id)) continue;
      if (fraza && !o.tekst.includes(fraza)) continue;
      // ručno provereni zapisi poštuju horizont, ali ne i filter teme (oznake tema su automatske)
      if (doDatuma && o.datum_jul > doDatuma) continue;
      if (fraza) prozori.set(o.id, { ocena: maks, grupe: 99, tekst: prozorOko(o.tekst, fraza) });
      // kod zapisa od više odlomaka prednost ima onaj čiji prozor najbolje odgovara pitanju
      const deoOcena = deo || fraza ? 0 : Math.min(1, prozorZa(o.id).ocena / maks) * 0.3;
      istaknuti.add(o.id);
      sabrano.set(o.id, maks * (jacina - i * 0.5 + deoOcena) + (sabrano.get(o.id) || 0) * 0.01);
    }
  });
  const osoba = osobaIzPitanja(upitCir);
  if (osoba && osoba.zapis) istakni([osoba.zapis], 30);
  const provereni = PROVERENI.get(normPitanje(upitCir));
  if (provereni) istakni(provereni, 20);
  for (const d of prepoznajDogadjaje(upitCir)) istakni(d.zapisi, 8);

  let poredak = [...sabrano.entries()].sort((a, b) => b[1] - a[1]);

  // najviše 2 odlomka po zapisu, da izvori budu raznovrsni
  const poZapisu = new Map();
  const izabrani = [];
  const uzmi = (id, ocena) => {
    const o = odlomakPoId.get(id);
    const vec = poZapisu.get(o.entry_id) || 0;
    if (vec >= 2 || izabrani.some((x) => x.id === id)) return;
    poZapisu.set(o.entry_id, vec + 1);
    izabrani.push({ ...o, ocena: Math.round(ocena * 100) / 100, isecak: prozorZa(id).tekst, pouzdanost: prozorZa(id).ocena, pogodjeno: prozorZa(id).grupe, trazeno: k.brojGrupa, provereno: istaknuti.has(id) });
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
        izabrani.push({ ...o, ocena: 999, isecak: prozorZa(o.id).tekst, pouzdanost: 99, pogodjeno: 99, trazeno: k.brojGrupa, provereno: true });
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
