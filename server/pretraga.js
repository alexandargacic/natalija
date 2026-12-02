// Pretraga celog dnevnika po rečima (bez modela) i „На данашњи дан“.

import fs from 'node:fs';
import path from 'node:path';
import { latUCir, imaLatinicu } from './translit.js';

const MAKS_REZULTATA = 60;

/** Reči upita, ćirilicom i malim slovima (latinica se preslovljava; reči kraće od 2 slova se izostavljaju). */
export function reciUpita(upit) {
  const cir = imaLatinicu(upit) ? latUCir(upit) : upit;
  return [...new Set(cir.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].filter((r) => r.length >= 2).slice(0, 6);
}

/** Isečak od ~220 znakova oko pozicije, na granici reči. */
function isecakOko(tekst, poz, duzina = 220) {
  const t = tekst.replace(/\s+/g, ' ');
  let od = Math.max(0, poz - 70);
  if (od > 0) od = t.indexOf(' ', od) + 1;
  let doo = Math.min(t.length, od + duzina);
  if (doo < t.length) doo = t.lastIndexOf(' ', doo);
  return `${od > 0 ? '…' : ''}${t.slice(od, doo).trim()}${doo < t.length ? '…' : ''}`;
}

export function poveziPretragu(app, { zapisi, formatDatum, DATA }) {
  // današnja reč → reči iz dnevnika (sinonimi.json), za predlog „Наталија пише и: …“
  const sinonimi = Object.entries(JSON.parse(fs.readFileSync(path.join(DATA, 'sinonimi.json'), 'utf8')).parovi)
    .filter(([k]) => !k.includes(' '));
  const takodje = (reci) => {
    const out = new Set();
    for (const r of reci) {
      for (const [k, lista] of sinonimi) {
        const cela = k.endsWith('$');
        const kljuc = k.replace(/\$$/, '');
        if (cela ? r === kljuc : r.startsWith(kljuc)) lista.forEach((x) => { if (!reci.includes(x)) out.add(x); });
      }
    }
    return [...out].slice(0, 6);
  };
  const mala = zapisi.map((z) => z.tekst.replace(/\s+/g, ' ').toLowerCase());
  const kratko = (z, isecak) => ({
    id: z.id, datum_jul: z.datum_jul, datum_tekst: formatDatum(z.datum_jul), datum_greg_tekst: formatDatum(z.datum_greg),
    mesto: z.mesto, dan: z.dan, praznik: z.praznik || null, isecak,
  });

  // GET /api/pretraga?q=… — zapisi u kojima stoje SVE reči upita (kao početak reči: „хлеб“ nalazi i „хлеба“)
  app.get('/api/pretraga', (req, res) => {
    const reci = reciUpita(String(req.query.q || '').slice(0, 120));
    if (!reci.length) {
      res.json({ upit: '', reci: [], ukupno: 0, rezultati: [], takodje: [] });
      return;
    }
    const izrazi = reci.map((r) => new RegExp(`(?<![\\p{L}])${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gu'));
    const fraza = reci.length > 1 ? reci.join(' ') : null;
    const nadjeni = [];
    zapisi.forEach((z, i) => {
      const t = mala[i];
      let broj = 0;
      let prvi = Infinity;
      for (const re of izrazi) {
        re.lastIndex = 0;
        const pogoci = [...t.matchAll(re)];
        if (!pogoci.length) return;
        broj += pogoci.length;
        prvi = Math.min(prvi, pogoci[0].index);
      }
      const uFrazi = fraza ? t.indexOf(fraza) : -1;
      nadjeni.push({ z, broj, poz: uFrazi >= 0 ? uFrazi : prvi, fraza: uFrazi >= 0 });
    });
    // hronološki (kao u dnevniku); zapisi sa celom frazom prvi
    nadjeni.sort((a, b) => (b.fraza - a.fraza) || a.z.datum_jul.localeCompare(b.z.datum_jul));
    res.json({
      upit: reci.join(' '),
      reci,
      ukupno: nadjeni.length,
      pogodaka: nadjeni.reduce((s, x) => s + x.broj, 0),
      takodje: takodje(reci),
      rezultati: nadjeni.slice(0, MAKS_REZULTATA).map((x) => ({ ...kratko(x.z, isecakOko(x.z.tekst, x.poz)), broj: x.broj })),
    });
  });

  // GET /api/na-danasnji-dan?mmdd=12-02 — zapisi pisani na današnji dan po NOVOM kalendaru (1915–1918)
  app.get('/api/na-danasnji-dan', (req, res) => {
    const mmdd = String(req.query.mmdd || '');
    if (!/^\d{2}-\d{2}$/.test(mmdd)) {
      res.status(400).json({ greska: 'Очекује се датум у облику ММ-ДД.' });
      return;
    }
    const lista = zapisi.filter((z) => z.datum_greg.slice(5) === mmdd)
      .map((z) => ({ ...kratko(z, isecakOko(z.tekst, 0, 200)), godina: Number(z.datum_greg.slice(0, 4)) }));
    res.json({ mmdd, zapisi: lista });
  });
}
