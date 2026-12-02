// Express server: API + statički frontend. Bez stanja — istoriju razgovora šalje klijent.

import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trazi, zapisi, zapisPoId, odlomci as sviOdlomci, teme, predlozi as sviPredlozi, prozorOko, normPitanje, recenice } from './search.js';
import { formatDatum, gradja, PRVI_DAN, POSLEDNJI_DAN } from './prompt.js';
import { generisi, propustiTok, izdvojIzvore, dostupniProvajderi, podrazumevaniProvajder, GreskaLLM } from './llm.js';
import { pitanjaZaZapis } from './dan_pitanja.js';
import { latUCir, cirULat, pismo, imaLatinicu, jeEngleski } from './translit.js';
import { poveziPregled } from './pregled.js';
import { pripremiUlaz, zapisZaDan } from './ulaz.js';
import { proveriOdgovorModela, odgovoriProvereno } from './provera.js';
import { poveziPretragu } from './pretraga.js';

const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(KOREN, 'data');
const PORT = Number(process.env.PORT) || 3100;
const REZIMI = new Set(['razgovor', 'dan', 'teme', 'kustos']);
const temaPoId = new Map(teme.map((t) => [t.id, t]));

// ponuđena pitanja: obična (Natalija) i Kustosova; ona sa poljem „odgovor“ imaju gotov, unapred napisan odgovor
const predlozi = sviPredlozi.filter((p) => p.rezim !== 'kustos');
const predloziKustos = sviPredlozi.filter((p) => p.rezim === 'kustos');
const GOTOVI = new Map(sviPredlozi.filter((p) => p.odgovor).map((p) => [normPitanje(p.pitanje), p]));

/** Gotov odgovor za ponuđeno pitanje (ne u režimu „Један дан“ — tamo važi horizont izabranog dana). */
function nadjiGotov(telo, pitanje, rezim, upitCir) {
  if (process.env.GOTOVI_ODGOVORI === 'off' || telo.gotovi === false || rezim === 'dan' || jeEngleski(pitanje)) return null;
  const g = GOTOVI.get(normPitanje(upitCir));
  if (!g) return null;
  return (g.rezim === 'kustos') === (rezim === 'kustos') ? g : null;
}

async function skupi(tok) {
  let s = '';
  for await (const deo of tok) s += deo;
  return s;
}

/** Dnevnik provera (data/provera.jsonl): svako pitanje pravom modelu, ishod i odbijene tvrdnje — za pregled. */
function zapisiProveru(zapis) {
  try {
    fs.appendFileSync(path.join(DATA, 'provera.jsonl'), JSON.stringify({ vreme: new Date().toISOString(), ...zapis }) + '\n', 'utf8');
  } catch (e) {
    console.error('Dnevnik provera nije upisan:', e.message);
  }
}

/** Gotov odgovor se šalje reč po reč, kao i odgovor modela (isti prikaz u interfejsu). */
async function* tokReci(tekst) {
  for (const rec of tekst.split(/(?<=\s)/)) {
    yield rec;
    await new Promise((r) => setTimeout(r, 12));
  }
}

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
app.use(express.json({ limit: '200kb' }));

// ---------- ograničenje broja poruka po IP adresi (30 / 10 min) ----------
const LIMIT = { broj: 30, prozorMs: 10 * 60 * 1000 };
const poseteIP = new Map();
function ogranici(req, res, next) {
  const sad = Date.now();
  const ip = req.ip || 'nepoznat';
  // lokalni razvoj i stranica /test (32 pitanja zaredom) nisu ograničeni; iza reverznog
  // proksija postavite TRUST_PROXY=1 da bi se videla prava adresa posetioca
  if (!process.env.TRUST_PROXY && /^(::1|127\.|::ffff:127\.)/.test(ip)) {
    next();
    return;
  }
  const skoro = (poseteIP.get(ip) || []).filter((t) => sad - t < LIMIT.prozorMs);
  if (skoro.length >= LIMIT.broj) {
    res.status(429).json({ greska: 'Много питања за кратко време — предахните па наставите за који минут.' });
    return;
  }
  skoro.push(sad);
  poseteIP.set(ip, skoro);
  next();
}
setInterval(() => {
  const sad = Date.now();
  for (const [ip, t] of poseteIP) if (!t.some((x) => sad - x < LIMIT.prozorMs)) poseteIP.delete(ip);
}, 60 * 1000).unref();

// ---------- pomoćne ----------
const jeDatum = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));


/** Isečak (do 3 rečenice) za karticu izvora: oko citata iz odgovora, zatim oko proverene fraze, inače najbolji prozor iz pretrage. */
function izvuciOdlomak(delovi, odgovorCir, fraza) {
  const citati = [...odgovorCir.matchAll(/[„"“]([^„“”"]{12,})[“”"]/g)].map((m) => m[1].trim().slice(0, 40));
  for (const c of citati) {
    const o = delovi.find((d) => d.tekst.replace(/\n/g, ' ').includes(c));
    if (o) return prozorOko(o.tekst, c);
  }
  if (fraza) {
    const o = delovi.find((d) => d.tekst.includes(fraza));
    if (o) return prozorOko(o.tekst, fraza);
  }
  return delovi[0]?.isecak || recenice(delovi[0]?.tekst || '').slice(0, 3).join('').trim();
}

function karticaIzvora(id, prosledjeni, odgovorCir, fraza = null) {
  const z = zapisPoId.get(id);
  // gotov odgovor citira ceo zapis, pa se citat traži u svim njegovim odlomcima
  let delovi = fraza === null ? prosledjeni.filter((o) => o.entry_id === id) : [];
  if (!delovi.length) delovi = sviOdlomci.filter((o) => o.entry_id === id);
  return {
    id: z.id,
    datum_jul: z.datum_jul,
    datum_do: z.datum_do,
    datum_greg: z.datum_greg,
    datum_tekst: formatDatum(z.datum_jul),
    datum_greg_tekst: formatDatum(z.datum_greg),
    dan: z.dan,
    praznik: z.praznik,
    mesto: z.mesto,
    strana_od: z.strana_od,
    strana_do: z.strana_do,
    odlomak: izvuciOdlomak(delovi, odgovorCir, fraza),
  };
}

function predloziZaTemu(temaId, n = 3, izuzmi = '') {
  let lista = predlozi.filter((p) => p.tema === temaId && p.pitanje !== izuzmi);
  if (lista.length < n) lista = lista.concat(predlozi.filter((p) => p.tema !== temaId && p.pitanje !== izuzmi));
  return lista.map((p) => ({ p, r: Math.random() })).sort((a, b) => a.r - b.r).slice(0, n).map((x) => x.p.pitanje);
}

// ---------- rute ----------
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    zapisa: zapisi.length,
    odlomaka: sviOdlomci.length,
    provajder: podrazumevaniProvajder(),
    provajderi: dostupniProvajderi(),
    model: process.env.LLM_MODEL || null,
  });
});

app.get('/api/postavka', (_req, res) => {
  // portret dodaje korisnik: public/img/portret.(jpg|jpeg|png|webp)
  const portret = ['jpg', 'jpeg', 'png', 'webp'].map((e) => `portret.${e}`).find((f) => fs.existsSync(path.join(KOREN, 'public', 'img', f)));
  res.json({
    portret: portret ? `/img/${portret}` : null,
    provajder: podrazumevaniProvajder(),
    provajderi: dostupniProvajderi(),
    // polje za slobodno pitanje: bez modela (mock) je sakriveno, osim ako se izričito traži SLOBODAN_UNOS=on
    slobodanUnos: process.env.SLOBODAN_UNOS === 'on' || (process.env.SLOBODAN_UNOS !== 'off' && podrazumevaniProvajder() !== 'mock'),
  });
});

app.get('/api/kalendar', (_req, res) => {
  const meseci = new Map();
  for (const z of zapisi) {
    const m = z.datum_jul.slice(0, 7);
    if (!meseci.has(m)) meseci.set(m, { mesec: m, broj: 0, mesto: z.mesto, dani: [] });
    const x = meseci.get(m);
    x.broj++;
    x.dani.push({ d: Number(z.datum_jul.slice(8, 10)), id: z.id, do: z.datum_do ? Number(z.datum_do.slice(8, 10)) : undefined });
  }
  res.json({ prvi: PRVI_DAN, poslednji: POSLEDNJI_DAN, ukupno: zapisi.length, meseci: [...meseci.values()] });
});

app.get('/api/teme', (_req, res) => {
  res.json(teme.map((t) => ({
    id: t.id, naziv: t.naziv, ikona: t.ikona, opis: t.opis, pitanje: t.pitanje,
    broj: zapisi.filter((z) => z.teme.includes(t.id)).length,
  })));
});

/** Rečnik za objašnjenja u zapisu: pojmovnik i članovi porodice (sa oblicima u kojima se javljaju u tekstu). */
app.get('/api/recnik', (_req, res) => {
  res.json({
    pojmovnik: gradja.pojmovnik.map((p) => ({ rec: p.rec, oblici: p.oblici || [p.rec], znacenje: p.znacenje, izvor: p.izvor })),
    porodica: gradja.porodica.osobe.map((o) => ({
      ime: o.ime, puno_ime: o.puno_ime, srodstvo: o.srodstvo, godine: o.godine || null, opis: o.opis, oblici: o.oblici || [o.ime],
    })),
  });
});

app.get('/api/predlozi', (req, res) => {
  const tema = String(req.query.tema || '');
  if (tema && temaPoId.has(tema)) res.json({ tema, pitanja: predloziZaTemu(tema, 3) });
  else res.json({ tema: null, pitanja: predlozi.filter((p) => p.pocetni).map((p) => p.pitanje), sva: predlozi.map((p) => p.pitanje), kustos: predloziKustos.map((p) => p.pitanje) });
});

app.get('/api/zapis/:id', (req, res) => {
  const i = zapisi.findIndex((z) => z.id === req.params.id);
  if (i === -1) {
    res.status(404).json({ greska: 'Тај запис не постоји у дневнику.' });
    return;
  }
  const z = zapisi[i];
  res.json({
    ...z,
    datum_tekst: formatDatum(z.datum_jul),
    datum_greg_tekst: formatDatum(z.datum_greg),
    datum_do_tekst: z.datum_do ? formatDatum(z.datum_do) : null,
    prethodni: i > 0 ? zapisi[i - 1].id : null,
    sledeci: i < zapisi.length - 1 ? zapisi[i + 1].id : null,
  });
});

/** Zapis za izabrani dan (režim „Један дан“): tačan ili poslednji pre njega. */
app.get('/api/dan/:datum', (req, res) => {
  const d = req.params.datum;
  if (!jeDatum(d) || d < PRVI_DAN || d > POSLEDNJI_DAN) {
    res.status(400).json({ greska: 'Дневник покрива дане од 21. октобра 1915. до 19. октобра 1918. (по старом календару).' });
    return;
  }
  const z = zapisZaDan(d);
  const greg = new Date(Date.parse(d) + 13 * 86400000).toISOString().slice(0, 10);
  res.json({
    datum: d,
    datum_tekst: formatDatum(d),
    datum_greg_tekst: formatDatum(greg),
    ima_zapis: z.datum_jul === d || Boolean(z.datum_do && z.datum_do >= d),
    zapis: {
      id: z.id, mesto: z.mesto, dan: z.dan, praznik: z.praznik, datum_tekst: formatDatum(z.datum_jul),
      datum_do_tekst: z.datum_do ? formatDatum(z.datum_do) : null,
      // ceo zapis: prikazuje se odmah po izboru dana, bez pitanja
      strana_od: z.strana_od, strana_do: z.strana_do, tekst: z.tekst, fusnote: z.fusnote || [],
    },
    // pitanja o kojima zapis tog dana (ili poslednji pre njega) zaista govori
    pitanja: pitanjaZaZapis(z),
  });
});

app.post('/api/chat', ogranici, async (req, res) => {
  const t = req.body || {};
  const pitanje = String(t.pitanje || '').trim().slice(0, 600);
  const rezim = REZIMI.has(t.rezim) ? t.rezim : 'razgovor';
  const tema = temaPoId.get(t.tema) || null;
  const dan = rezim === 'dan' && jeDatum(t.datum) && t.datum >= PRVI_DAN && t.datum <= POSLEDNJI_DAN ? t.datum : null;
  const istorija = Array.isArray(t.istorija) ? t.istorija.slice(-6) : [];
  const provajder = dostupniProvajderi().includes(t.provajder) ? t.provajder : podrazumevaniProvajder();

  if (!pitanje) {
    res.status(400).json({ greska: 'Питање је празно.' });
    return;
  }
  if (rezim === 'dan' && !dan) {
    res.status(400).json({ greska: 'За режим „Један дан“ изаберите датум између 21. октобра 1915. и 19. октобра 1918.' });
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const posalji = (dogadjaj, podaci) => res.write(`event: ${dogadjaj}\ndata: ${JSON.stringify(podaci)}\n\n`);
  const prekid = new AbortController();
  res.on('close', () => prekid.abort());

  try {
    // pravi model dobija samo pouzdane odlomke (najmanje 3); mock radi nad svima
    const { nadjeni, zapisDana, odlomciModela, system, messages, horizont } = pripremiUlaz({
      pitanje, rezim, dan, tema, istorija, sviOdlomci: provajder === 'mock',
    });
    // gotov odgovor ne koristi model ni odlomke iz uputstva; izvori mu dolaze iz predlozi.json
    const gotov = nadjiGotov(t, pitanje, rezim, nadjeni.upitCir);
    posalji('meta', { rezim, provajder: gotov ? 'gotov' : provajder, horizont, horizont_tekst: formatDatum(horizont), teme: nadjeni.teme });

    let tekst;
    let izabrani;
    let odgovorCir;
    const fraze = new Map(); // zapis → proverena fraza (za isečak na kartici izvora)
    if (gotov) {
      tekst = pismo(pitanje) === 'lat' ? cirULat(gotov.odgovor) : gotov.odgovor;
      await propustiTok(tokReci(tekst), (deo) => posalji('token', { t: deo }));
      izabrani = gotov.izvori;
      odgovorCir = gotov.odgovor;
      for (const ref of gotov.zapisi || []) {
        const [glava, fraza] = ref.split('~');
        const id = glava.split('#')[0];
        if (fraza && !fraze.has(id)) fraze.set(id, fraza);
      }
    } else {
      const ulazModela = { system, messages, rezim, pitanje, upitCir: nadjeni.upitCir, gradja, odlomci: odlomciModela, zapisPoId, dan, signal: prekid.signal };
      let sirovo;
      if (provajder === 'mock' || process.env.PROVERA === 'off') {
        sirovo = await propustiTok(generisi(provajder, ulazModela), (deo) => posalji('token', { t: deo }));
      } else {
        // pravi model: odgovor se prikazuje tek kad prođe automatsku proveru (citati, brojevi, datumi, imena)
        const uputstvo = system.map((b) => b.text).join('\n\n');
        const rez = await odgovoriProvereno({
          pokreni: (dodatno) => generisi(provajder, { ...ulazModela, messages: [...messages, ...dodatno] }),
          proveri: (odg) => proveriOdgovorModela({ tekst: odg, pitanje, odlomci: odlomciModela, zapisPoId, rezim, dan, uputstvo, horizont }),
          izdvoj: izdvojIzvore,
          maksPokusaja: Number(process.env.PROVERA_POKUSAJA) || 2,
        });
        const status = rez.ok ? (rez.pokusaji.length > 1 ? 'ispravljeno' : 'ok') : 'zamenjeno';
        zapisiProveru({ pitanje, rezim, dan, provajder, status, pokusaji: rez.pokusaji });
        // ni posle ponovnog pokušaja nije prošao: pošten odgovor iz odlomka (bez modela), uz napomenu
        sirovo = rez.ok ? rez.sirovo : (await skupi(generisi('mock', ulazModela))).replace(/ \(пробни режим, без модела\)/g, '');
        posalji('provera', { status });
        await propustiTok(tokReci(sirovo), (deo) => posalji('token', { t: deo }));
      }
      const izdvojeno = izdvojIzvore(sirovo);
      tekst = izdvojeno.tekst;
      const dozvoljeni = [...new Set(odlomciModela.map((o) => o.entry_id))];
      izabrani = izdvojeno.ids === null ? dozvoljeni.slice(0, 3) : izdvojeno.ids.filter((id) => dozvoljeni.includes(id));
      odgovorCir = imaLatinicu(tekst) && !jeEngleski(pitanje) ? latUCir(tekst) : tekst;
    }
    const izvori = izabrani.map((id) => karticaIzvora(id, nadjeni.odlomci, odgovorCir, gotov ? (fraze.get(id) || '') : null));
    posalji('izvori', { izvori });

    const temaOdgovora = (tema && tema.id) || nadjeni.teme[0]
      || (izabrani.length ? zapisPoId.get(izabrani[0]).teme[0] : null) || null;
    posalji('kraj', {
      tekst,
      tema: temaOdgovora,
      predlozi: rezim === 'kustos' ? [] : zapisDana ? pitanjaZaZapis(zapisDana) : predloziZaTemu(temaOdgovora, 3, pitanje),
    });
  } catch (e) {
    if (!prekid.signal.aborted) {
      const poruka = e instanceof GreskaLLM ? e.message : 'Neočekivana greška na serveru.';
      if (!(e instanceof GreskaLLM)) console.error(e);
      posalji('greska', { poruka: 'Мастило је нестало — покушајте поново за тренутак.', detalj: poruka, vrsta: e.vrsta || 'server' });
    }
  } finally {
    res.end();
  }
});

app.post('/api/feedback', (req, res) => {
  const t = req.body || {};
  if (!['gore', 'dole'].includes(t.ocena)) {
    res.status(400).json({ greska: 'Оцена мора бити „gore“ или „dole“.' });
    return;
  }
  const red = {
    vreme: new Date().toISOString(),
    ocena: t.ocena,
    rezim: REZIMI.has(t.rezim) ? t.rezim : null,
    datum: jeDatum(t.datum) ? t.datum : null,
    pitanje: String(t.pitanje || '').slice(0, 600),
    odgovor: String(t.odgovor || '').slice(0, 4000),
    izvori: Array.isArray(t.izvori) ? t.izvori.slice(0, 6).map(String) : [],
  };
  fs.appendFile(path.join(DATA, 'feedback.jsonl'), JSON.stringify(red) + '\n', (greska) => {
    if (greska) res.status(500).json({ greska: 'Оцена није сачувана.' });
    else res.json({ ok: true });
  });
});

// ---------- stranica za testiranje (Faza 7) ----------
app.get('/api/test-pitanja', (_req, res) => {
  const put = path.join(DATA, 'test_pitanja.json');
  res.json(fs.existsSync(put) ? JSON.parse(fs.readFileSync(put, 'utf8')) : []);
});

app.post('/api/test-rezultati', (req, res) => {
  const dir = path.join(DATA, 'test_rezultati');
  fs.mkdirSync(dir, { recursive: true });
  const d = new Date();
  const dve = (n) => String(n).padStart(2, '0');
  const ime = `${d.getFullYear()}-${dve(d.getMonth() + 1)}-${dve(d.getDate())}-${dve(d.getHours())}${dve(d.getMinutes())}.json`;
  fs.writeFileSync(path.join(dir, ime), JSON.stringify(req.body, null, 1), 'utf8');
  res.json({ ok: true, fajl: `data/test_rezultati/${ime}` });
});

// ---------- pretraga dnevnika i „На данашњи дан“ ----------
poveziPretragu(app, { zapisi, formatDatum, DATA });

// ---------- pregled pripremljenih odgovora (/pregled) ----------
poveziPregled(app, { predlozi: sviPredlozi, zapisPoId, DATA, temaPoId });

// ---------- statički fajlovi ----------
app.get('/js/translit.js', (_req, res) => res.sendFile(path.join(KOREN, 'server', 'translit.js')));
app.get('/test', (_req, res) => res.sendFile(path.join(KOREN, 'public', 'test.html')));
app.use(express.static(path.join(KOREN, 'public'), { extensions: ['html'] }));

const server = app.listen(PORT, () => {
  console.log(`Наталија — дневник 1915–1918: http://localhost:${PORT}  (провајдер: ${podrazumevaniProvajder()}, записа: ${zapisi.length})`);
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} je zauzet: server je verovatno vec pokrenut u drugom prozoru. Zatvorite taj prozor (ili otvorite http://localhost:${PORT}), pa pokusajte ponovo.`);
    process.exit(1);
  }
  throw e;
});
