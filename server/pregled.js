// Pregled pripremljenih odgovora (data/predlozi.json): stranica /pregled za istoričare i
// urednike. Čita i menja odgovore, proverava navode (isto pravilo kao scripts/gotovi_odgovori.py)
// i upisuje izmene u predlozi.json. Izmene su dozvoljene samo sa ovog računara (localhost).

import fs from 'node:fs';
import path from 'node:path';

const RE_NAVOD = /„([^„“]+)“/g;
const norm = (t) => String(t || '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
const LOKALNO = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** JSON kao u Python json.dumps (razmaci posle „,“ i „:“), da se izmene u git-u vide kao male. */
function kaoPython(v) {
  if (Array.isArray(v)) return `[${v.map(kaoPython).join(', ')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${kaoPython(x)}`).join(', ')}}`;
  return JSON.stringify(v);
}

/**
 * Proverava jedan odgovor: svaki navod od bar 3 reči mora doslovno da stoji u nekom od zapisa
 * iz „izvori“ (za Arhivistu i u reči priređivača); svaki izvor mora imati navod ili frazu u „zapisi“.
 */
export function proveriOdgovor(p, zapisPoId, predgovor) {
  const greske = [];
  const tekstovi = new Map(p.izvori.map((id) => [id, norm(zapisPoId.get(id)?.tekst)]));
  for (const id of p.izvori) if (!zapisPoId.has(id)) greske.push(`Запис ${id} не постоји у дневнику.`);
  const gradja = [...tekstovi.values(), ...(p.rezim === 'kustos' ? [predgovor] : [])];
  const navodi = [...String(p.odgovor || '').matchAll(RE_NAVOD)].map((m) => m[1]).filter((n) => n.split(/\s+/).length >= 3);
  const provereni = navodi.map((n) => ({ navod: n, nadjen: gradja.some((g) => g.includes(norm(n))) }));
  for (const n of provereni) if (!n.nadjen) greske.push(`Навод није дословно у наведеним записима: „${n.navod}“`);
  for (const id of p.izvori) {
    const imaNavod = navodi.some((n) => tekstovi.get(id).includes(norm(n)));
    const imaFrazu = (p.zapisi || []).some((r) => r.startsWith(id) && r.includes('~'));
    if (!imaNavod && !imaFrazu) greske.push(`Запис ${id} је наведен као извор, али из њега нема навода ни фразе.`);
  }
  return { greske, navodi: provereni };
}

export function poveziPregled(app, { predlozi, zapisPoId, DATA, temaPoId = new Map() }) {
  const put = path.join(DATA, 'predlozi.json');
  const predgovor = norm(fs.readFileSync(path.join(DATA, 'predgovor.md'), 'utf8'));
  const sGotovim = () => predlozi.map((p, i) => ({ p, i })).filter(({ p }) => p.odgovor);

  const opis = ({ p, i }) => ({
    i,
    pitanje: p.pitanje,
    rezim: p.rezim === 'kustos' ? 'kustos' : 'natalija',
    tema: p.tema ? (temaPoId.get(p.tema)?.naziv || p.tema) : null,
    odgovor: p.odgovor,
    izvori: p.izvori || [],
    zapisi: p.zapisi || [],
    pregledano: Boolean(p.pregledano),
    napomena: p.napomena_pregleda || '',
    provera: proveriOdgovor(p, zapisPoId, predgovor),
  });

  app.get('/api/pregled', (_req, res) => {
    res.json({ odgovori: sGotovim().map(opis), izmene: true });
  });

  // provera bez upisa (dok urednik kuca): dozvoljena svima, ništa ne menja
  app.post('/api/pregled/:i/provera', (req, res) => {
    const p = predlozi[Number(req.params.i)];
    if (!p || !p.odgovor) {
      res.status(404).json({ greska: 'Тај одговор не постоји.' });
      return;
    }
    const odgovor = typeof req.body?.odgovor === 'string' ? req.body.odgovor : p.odgovor;
    res.json(proveriOdgovor({ ...p, odgovor }, zapisPoId, predgovor));
  });

  app.post('/api/pregled/:i', (req, res) => {
    if (!LOKALNO.has(req.socket.remoteAddress)) {
      res.status(403).json({ greska: 'Измене су дозвољене само на рачунару на коме ради сервер.' });
      return;
    }
    const i = Number(req.params.i);
    const p = predlozi[i];
    if (!Number.isInteger(i) || !p || !p.odgovor) {
      res.status(404).json({ greska: 'Тај одговор не постоји.' });
      return;
    }
    const t = req.body || {};
    const novo = { ...p };
    if (typeof t.odgovor === 'string') {
      const odg = t.odgovor.replace(/\r\n/g, '\n').trim();
      if (!odg) {
        res.status(400).json({ greska: 'Одговор не може бити празан.' });
        return;
      }
      novo.odgovor = odg;
    }
    if (typeof t.pregledano === 'boolean') novo.pregledano = t.pregledano;
    if (typeof t.napomena === 'string') {
      const n = t.napomena.trim().slice(0, 2000);
      if (n) novo.napomena_pregleda = n;
      else delete novo.napomena_pregleda;
    }
    const provera = proveriOdgovor(novo, zapisPoId, predgovor);
    // odgovor sa neispravnim navodom može da se sačuva (da se rad ne izgubi), ali ne i da bude „прегледан“
    if (novo.pregledano && provera.greske.length) {
      res.status(400).json({ greska: 'Одговор са неисправним наводом не може бити означен као прегледан.', provera });
      return;
    }
    // izmena u mestu: isti objekat koriste i gotovi odgovori u /api/chat, pa izmena važi odmah
    for (const k of Object.keys(p)) if (!(k in novo)) delete p[k];
    Object.assign(p, novo);
    const privremeni = `${put}.tmp`;
    fs.writeFileSync(privremeni, '[\n' + predlozi.map((x) => '  ' + kaoPython(x)).join(',\n') + '\n]\n', 'utf8');
    fs.renameSync(privremeni, put);
    res.json(opis({ p, i }));
  });
}
