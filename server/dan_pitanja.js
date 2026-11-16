// Ponuđena pitanja za režim „Један дан“: nude se samo ona o kojima zapis izabranog dana zaista govori.
// Svako pitanje ima okidač (regex nad tekstom zapisa); mesto pogotka određuje i odlomak koji se navodi u odgovoru.
//
// Proba:  node server/dan_pitanja.js            (koliko dana pokriva svako pitanje + po jedan uzorak)
//         node server/dan_pitanja.js 1917-03-14 (pitanja za taj dan)

import { pathToFileURL } from 'node:url';
import { zapisi, odlomci, normPitanje, prozorOko } from './search.js';
import { latUCir, imaLatinicu } from './translit.js';

export const PITANJE_OPSTE = 'Шта се данас десило?';

// granice reči za ćirilicu (\b ne radi sa ćirilicom)
const P = '(?<![\\p{L}])';
const K = '(?![\\p{L}])';
const re = (izraz) => new RegExp(izraz, 'u');
const rec = (izraz) => re(`${P}(?:${izraz})${K}`);       // cela reč
const koren = (izraz) => re(`${P}(?:${izraz})\\p{L}*`);  // početak reči

/** Redosled = prednost pri izboru (prvo ono što je za taj dan najodređenije). */
const KATALOG = [
  // porodica
  { id: 'nikola-vesti', pitanje: 'Има ли вести од Николе?', re: re(`${P}(?:Никол|Ниџ)\\p{L}*[^.!?]{0,120}?${P}(?:писм|карт[аеуио]|депеш|јави|јавља|новац|новц|вест)|${P}(?:писм|карт[аеуио]|депеш|вест)\\p{L}*[^.!?]{0,80}?${P}(?:Никол|Ниџ)`) },
  { id: 'nikola', pitanje: 'Шта сте данас записали о Николи?', re: koren('Никол|Ниџ'), osim: 'nikola-vesti' },
  { id: 'dragan', pitanje: 'Како је Драган?', re: koren('Драган') },
  { id: 'migod', pitanje: 'Како је Мигод?', re: koren('Мигод') },
  { id: 'joca', pitanje: 'Како је Јоца?', re: rec('Јоц[аеуио]|Јоцом') },
  { id: 'andja', pitanje: 'Како је Анђа?', re: rec('Анђ[аеуио]|Анђом|Анђиц[аеуио]') },
  { id: 'nada', pitanje: 'Како је мала Нада?', re: rec('Над[аеуио]|Надом|Надиц[аеуио]|Надицом') },
  { id: 'deca', pitanje: 'Како су деца?', re: rec('дец[аеуио]|децом|дечиц[аеуио]|дечицом'), osim: ['dragan', 'migod', 'joca', 'andja', 'nada'], najvise: 1 },
  { id: 'mama', pitanje: 'Шта сте данас записали о мами?', re: rec('мам[аеуио]|мамом|мамин\\p{L}*') },
  { id: 'rojka', pitanje: 'Шта је данас било с Ројком?', re: koren('Ројк|Радојк') },
  { id: 'anka', pitanje: 'Шта је данас било с Анком?', re: rec('Анк[аеуио]|Анком') },
  { id: 'braca', pitanje: 'Шта се чује о Вашој браћи?', re: re(`${P}(?:Драгољуб|Момчил)\\p{L}*|${P}(?:Мит[аеуио]|Митом)${K}`) },

  // zdravlje i smrt
  { id: 'bolest', pitanje: 'Да ли је неко болестан?', re: koren('болес|болу|разбол|грозниц|кашљ|кашаљ|температур') },
  { id: 'smrt', pitanje: 'Какве су тужне вести?', re: koren('умр[ело]|умир|сахран|погреб|погин|гробљ') },

  // hrana, novac, ogrev
  { id: 'hleb', pitanje: 'Има ли хлеба и брашна?', re: koren('хлеб|хлеп|леба|лебац|брашн') },
  { id: 'pijaca', pitanje: 'Шта данас има на пијаци?', re: koren('пијац') },
  { id: 'cene', pitanje: 'Колико шта данас кошта?', re: re(`\\d[^.!?]{0,25}?${P}(?:круна|круне|кр\\.|динар|пара)|${P}(?:кошта|скуп(?:о|а|оћ)|цен[аеу])\\p{L}*`) },
  { id: 'jelo', pitanje: 'Шта данас има за јело?', re: re(`${P}(?:ручак|ручк|вечер[аеу]|доруч|млек|шећер|кромпир|пасуљ|јаја|маст|масти|месо|меса)\\p{L}*`), osim: ['hleb', 'pijaca'] },
  { id: 'novac', pitanje: 'Како стојите с новцем?', re: koren('новац|новц|зајм|дуг[ау]|плат[аеу]') , osim: 'cene' },
  { id: 'drva', pitanje: 'Имате ли чиме да ложите?', re: rec('дрв[аои]|дрвима|угаљ|угља|угљем|ложи\\p{L}*|огрев\\p{L}*') },
  { id: 'vreme', pitanje: 'Какво је данас време?', re: koren('снег|мраз|киш[аеу]|хладно|зима је|врућин|сунц|кошав|ветар|олуј') },

  // pisma i vesti
  { id: 'pismo', pitanje: 'Да ли је данас стигло неко писмо?', re: koren('писм|дописн|депеш'), osim: 'nikola-vesti' },
  { id: 'crveni-krst', pitanje: 'Шта стиже преко Швајцарске и Црвеног крста?', re: koren('Швајцарск|Црвен\\p{L}* крст|Женев') },
  { id: 'novine', pitanje: 'Шта пишу данашње новине?', re: koren('новин|Београдске новине|телеграм') },
  { id: 'glasine', pitanje: 'Шта се данас прича по вароши?', re: re(`${P}(?:прича се|причају|чује се|кажу|говори се|гласов\\p{L}*|шапу[ћт]\\p{L}*)`) },
  { id: 'front', pitanje: 'Какве су вести са фронта?', re: koren('фронт|Солун|Битољ|Рус[иа]|Румун|Француз|Енглез|Италијан|савезни|офанзив') },
  { id: 'mir', pitanje: 'Говори ли се о миру?', re: re(`(?<!${P}(?:на|у|с) )${P}(?:мир|мира|миру|примирј\\p{L}*)${K}`) },
  { id: 'zarobljenici', pitanje: 'Шта се чује о заробљеницима и интерниранима?', re: koren('заробљ|интернир|логор') },

  // okupatori
  { id: 'nemci', pitanje: 'Шта се данас чује о Немцима?', re: koren('Немц|Немац|Немачк|немачк') },
  { id: 'bugari', pitanje: 'Шта се чује о Бугарима?', re: koren('Бугар|бугарск') },
  { id: 'austrijanci', pitanje: 'Шта се чује о Аустријанцима?', re: koren('Аустриј|аустриј') },
  { id: 'naredbe', pitanje: 'Какве су нове наредбе власти?', re: koren('наредб|наређ|забран|комендант|плакат') },
  { id: 'rekvizicija', pitanje: 'Шта су данас узимали и претресали?', re: koren('реквизи|реквир|претрес|одузе|одузим|попис') },
  { id: 'vojska', pitanje: 'Шта се то чује — топови, аероплани?', re: koren('аероплан|бомб|топов|пуцњ|пуца') },
  { id: 'nasi', pitanje: 'Надате ли се ослобођењу?', re: re(`${P}(?:наш[аеи] војск\\p{L}*|наши долазе|ослобо\\p{L}*|српск\\p{L}* војск\\p{L}*)`) },

  // svakodnevica
  { id: 'praznik', pitanje: 'Како сте провели данашњи празник?', uslov: (z) => Boolean(z.praznik), re: koren('празни|слав|Божић|Ускрс|Васкрс|Бадњ|цркв|литургиј|Свет|Св\\.') },
  { id: 'crkva', pitanje: 'Шта је данас било у цркви?', re: koren('цркв|литургиј|свештени|парастос'), osim: 'praznik' },
  { id: 'slava', pitanje: 'Шта сте записали о слави и празницима?', re: koren('слав[аеуи]|Божић|Ускрс|Васкрс|Бадњ'), osim: 'praznik' },
  { id: 'skola', pitanje: 'Како је деци у школи?', re: koren('школ|учитељ|гимназиј') },
  { id: 'gosti', pitanje: 'Ко Вам је данас долазио?', re: re(`${P}(?:дође нам|дођоше нам|посети\\p{L}*|у посет\\p{L}*|гост\\p{L}*|сврати\\p{L}*|сврат[ио]\\p{L}*)`) },
  { id: 'stan', pitanje: 'Шта је са станом?', re: rec('стан|стана|стану|станом|кириј\\p{L}*|газдариц\\p{L}*|сели\\p{L}*|сеоб\\p{L}*') },
  { id: 'san', pitanje: 'Шта сте ноћас сањали?', re: re(`${P}(?:сањах|сањала сам|сам сањала|уснила|усних|уснух|у сну|сан ми)`) },
  { id: 'strah', pitanje: 'Чега се данас бојите?', re: re(`${P}(?:бојим се|бојах се|страх ме|страх ми|стрепим|уплаших|уплашила сам|у страху|страхујем)`) },
  { id: 'tuga', pitanje: 'Шта Вас данас највише брине?', re: re(`${P}(?:бринем|брижна|бриг[аеу]|плаках|плачем|плакала сам|тужна сам)`) },
  { id: 'nada-se', pitanje: 'Чему се данас надате?', re: re(`${P}(?:надам се|надамо се|надах се|надањ\\p{L}*|уздам се|нада ме)`) },
];

const PO_PITANJU = new Map(KATALOG.map((k) => [normPitanje(k.pitanje), k]));
const TEKST = new Map(zapisi.map((z) => [z.id, z.tekst.replace(/\s+/g, ' ')]));

function pogodak(k, z) {
  if (k.uslov && !k.uslov(z)) return null;
  const m = TEKST.get(z.id).match(k.re);
  return m ? m[0] : null;
}

/** Pitanja za zapis: uvek opšte, zatim ona čiji okidač postoji u tekstu (najviše `n`), raspoređena po dnevniku. */
export function pitanjaZaZapis(z, n = 8) {
  const tekst = TEKST.get(z.id);
  const nadjena = [];
  for (const k of KATALOG) {
    if (k.uslov && !k.uslov(z)) continue;
    const m = tekst.match(k.re);
    if (m) nadjena.push({ k, poz: m.index });
  }
  const ima = new Set(nadjena.map((x) => x.k.id));
  // „osim“: opštije pitanje se ne nudi ako je za isti dan već ponuđeno određenije
  let lista = nadjena.filter(({ k }) => {
    if (!k.osim) return true;
    const drugi = [].concat(k.osim).filter((id) => ima.has(id)).length;
    return drugi <= (k.najvise ?? 0);
  });
  // ako ih je previše: uzmi ravnomerno po redosledu pominjanja u zapisu, da pokriju ceo dan
  if (lista.length > n) {
    lista.sort((a, b) => a.poz - b.poz);
    const korak = lista.length / n;
    lista = Array.from({ length: n }, (_, i) => lista[Math.floor(i * korak)]);
  }
  lista.sort((a, b) => a.poz - b.poz);
  return [PITANJE_OPSTE, ...lista.map((x) => x.k.pitanje)];
}

/**
 * Ako je `pitanje` jedno od ponuđenih za dan i zapis o tome govori: odlomak zapisa u kome je pogodak
 * i isečak (do 3 rečenice) oko njega. Inače null.
 */
export function odlomakZaPitanje(pitanje, z) {
  const cir = imaLatinicu(pitanje) ? latUCir(pitanje) : pitanje;
  const k = PO_PITANJU.get(normPitanje(cir));
  if (!k || !pogodak(k, z)) return null;
  for (const o of odlomci) {
    if (o.entry_id !== z.id) continue;
    const ravno = o.tekst.replace(/\s+/g, ' ');
    const m = ravno.match(k.re);
    if (m) return { odlomak: o, fraza: m[0], isecak: prozorOko(ravno, m[0]).trim() };
  }
  return null;
}

// ---------- CLI proba ----------
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dan = process.argv[2];
  if (dan) {
    const z = zapisi.find((x) => x.datum_jul === dan);
    if (!z) console.log('Nema zapisa za taj dan.');
    else for (const p of pitanjaZaZapis(z)) console.log(p, '→', (odlomakZaPitanje(p, z)?.isecak || '(ceo zapis)').slice(0, 220));
  } else {
    const broj = zapisi.map((z) => pitanjaZaZapis(z, 99).length - 1);
    console.log(`zapisa: ${zapisi.length}; bez posebnog pitanja: ${broj.filter((b) => b === 0).length}; prosek pitanja: ${(broj.reduce((a, b) => a + b, 0) / broj.length).toFixed(1)}`);
    for (const k of KATALOG) {
      const dani = zapisi.filter((z) => pogodak(k, z));
      const uz = dani[Math.floor(Math.random() * dani.length)];
      console.log(`${String(dani.length).padStart(4)}  ${k.pitanje}  | ${uz ? `${uz.id}: …${odlomakZaPitanje(k.pitanje, uz)?.isecak.slice(0, 160)}` : ''}`);
    }
  }
}
