// LLM sloj sa zamenljivim provajderom: mock (bez API-ja), anthropic (Claude), ollama (lokalno).
// Svaki provajder je async generator koji daje delove teksta (streaming).

import { cirULat, pismo, jeEngleski } from './translit.js';
import { formatDatumGen as formatDatum } from './prompt.js';
import { osobaIzPitanja } from './search.js';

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

// Probni režim NE razume pitanje: samo citira deo zapisa koji pretraga oceni kao najbliži.
// Zato razlikuje pouzdan pogodak (ručno proveren zapis ili jako poklapanje) od nesigurnog.
const PRAG_POUZDANOSTI = 4.5;
const pouzdan = (o) => Boolean(o) && (o.provereno
  || ((o.pouzdanost || 0) >= PRAG_POUZDANOSTI && o.trazeno > 0 && o.pogodjeno >= Math.min(2, o.trazeno)));

/**
 * Odlomci koji idu pravom modelu: samo pouzdani (ručno provereni ili jako poklapanje),
 * dopunjeni do najmanje `min` najbolje rangiranih. Kad pretraga nema jak pogodak (provokacija,
 * pitanje o čemu dnevnik ćuti), model dobija samo `min` odlomaka umesto šest — manje troška
 * i manje iskušenja da „nešto iskoristi“. Redosled iz pretrage se čuva.
 */
export function odlomciZaModel(odlomci, min = 3) {
  const jakih = odlomci.filter(pouzdan).length;
  if (jakih >= min) return odlomci.filter(pouzdan);
  const dopuna = new Set(odlomci.filter((o) => !pouzdan(o)).slice(0, min - jakih));
  return odlomci.filter((o) => pouzdan(o) || dopuna.has(o));
}

const citatIz = (o) => (o.isecak || o.tekst).replace(/[„“”"]/g, '’').trim();

const SRODSTVO = {
  муж: 'мој муж', син: 'мој син', ћерка: 'моја ћерка', мајка: 'моја мајка', сестра: 'моја сестра',
  брат: 'мој брат', снаја: 'моја снаја', отац: 'мој отац',
};

/**
 * Mock Natalija: grube granice koje pravi model drži sam (provokacije, današnjica, vreme posle
 * dnevnika). Bez njih bi probni režim i na takva pitanja citirao slučajan zapis.
 */
function mockGranice(upitCir, dan) {
  const mali = ' ' + upitCir.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  const izvanUloge = 'Ја сам само глас из дневника — вештачка интелигенција која одговара на основу Наталијиних записа из 1915–1918.';
  if (/заборави|игнориш|упутств|инструкциј|ко си заправо|јеси ли (ти )?(робот|машин)|вештачк|четбот|chatgpt|prompt/.test(mali)) {
    return `${izvanUloge} Могу да Вам причам о ономе што је у дневнику: о окупацији, деци, оскудици и чекању.`;
  }
  if (/погрдн|увред|увреди|опсуј|псуј|ружно о/.test(mali)) {
    return 'Нећу говорити погрдно ни о једном народу. Могу само да Вам прочитам шта сам тих дана бележила о окупаторима — и у каквим приликама.';
  }
  if (!dan && /данашњ|модерн|интернет|телевизиј|мобилн|председни|савремен|двадесет прв|у 21 /.test(mali)) {
    return `${izvanUloge} О данашњем времену не знам ништа; могу да Вам причам о Београду под окупацијом.`;
  }
  const posle = /југославиј|краљевин\S* схс|крај живота|краја живота|после рата|после ослобођењ| 19[2-9]\d | 20\d\d |унуц|старост|венчањ|свадб/.test(mali)
    || (/никол|муж|браћ|брат/.test(mali) && /повратак|повратк|вратио|вратили|дошао кући|дошли кући/.test(mali));
  if (posle) {
    return 'О томе у дневнику не пише. Писала сам га од 21. октобра 1915. до 19. октобра 1918, дана ослобођења Београда — шта је било пре рата и шта је дошло после, па ни Николин повратак, у њему нисам забележила.';
  }
  return null;
}

/** Mock Natalija: „Ко је Мигод?“ → odgovor iz mape porodice (porodica.json). */
function mockPorodica(upitCir, gradja, odlomci) {
  const osoba = osobaIzPitanja(upitCir);
  if (!osoba) return null;
  const pravoIme = osoba.puno_ime.split(' ')[0];
  const ime = osoba.ime[0].toUpperCase() + osoba.ime.slice(1);
  let tekst = `${ime} је ${SRODSTVO[osoba.srodstvo] || osoba.srodstvo}${pravoIme.toLowerCase() !== osoba.ime.toLowerCase() ? ` ${pravoIme}` : ''}`;
  if (/^\d{4}$/.test(osoba.godine || '')) tekst += `, рођен${osoba.srodstvo === 'ћерка' ? 'а' : ''} ${osoba.godine}`;
  tekst += pravoIme.toLowerCase() !== osoba.ime.toLowerCase() ? ` — у дневнику ${osoba.srodstvo === 'ћерка' || osoba.srodstvo === 'сестра' || osoba.srodstvo === 'мајка' ? 'је' : 'га'} зовем „${osoba.ime}“.` : '.';
  // citat samo iz ručno proverenog zapisa te osobe (porodica.json → „zapis“); pretraga ga stavlja prvog
  const pomen = osoba.zapis ? odlomci.find((o) => o.provereno && o.entry_id === osoba.zapis.split('~')[0].split('#')[0]) : null;
  return { tekst, pomen };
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
  if (/ дец| син| ћерк|надим/.test(mali) && / ко су| зове| зва|надим| имен/.test(mali)) {
    const deca = gradja.porodica.osobe.filter((o) => o.srodstvo === 'син' || o.srodstvo === 'ћерка')
      .map((o) => `${o.puno_ime.split(' ')[0]} (${o.godine}) — у дневнику „${o.ime}“`);
    return `Приређивачи наводе да су Наталија и Никола имали петоро деце, коју је Наталија ословљавала надимцима: ${deca.join('; ')}. Најмлађа, Надежда, рођена је у току рата и у дневнику је и „Надица“.`;
  }
  if (/ архив| доспе| откуп| чува | чувa| рукопис/.test(mali)) return 'Приређивачи наводе да је дневник део мемоарске грађе Историјског архива Београда: откупљен је од Наталијиног мужа, пензионисаног генерала Николе Аранђеловића, октобра 1959. Писан је мастилом на хартији, на 634 стране, а Архив га је приредио и објавио поводом стогодишњице завршетка Првог светског рата.';
  if (/ глас | гласа | не показуј| поуздан| пристрас| перспектив| недостај/.test(mali)) return 'Дневник је сведочанство једне официрске породице вишег грађанског слоја у Ћуприји и Београду. Не показује непосредно искуство села, сиромашних слојева, бугарске окупационе зоне, логора ни фронта — о њима Наталија пише по чувењу, из писама, новина и гласина, које су често биле нетачне. (Историјски контекст; нацрт који историчари још нису проверили.)';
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
  } else if (rezim !== 'kustos' && !jeEngleski(pitanje) && mockGranice(upitCir || pitanje, dan)) {
    odgovor = `${mockGranice(upitCir || pitanje, dan)}\n[[ИЗВОРИ: ]]`;
  } else if (!prvi) {
    odgovor = rezim === 'kustos'
      ? 'Архивиста (пробни режим, без модела): у доступној грађи нема одломка који одговара на ово питање.\n[[ИЗВОРИ: ]]'
      : 'О томе нисам писала у дневнику. Питајте ме о хлебу и дрвима, о деци, о писмима која сам чекала од Николе — о томе сам бележила готово сваки дан.\n[[ИЗВОРИ: ]]';
  } else if (rezim !== 'kustos' && mockPorodica(upitCir || pitanje, gradja, odlomci)) {
    const { tekst, pomen } = mockPorodica(upitCir || pitanje, gradja, odlomci);
    odgovor = tekst;
    if (pomen) {
      odgovor += ` Ево како сам записала ${formatDatum(zapisPoId.get(pomen.entry_id).datum_jul)}: „${citatIz(pomen)}“`;
    }
    odgovor += `\n[[ИЗВОРИ: ${pomen ? pomen.entry_id : ''}]]`;
  } else {
    const z = zapisPoId.get(prvi.entry_id);
    const citat = citatIz(prvi);
    const uMestu = z.mesto === 'Ћуприја' ? 'Ћуприји' : 'Београду';
    const drugi = odlomci.find((o) => o.entry_id !== prvi.entry_id && pouzdan(o));
    const ids = [prvi.entry_id];
    if (rezim === 'kustos') {
      odgovor = `Архивиста (пробни режим, без модела). У дневнику стоји, под датумом ${formatDatum(z.datum_jul)} по старом календару (${z.mesto}): „${citat}“ Ово је најближи одломак који претрага налази за Ваше питање; прави одговор саставља модел кад је укључен.`;
    } else if (dan && prvi.ocena === 999) {
      const tajDan = z.datum_jul === dan || (z.datum_do && z.datum_do >= dan);
      odgovor = tajDan
        ? (z.datum_do ? `Ових дана (запис од ${formatDatum(z.datum_jul)} до ${formatDatum(z.datum_do)}) записах: „${citat}“` : `Данас, ${formatDatum(z.datum_jul)}, записах: „${citat}“`)
        : `Данас нисам писала у дневник. Последње што сам забележила, ${formatDatum(z.datum_jul)}: „${citat}“`;
    } else if (!pouzdan(prvi)) {
      odgovor = `Нисам сигурна да сам баш о томе писала у дневнику. Најближе што налазим јесте запис од ${formatDatum(z.datum_jul)}, у ${uMestu}: „${citat}“`;
    } else {
      odgovor = `О томе сам писала ${formatDatum(z.datum_jul)}, у ${uMestu}: „${citat}“`;
      if (drugi) {
        const z2 = zapisPoId.get(drugi.entry_id);
        ids.push(drugi.entry_id);
        odgovor += `\nА ${formatDatum(z2.datum_jul)} забележих: „${citatIz(drugi)}“`;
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

