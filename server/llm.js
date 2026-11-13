// LLM sloj sa zamenljivim provajderom: mock (bez API-ja), anthropic (Claude), ollama (lokalno).
// Svaki provajder je async generator koji daje delove teksta (streaming).

import { cirULat, pismo, jeEngleski } from './translit.js';
import { formatDatumGen as formatDatum } from './prompt.js';

const cekaj = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- obrada reda [[ИЗВОРИ: …]] ----------

const RE_IZVORI = /\[\[\s*(?:ИЗВОРИ|IZVORI|SOURCES)\s*:?\s*([^\]]*)\]\]/iu;

/**
 * Deli odgovor modela na tekst i listu id-jeva izvora.
 * @returns {{tekst: string, ids: string[]|null}} ids === null ako model nije napisao red sa izvorima
 */
export function izdvojIzvore(sirovo) {
  const m = sirovo.match(RE_IZVORI);
  if (!m) return { tekst: sirovo.trim(), ids: null };
  const ids = m[1].split(/[,;\s]+/).map((s) => s.replace(/[[\]#].*$/, '').trim()).filter((s) => /^\d{4}-\d{2}-\d{2}(-[a-z])?$/.test(s));
  return { tekst: (sirovo.slice(0, m.index) + sirovo.slice(m.index + m[0].length)).trim(), ids: [...new Set(ids)] };
}

/**
 * Propušta tok teksta do klijenta, ali zadržava sve od prvog „[[“ (red sa izvorima se ne prikazuje).
 * @param {AsyncIterable<string>} tok
 * @param {(deo: string) => void} posalji
 * @returns {Promise<string>} ceo sirovi tekst
 */
export async function propustiTok(tok, posalji) {
  let sve = '';
  let poslato = 0;
  for await (const deo of tok) {
    sve += deo;
    let granica = sve.indexOf('[[', poslato);
    if (granica === -1) granica = sve.endsWith('[') ? sve.length - 1 : sve.length;
    if (granica > poslato) {
      posalji(sve.slice(poslato, granica));
      poslato = granica;
    }
  }
  // „[[“ koje nije red sa izvorima ipak treba prikazati
  if (poslato < sve.length && !RE_IZVORI.test(sve.slice(poslato))) posalji(sve.slice(poslato));
  return sve;
}

// ---------- mock ----------

function prveRecenice(tekst, n = 3, maks = 420) {
  const recenice = tekst.replace(/\n/g, ' ').match(/[^.!?…]+[.!?…]+[“”"]?/g) || [tekst];
  let izlaz = '';
  for (const r of recenice.slice(0, n)) {
    if (izlaz && (izlaz + r).length > maks) break;
    izlaz += r;
  }
  return izlaz.trim();
}

/** Mock Kustos: ako pitanje pominje člana porodice ili reč iz pojmovnika, odgovori iz te građe. */
function mockKustosGradja(upitCir, gradja) {
  if (!gradja) return null;
  const mali = ' ' + upitCir.toLowerCase().replace(/[^\p{L}]+/gu, ' ') + ' ';
  const pojam = gradja.pojmovnik.find((p) => [p.rec, ...p.oblici].some((o) => o.length > 3 && mali.includes(' ' + o.toLowerCase() + ' ')));
  if (pojam && /знач|реч|шта је|појам/.test(mali)) return `Појмовник: „${pojam.rec}“ — ${pojam.znacenje} (извор: ${pojam.izvor}).`;
  const osoba = gradja.porodica.osobe.find((o) => o.puno_ime.split(' ').some((d) => d.length > 3 && mali.includes(' ' + d.toLowerCase().slice(0, -1)))
    && mali.includes(o.puno_ime.split(' ')[0].toLowerCase().slice(0, -1)));
  if (osoba) return `Приређивачи наводе: ${osoba.puno_ime}${osoba.godine ? ` (${osoba.godine})` : ''}, Наталијин ${osoba.srodstvo}. ${osoba.opis}`;
  if (/календар|датум/.test(mali)) return 'Дневник је датиран по старом (јулијанском) календару, који је у Србији био у употреби до 1919; нови (грегоријански) је у 20. веку 13 дана унапред. Зато је нпр. ослобођење Београда 19. октобра 1918. по старом, а 1. новембра по новом.';
  return null;
}

async function* mock({ rezim, pitanje, odlomci, zapisPoId, dan, upitCir, gradja }) {
  let odgovor;
  const prvi = odlomci[0];
  const izGradje = rezim === 'kustos' ? mockKustosGradja(upitCir || pitanje, gradja) : null;
  if (izGradje) {
    odgovor = `Архивиста (пробни режим, без модела). ${izGradje}
[[ИЗВОРИ: ]]`;
  } else if (!prvi) {
    odgovor = rezim === 'kustos'
      ? 'Архивиста (пробни режим, без модела): у доступној грађи нема одломка који одговара на ово питање.\n[[ИЗВОРИ: ]]'
      : 'О томе нисам писала у дневнику. Питајте ме о хлебу и дрвима, о деци, о писмима која сам чекала од Николе — о томе сам бележила готово сваки дан.\n[[ИЗВОРИ: ]]';
  } else {
    const z = zapisPoId.get(prvi.entry_id);
    const citat = prveRecenice(prvi.tekst);
    const drugi = odlomci.find((o) => o.entry_id !== prvi.entry_id);
    const ids = [prvi.entry_id, ...(drugi ? [drugi.entry_id] : [])];
    if (rezim === 'kustos') {
      odgovor = `Архивиста (пробни режим, без модела). У дневнику стоји, под датумом ${formatDatum(z.datum_jul)} по старом календару (${z.mesto}): „${citat}“ Ово је најближи одломак који претрага налази за Ваше питање; прави одговор саставља модел кад је укључен.`;
    } else if (dan) {
      odgovor = `Данас, ${formatDatum(z.datum_jul)}, записах: „${citat}“`;
    } else {
      odgovor = `О томе сам писала ${formatDatum(z.datum_jul)}, у ${z.mesto === 'Ћуприја' ? 'Ћуприји' : 'Београду'}: „${citat}“`;
      if (drugi) {
        const z2 = zapisPoId.get(drugi.entry_id);
        odgovor += ` А ${formatDatum(z2.datum_jul)} забележих и ово: „${prveRecenice(drugi.tekst, 2, 260)}“`;
      }
    }
    odgovor += `\n[[ИЗВОРИ: ${ids.join(', ')}]]`;
  }
  if (jeEngleski(pitanje)) odgovor = '(Mock mode — no model; the passage is shown in the original.) ' + odgovor;
  else if (pismo(pitanje) === 'lat') odgovor = cirULat(odgovor).replace('[[IZVORI', '[[ИЗВОРИ');
  for (const rec of odgovor.split(/(?<=\s)/)) {
    yield rec;
    await cekaj(18);
  }
}

// ---------- anthropic ----------

let klijentAnthropic = null;
let AnthropicKlasa = null;

async function anthropicKlijent() {
  if (!klijentAnthropic) {
    AnthropicKlasa = (await import('@anthropic-ai/sdk')).default;
    try {
      klijentAnthropic = new AnthropicKlasa(); // ključ iz okruženja (ANTHROPIC_API_KEY) ili `ant auth login` profila
    } catch {
      throw new GreskaLLM('Nedostaje API ključ: upišite ANTHROPIC_API_KEY u .env (ili vratite LLM_PROVIDER=mock).', 'kljuc');
    }
  }
  return klijentAnthropic;
}

// modeli koji podržavaju serversko prebacivanje na rezervni model kad zahtev bude odbijen
const RE_FALLBACK = /^claude-(fable-5-[12]|opus-5(-5)?|sonnet-5-5)$/;

async function* anthropic({ system, messages, signal }) {
  const model = process.env.LLM_MODEL;
  if (!model) throw new GreskaLLM('U .env nije podešen LLM_MODEL (npr. claude-opus-5-5).', 'podesavanje');
  const klijent = await anthropicKlijent();
  const A = AnthropicKlasa;

  const parametri = {
    model,
    // razmišljanje modela troši iste tokene, pa je granica šira od ~500 tokena samog odgovora;
    // dužinu odgovora određuje prompt (do 150 reči)
    max_tokens: Number(process.env.LLM_MAX_TOKENS) || 4000,
    system,
    messages,
  };
  if (process.env.LLM_EFFORT) parametri.output_config = { effort: process.env.LLM_EFFORT };
  // temperatura samo ako je izričito zadata: noviji modeli (Opus 4.7+) je odbijaju sa greškom 400
  if (process.env.LLM_TEMPERATURE) parametri.temperature = Number(process.env.LLM_TEMPERATURE);

  const saRezervom = RE_FALLBACK.test(model) && process.env.LLM_FALLBACKS !== 'off';
  const pokreni = (rezerva) => (rezerva
    ? klijent.beta.messages.stream({ ...parametri, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
    : klijent.messages.stream(parametri, { signal }));

  let poslato = false;
  for (const rezerva of saRezervom ? [true, false] : [false]) {
    try {
      const tok = pokreni(rezerva);
      for await (const dogadjaj of tok) {
        if (dogadjaj.type === 'content_block_delta' && dogadjaj.delta.type === 'text_delta') {
          poslato = true;
          yield dogadjaj.delta.text;
        }
      }
      const poruka = await tok.finalMessage();
      if (poruka.stop_reason === 'refusal') {
        throw new GreskaLLM('Model je odbio da odgovori na ovo pitanje.', 'odbijeno');
      }
      return;
    } catch (e) {
      if (e instanceof GreskaLLM) throw e;
      // ako sam parametar `fallbacks` nije prihvaćen, pokušaj još jednom bez njega
      if (rezerva && !poslato && e instanceof A.BadRequestError) continue;
      if (e instanceof A.AuthenticationError) throw new GreskaLLM('API ključ nije ispravan ili nedostaje (ANTHROPIC_API_KEY u .env).', 'kljuc');
      if (e instanceof A.RateLimitError) throw new GreskaLLM('Previše zahteva ka modelu — pokušajte za trenutak.', 'limit');
      if (e instanceof A.BadRequestError) throw new GreskaLLM(`Model je odbio zahtev (400): ${e.message}`, 'zahtev');
      if (e instanceof A.APIConnectionError) throw new GreskaLLM('Nema veze sa modelom.', 'veza');
      if (e instanceof A.APIError) throw new GreskaLLM(`Greška modela (${e.status}).`, 'api');
      // ostale greške SDK-a pre slanja zahteva: tipično nema ključa (ANTHROPIC_API_KEY)
      if (e instanceof A.AnthropicError) throw new GreskaLLM('Model nije podešen: upišite ANTHROPIC_API_KEY u .env (ili vratite LLM_PROVIDER=mock).', 'kljuc');
      throw e;
    }
  }
}

// ---------- ollama (opciono) ----------

async function* ollama({ system, messages, signal }) {
  const baza = process.env.OLLAMA_URL || 'http://localhost:11434';
  const model = process.env.OLLAMA_MODEL || process.env.LLM_MODEL;
  if (!model) throw new GreskaLLM('U .env nije podešen OLLAMA_MODEL.', 'podesavanje');
  let odgovor;
  try {
    odgovor = await fetch(`${baza}/api/chat`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: true,
        options: { temperature: Number(process.env.LLM_TEMPERATURE) || 0.4 },
        messages: [{ role: 'system', content: system.map((b) => b.text).join('\n\n') }, ...messages],
      }),
    });
  } catch {
    throw new GreskaLLM(`Ollama nije dostupna na ${baza}.`, 'veza');
  }
  if (!odgovor.ok) throw new GreskaLLM(`Ollama greška (${odgovor.status}).`, 'api');
  const dekoder = new TextDecoder();
  let ostatak = '';
  for await (const komad of odgovor.body) {
    ostatak += dekoder.decode(komad, { stream: true });
    const redovi = ostatak.split('\n');
    ostatak = redovi.pop();
    for (const red of redovi) {
      if (!red.trim()) continue;
      const d = JSON.parse(red);
      if (d.message?.content) yield d.message.content;
    }
  }
}

// ---------- zajedničko ----------

export class GreskaLLM extends Error {
  constructor(poruka, vrsta) {
    super(poruka);
    this.vrsta = vrsta;
  }
}

const PROVAJDERI = { mock, anthropic, ollama };

/** Provajderi koje je moguće izabrati (mock uvek; ostali ako su podešeni u .env). */
export function dostupniProvajderi() {
  const lista = ['mock'];
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.LLM_PROVIDER === 'anthropic') lista.push('anthropic');
  if (process.env.OLLAMA_MODEL || process.env.LLM_PROVIDER === 'ollama') lista.push('ollama');
  return lista;
}

export function podrazumevaniProvajder() {
  const p = (process.env.LLM_PROVIDER || 'mock').toLowerCase();
  return PROVAJDERI[p] ? p : 'mock';
}

/**
 * @param {string} provajder
 * @param {object} ulaz  {system, messages, rezim, pitanje, odlomci, zapisPoId, dan, signal}
 * @returns {AsyncGenerator<string>}
 */
export function generisi(provajder, ulaz) {
  const f = PROVAJDERI[provajder];
  if (!f) throw new GreskaLLM(`Nepoznat provajder: ${provajder}`, 'podesavanje');
  return f(ulaz);
}

