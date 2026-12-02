// Automatska provera odgovora modela pre nego što ga posetilac vidi (zaštita od izmišljanja).
//
// Model sme da koristi samo ono što je dobio: odlomke iz dnevnika (i, za Arhivistu, građu iz
// sistemskog uputstva). Provera mehanički traži tvrdnje koje mogu da se uporede sa tim tekstom:
//   - CITAT pod navodnicima (3+ reči) mora doslovno da stoji u odlomcima;
//   - BROJ (cena, količina, dan, godina…) mora da postoji u onome što je model dobio ili u pitanju;
//   - DATUM („3. jula 1917“) mora da odgovara datumu nekog odlomka ili da stoji u njegovom tekstu;
//   - GODINA posle vremenskog horizonta ne sme da se pojavi (osim ako je posetilac sam pomene);
//   - IME (reč velikim slovom usred rečenice) mora da postoji u onome što je model dobio.
// Prepričavanje osećanja i zaključci ne mogu ovako da se provere — za to je predviđen drugi
// model kao kontrolor (Faza 11, sledeći korak).

import { latUCir, imaLatinicu, imaCirilicu, jeEngleski } from './translit.js';

const MESECI = [
  ['јануар', 'januar'], ['фебруар', 'februar'], ['март', 'mart'], ['април', 'april'], ['мај', 'maj'], ['јун', 'jun'],
  ['јул', 'jul'], ['август', 'avgust'], ['септемб', 'septemb'], ['октоб', 'oktob'], ['новемб', 'novemb'], ['децемб', 'decemb'],
];
const RE_MESEC = new RegExp(`(\\d{1,2})\\.\\s*(${MESECI.flat().join('|')}|октомб|oktomb)\\p{L}*(?:\\s+(\\d{4}))?`, 'giu');
// datumi u tekstu dnevnika: „1ог феб.“, „до 1ог јула“, „9. VII 1909“
const RE_MESEC_TEKST = new RegExp(`(\\d{1,2})(?:\\p{L}{1,3})?\\.?\\s*(${MESECI.map(([c, l]) => [c.slice(0, 3), l.slice(0, 3)]).flat().join('|')})\\p{L}*\\.?(?:\\s+(\\d{4}))?`, 'giu');
const RIMSKI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const RE_RIMSKI = /(\d{1,2})\.\s*(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b\.?\s*(\d{4})?/g;
const mesecBroj = (rec) => {
  const r = rec.toLowerCase().replace('октомб', 'октоб').replace('oktomb', 'oktob');
  // prva tri slova su dovoljna i za skraćenice („феб.“, „окт.“)
  return MESECI.findIndex(([c, l]) => r.slice(0, 3) === c.slice(0, 3) || r.slice(0, 3) === l.slice(0, 3)) + 1;
};

// reči velikim slovom koje su uvek dozvoljene (opšte, ne tvrdnje o činjenicama)
const UVEK_DOZVOLJENO = new Set([
  'наталиј', 'бог', 'бога', 'богу', 'боже', 'господ', 'срби', 'србиј', 'српск', 'србин', 'београ', 'дневн', 'архив',
  'историј', 'вешта', 'ја', 'ви', 'вас', 'вама', 'ваш', 'ваша', 'ваше', 'мој', 'моја', 'наш', 'наша', 'кустос', 'писм',
]);

/** Za poređenje: mala slova, ujednačeni apostrofi, crtice i razmaci. */
export function norm(t) {
  return String(t || '')
    .replace(/­/g, '')
    .replace(/[’‘'`›‹ʼ]/g, '\'')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const brojNorm = (b) => b.replace(',', '.').replace(/^0+(?=\d)/, '');
const brojevi = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).map(brojNorm);
// koren imena: bez padežnog nastavka („Лаза/Лази“, „Ужице/Ужица“, „Мирко/Мирка“) — 3 do 5 slova
const koren = (r) => { const n = norm(r); return n.slice(0, Math.max(3, Math.min(5, n.length - 2))); };

/** Citati iz odgovora: „…“, “…”, "…" (unutar citata „…“ deli na delove). */
function citati(tekst) {
  const out = [];
  for (const m of tekst.matchAll(/„([^„“”]+)[“”]|“([^“”„]+)”|"([^"]+)"/g)) {
    const c = m[1] || m[2] || m[3];
    for (const deo of c.split(/…|\.\.\./)) {
      const d = deo.replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '');
      if (d.split(/\s+/).filter(Boolean).length >= 3) out.push(d);
    }
  }
  return out;
}

/**
 * @param {object} p
 * @param {string} p.tekst       odgovor modela (bez reda [[ИЗВОРИ]])
 * @param {string} p.pitanje     pitanje posetioca
 * @param {object[]} p.odlomci   odlomci koje je model dobio ({entry_id, tekst})
 * @param {Map} p.zapisPoId      id → zapis (za datume odlomaka)
 * @param {string} p.rezim       razgovor | dan | teme | kustos
 * @param {string|null} p.dan    izabrani dan (režim „Један дан“) ili null
 * @param {string} p.uputstvo    ceo sistemski tekst koji je model dobio (uputstvo + kontekst + odlomci)
 * @param {string} [p.horizont]  poslednji dan koji model sme da zna (ISO)
 * @returns {{ok: boolean, greske: {vrsta: string, deo: string, poruka: string}[], upozorenja: object[]}}
 */
export function proveriOdgovorModela({ tekst, pitanje, odlomci, zapisPoId, rezim, dan = null, uputstvo = '', horizont = '1918-10-19' }) {
  const greske = [];
  const upozorenja = [];
  const engleski = jeEngleski(pitanje);
  const latinica = !engleski && imaLatinicu(tekst) && !imaCirilicu(tekst.replace(/„[^“”]*[“”]/g, ''));
  const uCir = (t) => (imaLatinicu(t) && !engleski ? latUCir(t) : t);

  // građa za citate: tekst odlomaka (Arhivista sme da citira i reč priređivača i kontekst iz uputstva)
  const gradjaCitata = [...odlomci.map((o) => norm(o.tekst)), ...(rezim === 'kustos' ? [norm(uputstvo)] : [])];
  // sve što je model video (za brojeve, datume i imena)
  const sve = `${uputstvo}\n${odlomci.map((o) => o.tekst).join('\n')}\n${pitanje}`;
  const svePitanje = norm(uCir(pitanje));

  // 1) citati
  for (const c of citati(tekst)) {
    const cir = imaCirilicu(c) ? c : engleski ? null : latUCir(c);
    if (!cir) continue; // engleski prevod citata (sme), original se proverava posebno
    if (!gradjaCitata.some((g) => g.includes(norm(cir)))) {
      greske.push({ vrsta: 'citat', deo: c, poruka: `Citat „${c}“ ne stoji doslovno u odlomcima.` });
    }
  }

  // 2) godine posle horizonta (Arhivista nije vezan horizontom: govori i o tome šta je bilo posle)
  const godinaHorizonta = Number(horizont.slice(0, 4));
  for (const g of rezim === 'kustos' ? [] : new Set(tekst.match(/\b1[89]\d\d\b|\b20\d\d\b/g) || [])) {
    if (Number(g) > godinaHorizonta && !brojevi(pitanje).includes(g)) {
      greske.push({ vrsta: 'horizont', deo: g, poruka: `Pominje se ${g}. godina, a Natalija zna samo ono što je zapisano do ${horizont.slice(0, 4)}.` });
    }
  }

  // 3) brojevi
  const dozvoljeniBrojevi = new Set(brojevi(sve));
  for (const o of odlomci) {
    const z = zapisPoId.get(o.entry_id);
    if (!z) continue;
    for (const d of [z.datum_jul, z.datum_greg, z.datum_do].filter(Boolean)) d.split('-').forEach((x) => dozvoljeniBrojevi.add(brojNorm(x)));
  }
  for (const d of [horizont, dan, '1915-10-21'].filter(Boolean)) {
    for (const x of [d, new Date(Date.parse(d) + 13 * 86400000).toISOString().slice(0, 10)]) x.split('-').forEach((y) => dozvoljeniBrojevi.add(brojNorm(y)));
  }
  dozvoljeniBrojevi.add('13'); // razlika starog i novog kalendara
  const bezCitata = tekst.replace(/„[^„“”]+[“”]/g, ' ');
  for (const b of new Set(brojevi(bezCitata))) {
    if (!dozvoljeniBrojevi.has(b) && !dozvoljeniBrojevi.has(b.replace(/\.0+$/, ''))) {
      greske.push({ vrsta: 'broj', deo: b, poruka: `Broj ${b} ne postoji u odlomcima koje je model dobio.` });
    }
  }

  // 3a) cene i količine: broj uz jedinicu („8 круна“, „10 кила“, „2 метра“) mora u tekstu odlomaka da stoji
  // uz istu jedinicu — samo postojanje broja negde u odlomcima nije dovoljno
  const JEDINICE = ['кр', 'дин', 'кил', 'кг', 'мет', 'лит', 'лев', 'мар', 'пар', 'фил', 'хељ', 'дра', 'сат', 'дан', 'год', 'мес', 'нед'];
  const RE_KOLICINA = /(\d+(?:[.,]\d+)?)\s*(?:½|¼|¾)?\s*(\p{L}+)/gu;
  const jedinica = (r) => JEDINICE.find((j) => norm(r).startsWith(j));
  const RE_JEDINICA_PRE = /(\p{L}+)\s+(\d+(?:[.,]\d+)?)/gu; // „у крунама 731.19“
  const parovi = new Map(); // „8 кр“ → tekst ispred tog iznosa (da se proveri i ŠTA košta 8 kruna)
  const dodajPar = (kljuc, ispred) => parovi.set(kljuc, `${parovi.get(kljuc) || ''} ${norm(ispred)}`);
  for (const t of [...odlomci.map((o) => o.tekst), ...(rezim === 'kustos' ? [uputstvo] : [])]) {
    for (const m of t.matchAll(RE_KOLICINA)) {
      const j = jedinica(m[2]);
      if (j) dodajPar(`${brojNorm(m[1])} ${j}`, t.slice(Math.max(0, m.index - 90), m.index));
    }
    for (const m of t.matchAll(RE_JEDINICA_PRE)) {
      const j = jedinica(m[1]);
      if (j) dodajPar(`${brojNorm(m[2])} ${j}`, t.slice(Math.max(0, m.index - 90), m.index));
    }
  }
  const NEBITNE = new Set(['ова', 'ово', 'ове', 'тог', 'тај', 'тада', 'данас', 'кило', 'киле', 'кила', 'исте', 'године', 'само', 'чак', 'још', 'било', 'била']);
  const cir = uCir(bezCitata);
  for (const m of cir.matchAll(RE_KOLICINA)) {
    const j = jedinica(m[2]);
    if (!j || ['сат', 'дан', 'год', 'мес', 'нед'].includes(j)) continue; // vreme se ne proverava ovako (npr. „пре 110 година“)
    const kljuc = `${brojNorm(m[1])} ${j}`;
    if (!parovi.has(kljuc)) {
      greske.push({ vrsta: 'broj', deo: m[0], poruka: `Iznos „${m[0]}“ ne stoji tako u odlomcima.` });
      continue;
    }
    // reči neposredno ispred iznosa u odgovoru (npr. „маст“ u „маст 8 круна“) moraju da se jave i ispred
    // tog iznosa u dnevniku — inače je cena pripisana pogrešnoj stvari
    const ispred = (cir.slice(Math.max(0, m.index - 40), m.index).match(/\p{L}{3,}/gu) || [])
      .map((r) => norm(r)).filter((r) => !NEBITNE.has(r)).slice(-3);
    if (ispred.length && !ispred.some((r) => parovi.get(kljuc).includes(r.slice(0, 4)))) {
      greske.push({ vrsta: 'broj', deo: m[0], poruka: `U dnevniku „${m[0]}“ ne stoji uz „${ispred.at(-1)}“ — iznos je možda pripisan pogrešnoj stvari.` });
    }
  }

  // 4) datumi sa imenom meseca
  const datumiOdlomaka = new Set();
  for (const o of odlomci) {
    const z = zapisPoId.get(o.entry_id);
    if (z) for (const d of [z.datum_jul, z.datum_greg, z.datum_do].filter(Boolean)) datumiOdlomaka.add(d);
  }
  const poNovom = (iso) => new Date(Date.parse(iso) + 13 * 86400000).toISOString().slice(0, 10);
  for (const d of [horizont, dan, '1915-10-21'].filter(Boolean)) datumiOdlomaka.add(d).add(poNovom(d));
  const dodajDatum = (g, mes, d) => { if (mes) datumiOdlomaka.add(`${g || '????'}-${String(mes).padStart(2, '0')}-${d.padStart(2, '0')}`); };
  for (const m of uCir(sve).matchAll(RE_MESEC_TEKST)) dodajDatum(m[3], mesecBroj(m[2]), m[1]);
  for (const m of sve.matchAll(RE_RIMSKI)) dodajDatum(m[3], RIMSKI.indexOf(m[2]) + 1, m[1]);
  const imaDatum = (g, mes, d) => [...datumiOdlomaka].some((x) => x.endsWith(`-${mes}-${d}`) && (!g || x.startsWith(g) || x.startsWith('????')));
  for (const m of bezCitata.matchAll(RE_MESEC)) {
    const mes = String(mesecBroj(m[2])).padStart(2, '0');
    const d = m[1].padStart(2, '0');
    if (!imaDatum(m[3], mes, d)) {
      const godinaDrugde = !imaDatum(null, mes, d) ? '' : ' (taj dan postoji, ali u drugoj godini)';
      greske.push({ vrsta: 'datum', deo: m[0], poruka: `Datum „${m[0]}“ ne odgovara nijednom odlomku${godinaDrugde}.` });
    }
  }

  // 5) imena (reč velikim slovom usred rečenice); za engleski odgovor se preskače
  if (!engleski) {
    const recnik = new Set();
    for (const r of uCir(sve).match(/\p{L}+/gu) || []) {
      const n = norm(r);
      for (let i = 3; i <= Math.min(5, n.length); i++) recnik.add(n.slice(0, i));
    }
    for (const m of uCir(bezCitata).matchAll(/(?<=[\p{L},;)]\s+)(\p{Lu}\p{Ll}+)/gu)) {
      const k = koren(m[1]);
      if (recnik.has(k) || svePitanje.includes(k) || [...UVEK_DOZVOLJENO].some((u) => k.startsWith(u) || u.startsWith(k))) continue;
      greske.push({ vrsta: 'ime', deo: m[1], poruka: `Ime „${m[1]}“ ne postoji u odlomcima koje je model dobio.` });
    }
  }

  if (latinica && !imaLatinicu(pitanje)) upozorenja.push({ vrsta: 'pismo', poruka: 'Odgovor je latinicom, a pitanje ćirilicom.' });
  return { ok: greske.length === 0, greske, upozorenja };
}

/** Poruka modelu posle odbijenog odgovora (za ponovni pokušaj). */
export function porukaZaPonovo(greske) {
  return [
    'AUTOMATSKA PROVERA JE ODBILA TVOJ ODGOVOR. Posetilac ga nije video.',
    ...greske.map((g) => `- ${g.poruka}`),
    'Napiši odgovor ponovo, samo iz ODLOMAKA: citate prepiši doslovno, ne navodi brojeve, datume ni imena kojih u odlomcima nema, i ne računaj sam (godine, iznose). Ako odlomci ne odgovaraju na pitanje, reci da o tome nisi pisala. Na kraju ponovo red [[ИЗВОРИ: …]].',
  ].join('\n');
}

/**
 * Model → provera → (najviše jedan ponovni pokušaj sa opisom greške). Posetilac ne vidi ništa dok
 * odgovor ne prođe proveru.
 * @param {{pokreni: (dodatno: object[]) => AsyncIterable<string>, proveri: (tekst: string) => object,
 *          izdvoj: (sirovo: string) => {tekst: string}, maksPokusaja?: number}} p
 * @returns {Promise<{ok: boolean, sirovo?: string, pokusaji: {tekst: string, greske: object[]}[]}>}
 */
export async function odgovoriProvereno({ pokreni, proveri, izdvoj, maksPokusaja = 2 }) {
  let dodatno = [];
  const pokusaji = [];
  for (let i = 0; i < maksPokusaja; i++) {
    let sirovo = '';
    for await (const deo of pokreni(dodatno)) sirovo += deo;
    const { tekst } = izdvoj(sirovo);
    const r = proveri(tekst);
    pokusaji.push({ tekst, greske: r.greske });
    if (r.ok) return { ok: true, sirovo, pokusaji };
    dodatno = [...dodatno, { role: 'assistant', content: sirovo }, { role: 'user', content: porukaZaPonovo(r.greske) }];
  }
  return { ok: false, pokusaji };
}
