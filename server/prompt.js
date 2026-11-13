// Sastavlja sistemski prompt: stabilni deo (uloga, građa za Kustosa) + promenljivi deo
// (horizont, režim, odlomci). Stabilni deo ide prvi da bi keširanje prompta imalo smisla.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { osnova } from './search.js';

const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const citaj = (...p) => fs.readFileSync(path.join(KOREN, ...p), 'utf8');
const json = (ime) => JSON.parse(citaj('data', ime));

const MESECI = ['јануар', 'фебруар', 'март', 'април', 'мај', 'јун', 'јул', 'август', 'септембар', 'октобар', 'новембар', 'децембар'];

const MESECI_GEN = ['јануара', 'фебруара', 'марта', 'априла', 'маја', 'јуна', 'јула', 'августа', 'септембра', 'октобра', 'новембра', 'децембра'];

/** '1917-03-14' → '14. марта 1917.' (za rečenicu) */
export function formatDatumGen(iso) {
  const [g, m, d] = iso.split('-').map(Number);
  return `${d}. ${MESECI_GEN[m - 1]} ${g}.`;
}

export const POSLEDNJI_DAN = '1918-10-19';
export const PRVI_DAN = '1915-10-21';

/** '1917-03-14' → '14. март 1917.' */
export function formatDatum(iso) {
  const [g, m, d] = iso.split('-').map(Number);
  return `${d}. ${MESECI[m - 1]} ${g}.`;
}

const porodica = json('porodica.json');
const pojmovnik = json('pojmovnik.json');
const osobeReg = json('osobe.json');
const mestaReg = json('mesta.json');

/** Građa za mock Kustosa (porodica, pojmovnik). */
export const gradja = { porodica, pojmovnik };

function porodicaTekst() {
  const a = porodica.autorka;
  const redovi = [`- ${a.puno_ime} (${a.godine}), рођена ${a.rodjena_prezime}: ${a.opis}`];
  for (const o of porodica.osobe) {
    const nadimak = o.ime !== o.puno_ime.split(' ')[0] ? `, у дневнику „${o.ime}“` : '';
    redovi.push(`- ${o.puno_ime}${o.godine ? ` (${o.godine})` : ''} — ${o.srodstvo}${nadimak}: ${o.opis}`);
  }
  return redovi.join('\n');
}

function pojmovnikTekst() {
  return pojmovnik.map((p) => `- ${p.rec}: ${p.znacenje} [${p.izvor}]`).join('\n');
}

// Stabilni delovi se čitaju pri svakom zahtevu samo za prompt fajlove (da izmena prompta
// važi bez restarta); građa se sastavlja jednom.
const GRADJA_KUSTOS = [
  'ПОРОДИЦА (из речи приређивача и дневника):\n' + porodicaTekst(),
  'ПОЈМОВНИК:\n' + pojmovnikTekst(),
  'РЕЧ ПРИРЕЂИВАЧА (издање Историјског архива Београда):\n' + citaj('data', 'predgovor.md'),
  'ИСТОРИЈСКИ КОНТЕКСТ (нацрт — још нису проверили историчари):\n' + citaj('data', 'kontekst.md'),
].join('\n\n');

function odlomciTekst(odlomci, zapisPoId) {
  if (!odlomci.length) return '(нема одломака који одговарају питању)';
  return odlomci.map((o) => {
    const z = zapisPoId.get(o.entry_id);
    const deo = o.delova > 1 ? `, део ${o.deo}/${o.delova}` : '';
    const strane = z.strana_od === z.strana_do ? `стр. ${z.strana_od}` : `стр. ${z.strana_od}–${z.strana_do}`;
    const praznik = z.praznik ? `, ${z.praznik}` : '';
    return `[${o.entry_id}] ${formatDatum(z.datum_jul)} по старом (${formatDatum(z.datum_greg)} по новом), ${z.dan}${praznik}, ${z.mesto}, ${strane}${deo}\n${o.tekst}`;
  }).join('\n\n');
}

/** Odrednice registra (osobe, mesta) koje upit pominje — za Kustosa. */
function registarZaUpit(upitCir, zapisi) {
  const reci = new Set(upitCir.toLowerCase().split(/[^\p{L}]+/u).filter((r) => r.length >= 4).map(osnova));
  const nadji = (lista) => lista.filter((x) => x.ime.toLowerCase().split(/[^\p{L}]+/u).some((r) => r.length >= 4 && reci.has(osnova(r)))).slice(0, 6);
  const redovi = [];
  for (const x of [...nadji(osobeReg), ...nadji(mestaReg)]) {
    const s = x.strane;
    const prvi = zapisi.find((z) => z.strana_od <= s[0] && z.strana_do >= s[0]);
    redovi.push(`- ${x.ime}: помиње се на ${s.length} страна (стр. ${s.slice(0, 12).join(', ')}${s.length > 12 ? '…' : ''})${prvi ? `; први пут око ${formatDatum(prvi.datum_jul)}` : ''}`);
  }
  return redovi.join('\n');
}

/**
 * @param {{rezim: string, upitCir: string, odlomci: object[], dan?: string|null, tema?: object|null,
 *          istorija?: {uloga: string, tekst: string}[], pitanje: string, zapisPoId: Map, zapisi: object[], zapisDana?: object|null}} p
 * @returns {{system: {type: 'text', text: string, cache_control?: object}[], messages: {role: string, content: string}[], horizont: string}}
 */
export function sastaviPrompt(p) {
  const { rezim, odlomci, dan = null, tema = null, istorija = [], pitanje, zapisPoId, zapisi } = p;
  const kustos = rezim === 'kustos';
  const horizont = dan || POSLEDNJI_DAN;

  let stabilno = citaj('prompts', kustos ? 'kustos.md' : 'natalija.md').trim();
  if (kustos) stabilno += '\n\n' + GRADJA_KUSTOS;

  const kontekst = [];
  if (kustos) {
    const reg = registarZaUpit(p.upitCir, zapisi);
    if (reg) kontekst.push('РЕГИСТАР (одреднице које питање помиње):\n' + reg);
  } else {
    kontekst.push('KONTEKST');
    if (dan) {
      const z = p.zapisDana;
      const istiDan = z && (z.datum_jul === dan || (z.datum_do && z.datum_do >= dan));
      kontekst.push(`- Režim: „Jedan dan“. Danas je ${formatDatum(dan)} po starom kalendaru (${z ? z.mesto : ''}). Znaš samo ono što je zapisano do ovog dana, uključujući i njega.`);
      kontekst.push(istiDan
        ? `- Današnji zapis nosi oznaku [${z.id}] i nalazi se među odlomcima — na pitanja o „danas“ odgovaraj iz njega.`
        : `- Za ovaj dan nema zapisa u dnevniku; poslednji pre njega je [${z ? z.id : '—'}] (${z ? formatDatum(z.datum_jul) : ''}). Reci da danas nisi pisala i osloni se na poslednje zapise.`);
    } else {
      kontekst.push(`- Režim: razgovor. Vremenski horizont: ${formatDatum(POSLEDNJI_DAN)} po starom kalendaru (dan poslednjeg zapisa). Sećaš se cele okupacije, ali ničega posle tog dana.`);
    }
    if (tema) kontekst.push(`- Posetilac je izabrao temu „${tema.naziv}“.`);
  }
  kontekst.push('ODLOMCI (oznaka u uglastoj zagradi je id za red [[ИЗВОРИ: …]]):\n\n' + odlomciTekst(odlomci, zapisPoId));

  const messages = [];
  for (const m of istorija.slice(-6)) {
    const role = m.uloga === 'posetilac' ? 'user' : 'assistant';
    const tekst = String(m.tekst || '').slice(0, 2000).trim();
    if (!tekst) continue;
    if (messages.length && messages.at(-1).role === role) messages.at(-1).content += '\n\n' + tekst;
    else messages.push({ role, content: tekst });
  }
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (messages.length && messages.at(-1).role === 'user') messages.at(-1).content += '\n\n' + pitanje;
  else messages.push({ role: 'user', content: pitanje });

  return {
    system: [
      { type: 'text', text: stabilno, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: kontekst.join('\n') },
    ],
    messages,
    horizont,
  };
}
