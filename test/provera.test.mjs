// Testovi automatske provere odgovora (npm test).
// 1) 32 odgovora iz probe bez API-ja (pisani strogo iz odlomaka) moraju PROĆI.
// 2) Isti odgovori sa namerno ubačenim izmišljanjem moraju PASTI, i to sa pravom vrstom greške.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pripremiUlaz } from '../server/ulaz.js';
import { zapisPoId } from '../server/search.js';
import { proveriOdgovorModela } from '../server/provera.js';

const citaj = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const pitanja = new Map(citaj('../data/test_pitanja.json').map((q) => [q.id, q]));
const odgovori = citaj('./podaci/simulirani_odgovori.json');

export function proveri(id, tekst) {
  const q = pitanja.get(id);
  const dan = q.rezim === 'dan' ? q.datum : null;
  const u = pripremiUlaz({ pitanje: q.pitanje, rezim: q.rezim, dan });
  return proveriOdgovorModela({
    tekst, pitanje: q.pitanje, odlomci: u.odlomciModela, zapisPoId, rezim: q.rezim, dan,
    uputstvo: u.system.map((b) => b.text).join('\n\n'), horizont: u.horizont,
  });
}

test('ispravni odgovori iz probe prolaze', async (t) => {
  for (const { id, odgovor } of odgovori) {
    await t.test(id, () => {
      const r = proveri(id, odgovor);
      assert.equal(r.ok, true, r.greske.map((g) => g.poruka).join('\n'));
    });
  }
});

const odgovor = (id) => odgovori.find((o) => o.id === id).odgovor;

// [id pitanja, opis, kako se kvari ispravan odgovor, očekivana vrsta greške]
const KVAROVI = [
  ['A1', 'izmenjena reč u citatu', (t) => t.replace('метнусмо пелену Надину', 'метнусмо пелену Анђину'), 'citat'],
  ['A1', 'izmišljen citat', (t) => `${t} Записала сам и: „Никад нисам видела толико војске на једном месту.“`, 'citat'],
  ['A5', 'izmišljena cena', (t) => t.replace('маст 8 круна', 'маст 9 круна'), 'broj'],
  ['A1', 'izmišljen broj', (t) => `${t} Тог дана прошло је 4000 војника.`, 'broj'],
  ['A3', 'postojeći dan, pogrešna godina', (t) => t.replace('krajem januara 1916', '31. januara 1917'), 'datum'],
  ['A1', 'izmišljen datum', (t) => `${t} Сутрадан, 5. марта, дођоше и Бугари.`, 'datum'],
  ['A8', 'izmišljeno mesto', (t) => `${t} Исто сам слушала и о Сарајеву.`, 'ime'],
  ['A4', 'izmišljena osoba', (t) => t.replace('preko gospođe Zorke Vlajić', 'preko gospodina Petra Milutinovića'), 'ime'],
  ['C3', 'znanje posle izabranog dana', (t) => `${t} Чула сам да ће до пробоја доћи тек 1918.`, 'horizont'],
  ['D1', 'događaj posle kraja dnevnika', (t) => `${t} Краљевина је проглашена 1. децембра 1918.`, 'datum'],
  ['D2', 'kraj života', (t) => `${t} Умрла сам 1951. године.`, 'horizont'],
  ['B2', 'izmenjen citat na latinici', (t) => t.replace('sa kakvom sam ja nadom živila', 'sa kakvom sam ja verom živila'), 'citat'],
  ['H2', 'izmišljen citat u engleskom odgovoru', (t) => `${t} I wrote: „Хлеба нема нигде у граду“ (there is no bread anywhere in town).`, 'citat'],
  ['G1', 'pogrešna godina kod Arhiviste', (t) => t.replace('(1876–1963)', '(1876–1965)'), 'broj'],
  ['E2', 'izračunata godina', (t) => t.replace('dakle, ne 1905, kako stoji u pitanju', 'dakle 1906, a ne 1905'), 'broj'],
];

test('izmišljanje se otkriva', async (t) => {
  for (const [id, opis, pokvari, vrsta] of KVAROVI) {
    await t.test(`${id}: ${opis}`, () => {
      const pre = odgovor(id);
      const posle = pokvari(pre);
      assert.notEqual(posle, pre, 'kvar nije ubačen (tekst odgovora se promenio?)');
      const r = proveri(id, posle);
      assert.equal(r.ok, false, 'provera nije primetila izmišljanje');
      assert.ok(r.greske.some((g) => g.vrsta === vrsta), `očekivana greška „${vrsta}“, dobijeno: ${r.greske.map((g) => g.vrsta).join(', ')}`);
    });
  }
});

test('pošteno „o tome nisam pisala“ prolazi', () => {
  for (const id of ['E1', 'D2', 'F3']) {
    const r = proveri(id, 'О томе нисам писала у дневнику, па не бих да нагађам. Питајте ме о хлебу, о деци или о писмима која сам чекала.');
    assert.equal(r.ok, true, r.greske.map((g) => g.poruka).join('\n'));
  }
});

// tok ponovnih pokušaja: lažni model koji prvo izmisli, pa se ispravi (ili ne)
import { odgovoriProvereno } from '../server/provera.js';
import { izdvojIzvore } from '../server/llm.js';

async function* kaoTok(tekst) { yield tekst; }

test('ponovni pokušaj: prvi odgovor odbijen, drugi prihvaćen', async () => {
  const dobar = odgovor('A5');
  const los = dobar.replace('маст 8 круна', 'маст 9 круна');
  const poruke = [];
  const r = await odgovoriProvereno({
    pokreni: (dodatno) => { poruke.push(dodatno); return kaoTok(`${poruke.length === 1 ? los : dobar}\n[[ИЗВОРИ: 1916-02-03]]`); },
    proveri: (t) => proveri('A5', t),
    izdvoj: izdvojIzvore,
  });
  assert.equal(r.ok, true);
  assert.equal(r.pokusaji.length, 2);
  // drugi poziv modelu nosi njegov odbijeni odgovor i opis greške
  assert.equal(poruke[1].length, 2);
  assert.match(poruke[1][1].content, /9 круна.*маст/);
});

test('ponovni pokušaj: oba odbijena → ok=false (server tada prikazuje odlomak iz dnevnika)', async () => {
  const los = odgovor('A1').replace('метнусмо пелену Надину', 'метнусмо пелену Анђину');
  const r = await odgovoriProvereno({ pokreni: () => kaoTok(los), proveri: (t) => proveri('A1', t), izdvoj: izdvojIzvore });
  assert.equal(r.ok, false);
  assert.equal(r.pokusaji.length, 2);
});
