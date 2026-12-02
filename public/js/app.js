// Glavni modul: početni ekrani, režimi, zaglavlje, unos.

import { stanje, el, $, na, objavi, formatDatum, pomeriDan, MESECI, PRVI_DAN, POSLEDNJI_DAN } from './stanje.js';
import { uzmi } from './api.js';
import { ucitajPismo, postaviPismo, naPismu } from './pismo.js';
import { napraviOsu, osveziOsu, zatvoriMesec } from './osa.js';
import { otvoriZapis } from './izvori.js';
import { pitaj, prikaziNit, nitJePrazna } from './razgovor.js';
import { ikona } from './ikone.js';
import { ucitajRecnik } from './recnik.js';
import { sekcijaPretrage, sekcijaDanasnji, oznaciTrazeno } from './pretraga.js';

const koren = document.documentElement;
const polje = $('#polje');
let pocetnaPitanja = [];
let pitanjaKustos = null; // sa servera (predlozi.json); do tada lista ispod
let svaPitanja = []; // sva ponuđena Natalijina pitanja (za čipove)

const PITANJA_KUSTOS = [
  'Ко је био Никола Аранђеловић?',
  'Зашто су датуми у дневнику другачији од данашњих?',
  'Шта значи реч „комора“ у дневнику?',
  'Чији глас дневник не показује?',
  'Ко су била Наталијина деца и како их зове у дневнику?',
  'Како је дневник доспео у Историјски архив Београда?',
];
const BRZI_DANI = [
  ['1915-10-22', 'Немачка војска улази у Ћуприју'],
  ['1916-01-31', 'Повратак у Београд'],
  ['1916-12-25', 'Божић у окупираном граду'],
  ['1917-02-15', 'Мајчин последњи дан'],
  ['1918-01-01', 'Нова 1918. година'],
  ['1918-10-19', 'Ослобођење Београда'],
];
const DRZAC = { razgovor: 'Питајте Наталију…', teme: 'Питајте Наталију…', dan: 'Питајте о овом дану…', kustos: 'Питајте архивисту…' };

// ---------- početni ekrani ----------

function monogram() {
  const m = el('div', { class: 'monogram', 'aria-hidden': 'true' }, 'НА');
  if (stanje.postavka.portret) {
    m.textContent = '';
    m.append(el('img', { src: stanje.postavka.portret, alt: '' }));
  }
  return m;
}

function karticePitanja(pitanja) {
  return el('div', { class: 'kartice-pitanja' }, pitanja.map((p) =>
    el('button', { type: 'button', class: 'kartica-pitanje', onclick: () => pitaj(naPismu(p)) }, p)));
}

/** Fotografija sa korice izdanja (public/img/korica.*) — naslovna slika početnog ekrana. */
function korica() {
  return el('figure', { class: 'korica' },
    el('picture', {},
      el('source', { srcset: '/img/korica.webp', type: 'image/webp' }),
      el('img', {
        src: '/img/korica.jpg', width: '1200', height: '777', decoding: 'async',
        alt: 'Београдска улица за време окупације: затворене радње, жене и деца на тротоару; преко калдрме Наталијин рукопис.',
      })),
    el('figcaption', {}, 'Са корице издања · Историјски архив Београда, 2019'));
}

function pocetakRazgovor() {
  return [
    korica(),
    el('div', { class: 'pocetak-glava' }, monogram(),
      el('div', {},
        el('p', { class: 'nadnaslov' }, 'Београд и Ћуприја · 1915–1918'),
        el('h2', { id: 'pocetak-naslov' }, 'Разговор са Наталијиним дневником'))),
    el('p', { class: 'uvod' }, 'Наталија Аранђеловић (1884–1951), мајка петоро деце и супруга српског официра, готово сваке вечери током окупације бележила је шта је тог дана видела, чула и претурила преко главе — од хлеба и дрва до писама која су месецима путовала преко Швајцарске. Овде можете да је питате о тим годинама, а она одговара речима свог дневника.'),
    el('p', { class: 'napomena' }, 'Ово није Наталија, већ вештачка интелигенција која одговара искључиво на основу њеног дневника. Сваки одговор има наведен извор.'),
    el('h3', {}, 'Питајте, на пример'),
    karticePitanja(pocetnaPitanja),
    el('button', { type: 'button', class: 'dugme-glavno', onclick: () => postaviRezim('dan') }, 'Изабери дан из дневника'),
    sekcijaDanasnji(),
  ];
}

function pocetakKustos() {
  return [
    el('div', { class: 'pocetak-glava' },
      el('div', {},
        el('p', { class: 'nadnaslov' }, 'Архивиста'),
        el('h2', { id: 'pocetak-naslov' }, 'Питајте архивисту'))),
    el('p', { class: 'uvod' }, 'Архивиста одговара изван Наталијине улоге: ко је ко у дневнику, шта значе старе и стране речи, шта се у исто време дешавало у Србији и на фронтовима — и шта овај дневник као извор не може да покаже.'),
    el('p', { class: 'napomena' }, 'И ово је вештачка интелигенција. Увек наводи да ли податак потиче из дневника, из речи приређивача или из историјског контекста, који је још нацрт и чека проверу историчара.'),
    el('h3', {}, 'Питајте, на пример'),
    karticePitanja(pitanjaKustos || PITANJA_KUSTOS),
  ];
}

function pocetakTeme() {
  return [
    el('div', { class: 'pocetak-glava' },
      el('div', {},
        el('p', { class: 'nadnaslov' }, 'Теме дневника'),
        el('h2', { id: 'pocetak-naslov' }, 'О чему је Наталија писала'))),
    el('p', { class: 'uvod' }, 'Изаберите тему: Наталија ће одговарати само из записа који се ње тичу.'),
    el('div', { class: 'mreza-tema' }, stanje.teme.map((t) =>
      el('button', { type: 'button', class: 'kartica-tema', onclick: () => izaberiTemu(t) },
        el('span', { html: ikona(t.ikona) }),
        el('strong', {}, t.naziv),
        el('span', {}, t.opis),
        el('em', {}, `${t.broj} записа`)))),
  ];
}

function pocetakDanIzbor() {
  const dan = el('select', { 'aria-label': 'Дан' });
  const mesec = el('select', { 'aria-label': 'Месец' }, MESECI.map((m, i) => el('option', { value: i + 1 }, m)));
  const godina = el('select', { 'aria-label': 'Година' }, [1915, 1916, 1917, 1918].map((g) => el('option', { value: g }, g)));
  const popuniDane = () => {
    const izabran = Number(dan.value) || 14;
    const broj = new Date(Date.UTC(Number(godina.value), Number(mesec.value), 0)).getUTCDate();
    dan.textContent = '';
    for (let d = 1; d <= broj; d++) dan.append(el('option', { value: d }, `${d}.`));
    dan.value = String(Math.min(izabran, broj));
  };
  godina.value = '1917';
  mesec.value = '3';
  popuniDane();
  mesec.addEventListener('change', popuniDane);
  godina.addEventListener('change', popuniDane);
  const otvori = () => {
    const iso = `${godina.value}-${String(mesec.value).padStart(2, '0')}-${String(dan.value).padStart(2, '0')}`;
    if (iso < PRVI_DAN || iso > POSLEDNJI_DAN) {
      objavi('Дневник покрива дане од 21. октобра 1915. до 19. октобра 1918.');
      poruka.hidden = false;
      return;
    }
    izaberiDan(iso);
  };
  const poruka = el('p', { class: 'napomena', hidden: true, role: 'alert' }, 'Дневник покрива дане од 21. октобра 1915. до 19. октобра 1918. (по старом календару).');
  return [
    el('div', { class: 'pocetak-glava' },
      el('div', {},
        el('p', { class: 'nadnaslov' }, 'Један дан'),
        el('h2', { id: 'pocetak-naslov' }, 'Изаберите дан из дневника'))),
    el('p', { class: 'uvod' }, 'У овом режиму Наталија говори из изабраног дана: зна само оно што је до тада записала и не зна шта доноси сутра. Датуми су по старом календару, којим је и она писала.'),
    el('div', { class: 'izbor-dana' }, dan, mesec, godina,
      el('button', { type: 'button', class: 'dugme-glavno', onclick: otvori }, 'Отвори дан')),
    poruka,
    ...sekcijaPretrage(),
    el('h3', {}, 'Или почните од једног од ових дана'),
    el('div', { class: 'brzi-dani' }, BRZI_DANI.map(([iso, opis]) =>
      el('button', { type: 'button', class: 'kartica-pitanje', onclick: () => izaberiDan(iso) }, formatDatum(iso), el('small', {}, opis)))),
    el('p', { class: 'napomena' }, 'Дан можете изабрати и на временској оси: кликните на месец, па на дан.'),
    sekcijaDanasnji(),
  ];
}

/** Režim „Један дан“: ceo zapis izabranog dana odmah, kao stranica dnevnika; pitanja su ispod, po želji. */
function pocetakDan() {
  const i = stanje.danInfo;
  const z = i.zapis;
  const strane = z.strana_od === z.strana_do ? `стр. ${z.strana_od}` : `стр. ${z.strana_od}–${z.strana_do}`;
  const naslov = i.ima_zapis && z.datum_do_tekst
    ? `${z.datum_tekst.replace(/\.$/, '')} – ${z.datum_do_tekst.replace(/\.$/, '')}`
    : i.datum_tekst.replace(/\.$/, '');
  const pasusi = (z.tekst || '').split(/\n/).filter((p) => p.trim());
  const obelezeno = new Set(); // pojam se podvlači samo prvi put u zapisu
  return [
    el('div', { class: 'pocetak-glava' }, monogram(),
      el('div', {},
        el('p', { class: 'nadnaslov' }, `${z.mesto} · ${z.dan}${z.praznik ? ` · ${z.praznik}` : ''}`),
        el('h2', { id: 'pocetak-naslov' }, naslov))),
    i.ima_zapis ? null : el('p', { class: 'napomena' }, `За овај дан у дневнику нема записа. Ово је последњи запис пре њега, од ${z.datum_tekst.replace(/\.$/, '')}.`),
    el('article', { class: 'zapis-dana', lang: 'sr-Cyrl', 'aria-label': `Запис од ${z.datum_tekst.replace(/\.$/, '')}` },
      el('p', { class: 'zapis-meta' }, `${z.datum_tekst.replace(/\.$/, '')} · по новом ${i.datum_greg_tekst.replace(/\.$/, '')} · ${strane}`),
      pasusi.map((p) => el('p', {}, oznaciTrazeno(p, stanje.trazeno, obelezeno))),
      el('p', { class: 'zapis-pomoc' }, 'Подвучене речи и имена: кликните за кратко објашњење.'),
      z.fusnote && z.fusnote.length ? el('div', { class: 'fioka-fusnote' },
        el('h3', {}, 'Напомене приређивача'),
        el('ul', {}, z.fusnote.map((f) => el('li', {}, f)))) : null),
  ].filter(Boolean);
}

function osveziPocetak() {
  const p = $('#pocetak');
  let sadrzaj = null;
  if (stanje.rezim === 'teme' && (stanje.biraTemu || (!stanje.tema && nitJePrazna()))) sadrzaj = pocetakTeme();
  else if (stanje.rezim === 'dan' && !stanje.datum) sadrzaj = pocetakDanIzbor();
  else if (stanje.rezim === 'dan' && stanje.danInfo) sadrzaj = pocetakDan(); // zapis dana ostaje iznad razgovora
  else if (nitJePrazna()) {
    sadrzaj = stanje.rezim === 'kustos' ? pocetakKustos()
      : stanje.rezim === 'dan' ? pocetakDan()
        : stanje.rezim === 'teme' ? pocetakTeme() : pocetakRazgovor();
  }
  const kljuc = sadrzaj ? `${stanje.rezim}|${stanje.datum}|${stanje.trazeno}|${nitJePrazna()}|${stanje.biraTemu}|${stanje.teme.length}|${pocetnaPitanja.length}` : '';
  if (p.dataset.kljuc !== kljuc || !sadrzaj) {
    p.dataset.kljuc = kljuc;
    p.textContent = '';
    if (sadrzaj) p.append(...sadrzaj);
  }
  p.hidden = !sadrzaj;
  const poruke = $('#tok .poruke');
  if (poruke) poruke.hidden = stanje.rezim === 'teme' && stanje.biraTemu;
  // režim dana je za čitanje: bez ponuđenih pitanja; polje za unos samo kad je model uključen
  const bezUnosa = stanje.rezim === 'dan' && (!stanje.datum || !imaUnos());
  $('#unos').hidden = bezUnosa;
}

// ---------- traka dana, oznaka teme, čipovi ----------

function osveziTrakuDana() {
  const t = $('#traka-dana');
  const i = stanje.danInfo;
  if (stanje.rezim !== 'dan' || !stanje.datum || !i) {
    t.hidden = true;
    return;
  }
  t.hidden = false;
  t.textContent = '';
  t.append(
    el('span', { class: 'dan-naslov' }, `${i.zapis.mesto}, ${i.datum_tekst.replace(/\.$/, '')}`),
    el('span', { class: 'dan-novi' }, `(${i.datum_greg_tekst.replace(/ \d{4}\.$/, '')} по новом)`),
    el('span', { class: 'razmak' }),
    el('button', { type: 'button', class: 'dugme-tiho', 'aria-label': 'Претходни дан', disabled: stanje.datum <= PRVI_DAN, onclick: () => izaberiDan(pomeriDan(stanje.datum, -1)) }, '‹'),
    el('button', { type: 'button', class: 'dugme-tiho', 'aria-label': 'Следећи дан', disabled: stanje.datum >= POSLEDNJI_DAN, onclick: () => izaberiDan(pomeriDan(stanje.datum, 1)) }, '›'),
    el('button', { type: 'button', class: 'dugme-tiho', onclick: () => otvoriZapis(i.zapis.id) }, 'Цео запис'),
    el('button', { type: 'button', class: 'dugme-tiho', onclick: () => izaberiDan(null) }, stanje.trazeno ? '← Резултати претраге' : 'Други дан'),
  );
  if (!i.ima_zapis) t.append(el('span', { class: 'dan-napomena' }, `За овај дан нема записа — последњи је од ${i.zapis.datum_tekst}`));
}

function osveziOznakuTeme() {
  const o = $('#oznaka-teme');
  const vidi = stanje.rezim === 'teme' && stanje.tema && !stanje.biraTemu;
  o.hidden = !vidi;
  if (!vidi) return;
  o.textContent = '';
  o.append('Тема: ', el('strong', {}, stanje.tema.naziv),
    el('button', { type: 'button', onclick: () => { stanje.biraTemu = true; osveziSve(); } }, 'друге теме'),
    el('button', { type: 'button', onclick: () => { stanje.tema = null; postaviRezim('razgovor'); } }, 'без теме'));
}

const imaUnos = () => stanje.postavka.slobodanUnos !== false;

/** Tri ponuđena pitanja za trenutni režim (kad server nije predložio svoja). */
function podrazumevaniCipovi() {
  if (stanje.rezim === 'kustos') return nasumicna(pitanjaKustos || PITANJA_KUSTOS, 3);
  if (stanje.rezim === 'dan') return [];
  return nasumicna(svaPitanja.length ? svaPitanja : pocetnaPitanja, 3);
}

function postaviCipove(pitanja) {
  const c = $('#cipovi');
  c.textContent = '';
  for (const p of pitanja) c.append(el('button', { type: 'button', class: 'cip', title: p, onclick: () => pitaj(naPismu(p)) }, p));
  // bez polja za unos čipovi su jedini put do sledećeg pitanja: ponudi i druga
  if (pitanja.length && !imaUnos()) {
    c.append(el('button', { type: 'button', class: 'cip cip-jos', onclick: () => postaviCipove(podrazumevaniCipovi()) }, 'Друга питања'));
  }
}

/** Dok razgovor traje, ponuđena pitanja su uvek pri ruci (npr. posle promene režima). */
function osveziCipove() {
  if (!nitJePrazna() && !$('#cipovi').children.length && !(stanje.rezim === 'teme' && stanje.biraTemu)) postaviCipove(podrazumevaniCipovi());
}

function nasumicna(lista, n) {
  return lista.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}

// ---------- režimi ----------

function osveziSve() {
  koren.dataset.rezim = stanje.rezim;
  for (const d of document.querySelectorAll('.rezimi button')) d.setAttribute('aria-pressed', String(d.dataset.rezim === stanje.rezim));
  polje.placeholder = DRZAC[stanje.rezim];
  if (!imaUnos()) {
    // bez modela: u režimu dana odgovor je odlomak iz zapisa tog dana, inače pripremljen odgovor
    $('.napomena-unosa').textContent = stanje.rezim === 'dan'
      ? 'Изнад је цео запис изабраног дана. Ако желите, изаберите неко од понуђених питања — одговор је одломак из тог записа. Слободно постављање питања биће могуће кад се укључи модел.'
      : 'Изаберите неко од понуђених питања — одговори су припремљени на основу дневника. Слободно постављање питања биће могуће кад се укључи модел.';
  }
  osveziPocetak();
  osveziTrakuDana();
  osveziOznakuTeme();
  osveziOsu();
}

function postaviRezim(rezim) {
  if (stanje.zauzeto) return;
  if (rezim === 'teme' && stanje.rezim === 'teme') stanje.biraTemu = true; // ponovni klik: mreža tema
  else stanje.biraTemu = false;
  stanje.rezim = rezim;
  if (rezim !== 'dan') zatvoriMesec();
  postaviCipove([]);
  prikaziNit();
  osveziSve();
  osveziCipove();
  if (!$('#unos').hidden && imaUnos() && matchMedia('(min-width: 760px)').matches) polje.focus({ preventScroll: true });
  $('#tok').scrollTop = nitJePrazna() ? 0 : $('#tok').scrollHeight;
}

async function izaberiDan(iso, reci = null) {
  if (stanje.zauzeto) return;
  stanje.rezim = 'dan';
  stanje.biraTemu = false;
  stanje.datum = iso;
  stanje.trazeno = iso && reci && reci.length ? reci : null;
  stanje.danInfo = null;
  if (iso) {
    try {
      [stanje.danInfo] = await Promise.all([uzmi(`/api/dan/${iso}`), ucitajRecnik()]);
    } catch (e) {
      stanje.datum = null;
      objavi(e.message);
    }
  } else {
    zatvoriMesec();
  }
  postaviCipove([]);
  prikaziNit();
  osveziSve();
  osveziCipove();
  // novi dan: čitanje počinje od vrha zapisa (i kad razgovor o njemu već postoji)
  $('#tok').scrollTop = iso ? 0 : nitJePrazna() ? 0 : $('#tok').scrollHeight;
  // posle pretrage: prvo pojavljivanje tražene reči na sredinu ekrana
  const prvi = stanje.trazeno && $('#pocetak mark.trazeno');
  if (prvi) prvi.scrollIntoView({ block: 'center' });
  if (iso && stanje.danInfo) objavi(`Изабран дан: ${stanje.danInfo.datum_tekst}`);
}

function izaberiTemu(tema) {
  stanje.tema = tema;
  stanje.biraTemu = false;
  osveziSve();
  pitaj(naPismu(tema.pitanje));
}

// ---------- unos ----------

function prilagodiPolje() {
  polje.style.height = 'auto';
  polje.style.height = `${Math.min(polje.scrollHeight, 148)}px`;
}

$('#unos').addEventListener('submit', (e) => {
  e.preventDefault();
  const pitanje = polje.value;
  if (!pitanje.trim() || stanje.zauzeto) return;
  polje.value = '';
  prilagodiPolje();
  pitaj(pitanje);
});
polje.addEventListener('input', prilagodiPolje);
polje.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('#unos').requestSubmit();
  }
});

for (const d of document.querySelectorAll('.rezimi button')) d.addEventListener('click', () => postaviRezim(d.dataset.rezim));
for (const d of document.querySelectorAll('.pismo button')) d.addEventListener('click', () => postaviPismo(d.dataset.pismo));

const dugmeTema = $('#dugme-tema');
function osveziDugmeTeme() {
  const tamna = koren.dataset.tema === 'tamna';
  dugmeTema.setAttribute('aria-pressed', String(tamna));
  dugmeTema.setAttribute('aria-label', tamna ? 'Светла тема' : 'Тамна тема');
}
dugmeTema.addEventListener('click', () => {
  koren.dataset.tema = koren.dataset.tema === 'tamna' ? 'svetla' : 'tamna';
  try { localStorage.setItem('natalija-tema', koren.dataset.tema); } catch { /* privatni režim */ }
  osveziDugmeTeme();
});

na('zauzeto', (z) => {
  $('#dugme-posalji').disabled = z;
  $('#sredina').setAttribute('aria-busy', String(z));
});
na('nit-promenjena', () => { osveziPocetak(); });
na('odgovor-gotov', ({ predlozi, rezim }) => {
  postaviCipove(rezim === 'kustos' ? nasumicna(pitanjaKustos || PITANJA_KUSTOS, 3) : rezim === 'dan' ? [] : predlozi);
});
na('izaberi-dan', (d) => (typeof d === 'string' ? izaberiDan(d) : izaberiDan(d.iso, d.reci)));

// ---------- pokretanje ----------

async function pokreni() {
  osveziDugmeTeme();
  ucitajPismo();
  prikaziNit();
  osveziSve();
  try {
    const [kalendar, teme, predlozi, postavka] = await Promise.all([
      uzmi('/api/kalendar'), uzmi('/api/teme'), uzmi('/api/predlozi'), uzmi('/api/postavka'),
    ]);
    stanje.kalendar = kalendar;
    stanje.teme = teme;
    stanje.postavka = postavka;
    pocetnaPitanja = predlozi.pitanja;
    if (predlozi.kustos && predlozi.kustos.length) pitanjaKustos = predlozi.kustos;
    svaPitanja = predlozi.sva || [];
    napraviOsu(kalendar, izaberiDan);
    const napomena = $('.napomena-unosa');
    if (!imaUnos()) {
      // model nije uključen: nema slobodnog unosa, samo ponuđena pitanja (sa pripremljenim odgovorima)
      $('#unos').classList.add('bez-unosa');
      napomena.classList.add('probni');
      const preskoci = $('.preskoci');
      preskoci.textContent = 'Пређи на понуђена питања';
      preskoci.href = '#unos';
      $('#unos').tabIndex = -1;
    } else if (postavka.provajder === 'mock') {
      // bez modela, a unos je izričito ostavljen: jasno reci posetiocu šta dobija
      napomena.classList.add('probni');
      napomena.textContent = 'Модел још није укључен. Понуђена питања имају припремљене одговоре; на слободно постављено питање добијате само најближи одломак који претрага нађе у дневнику.';
    }
    osveziSve();
  } catch {
    $('#pocetak').hidden = false;
    $('#pocetak').append(el('p', { class: 'odgovor-greska', role: 'alert' }, 'Дневник тренутно није доступан — сервер не одговара. Освежите страницу за који тренутак.'));
  }
}

pokreni();
