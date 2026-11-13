// Prekidač Ћирилица / Latinica za ceo interfejs.
// Interfejs je napisan ćirilicom; u latiničnom režimu se tekstualni čvorovi preslovljavaju
// (i novi koji se pojave — MutationObserver). Delovi označeni sa [data-original] se ne diraju
// (pitanja posetioca i odgovori modela ostaju na pismu na kome su napisani).

import { cirULat } from '/js/translit.js';

const ATRIBUTI = ['placeholder', 'aria-label', 'title'];
const IMA_CIR = /[Ѐ-ӿ]/;
const originali = new WeakMap(); // čvor → {cir, lat}
const originaliAtr = new WeakMap(); // element → {atribut: {cir, lat}}
let trenutno = 'cir';
let naslovCir = document.title;

const zasticen = (cvor) => {
  const e = cvor.nodeType === 1 ? cvor : cvor.parentElement;
  return !e || Boolean(e.closest('[data-original], script, style, textarea, noscript'));
};

function presloviTekst(cvor) {
  if (!IMA_CIR.test(cvor.nodeValue) || zasticen(cvor)) return;
  const lat = cirULat(cvor.nodeValue);
  originali.set(cvor, { cir: cvor.nodeValue, lat });
  cvor.nodeValue = lat;
}

function presloviAtribute(e) {
  if (e.closest('[data-original]')) return;
  for (const a of ATRIBUTI) {
    const v = e.getAttribute(a);
    if (!v || !IMA_CIR.test(v)) continue;
    const lat = cirULat(v);
    const zapis = originaliAtr.get(e) || {};
    zapis[a] = { cir: v, lat };
    originaliAtr.set(e, zapis);
    e.setAttribute(a, lat);
  }
}

function preslovi(koren) {
  if (koren.nodeType === 3) {
    presloviTekst(koren);
    return;
  }
  if (koren.nodeType !== 1) return;
  presloviAtribute(koren);
  for (const e of koren.querySelectorAll('[placeholder], [aria-label], [title]')) presloviAtribute(e);
  const setac = document.createTreeWalker(koren, NodeFilter.SHOW_TEXT);
  const cvorovi = [];
  while (setac.nextNode()) cvorovi.push(setac.currentNode);
  cvorovi.forEach(presloviTekst);
}

function vrati(koren) {
  const setac = document.createTreeWalker(koren, NodeFilter.SHOW_TEXT);
  while (setac.nextNode()) {
    const o = originali.get(setac.currentNode);
    if (o && setac.currentNode.nodeValue === o.lat) setac.currentNode.nodeValue = o.cir;
    originali.delete(setac.currentNode);
  }
  for (const e of koren.querySelectorAll('[placeholder], [aria-label], [title]')) {
    const zapis = originaliAtr.get(e);
    if (!zapis) continue;
    for (const [a, o] of Object.entries(zapis)) if (e.getAttribute(a) === o.lat) e.setAttribute(a, o.cir);
    originaliAtr.delete(e);
  }
}

const posmatrac = new MutationObserver((promene) => {
  if (trenutno !== 'lat') return;
  for (const p of promene) {
    if (p.type === 'characterData') presloviTekst(p.target);
    else if (p.type === 'attributes') presloviAtribute(p.target);
    else p.addedNodes.forEach(preslovi);
  }
});

export function pismoInterfejsa() {
  return trenutno;
}

export function postaviPismo(pismo) {
  trenutno = pismo === 'lat' ? 'lat' : 'cir';
  document.documentElement.lang = trenutno === 'lat' ? 'sr-Latn' : 'sr-Cyrl';
  posmatrac.disconnect();
  if (trenutno === 'lat') {
    naslovCir = IMA_CIR.test(document.title) ? document.title : naslovCir;
    document.title = cirULat(naslovCir);
    preslovi(document.body);
    posmatrac.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATRIBUTI });
  } else {
    document.title = naslovCir;
    vrati(document.body);
  }
  for (const d of document.querySelectorAll('.pismo button')) d.setAttribute('aria-pressed', String(d.dataset.pismo === trenutno));
  try { localStorage.setItem('natalija-pismo', trenutno); } catch { /* privatni režim */ }
}

export function ucitajPismo() {
  let p = 'cir';
  try { p = localStorage.getItem('natalija-pismo') || 'cir'; } catch { /* privatni režim */ }
  postaviPismo(p);
}

/** Tekst na pismu interfejsa (za vrednosti koje se ne upisuju u DOM, npr. pitanje iz čipa). */
export function naPismu(tekst) {
  return trenutno === 'lat' ? cirULat(tekst) : tekst;
}
