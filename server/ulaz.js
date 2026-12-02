// Priprema ulaza za model (pretraga → izbor odlomaka → sistemsko uputstvo). Zajedničko za
// /api/chat i za testove, da testovi proveravaju tačno ono što bi model dobio.

import { trazi, zapisi, zapisPoId } from './search.js';
import { sastaviPrompt } from './prompt.js';
import { odlomakZaPitanje } from './dan_pitanja.js';
import { odlomciZaModel } from './llm.js';

/** Zapis izabranog dana (ili poslednji pre njega). */
export function zapisZaDan(dan) {
  return zapisi.findLast((z) => z.datum_jul === dan || (z.datum_do && z.datum_jul <= dan && z.datum_do >= dan))
    || zapisi.findLast((z) => z.datum_jul <= dan) || zapisi[0];
}

/**
 * @param {{pitanje: string, rezim: string, dan?: string|null, tema?: object|null, istorija?: object[], sviOdlomci?: boolean}} p
 *   sviOdlomci: true za mock i gotove odgovore (rade nad svim pronađenim odlomcima)
 */
export function pripremiUlaz({ pitanje, rezim, dan = null, tema = null, istorija = [], sviOdlomci = false }) {
  const pretraga = trazi(pitanje, { doDatuma: dan, dan, tema: rezim === 'teme' && tema ? tema.id : null });
  // ako filter teme ne da ništa, probaj bez njega
  const nadjeni = pretraga.odlomci.length || !tema ? pretraga : trazi(pitanje, { doDatuma: dan, dan });
  const zapisDana = dan ? zapisZaDan(dan) : null;
  // ponuđeno pitanje za dan: odlomak u kome zapis o tome govori ide prvi, sa isečkom oko tog mesta
  const zaDan = zapisDana ? odlomakZaPitanje(nadjeni.upitCir || pitanje, zapisDana) : null;
  if (zaDan) {
    nadjeni.odlomci = [
      { ...zaDan.odlomak, ocena: 999, isecak: zaDan.isecak, pouzdanost: 99, pogodjeno: 99, provereno: true },
      ...nadjeni.odlomci.filter((o) => o.id !== zaDan.odlomak.id),
    ].slice(0, Math.max(6, nadjeni.odlomci.length));
  }
  // pravi model dobija samo pouzdane odlomke (najmanje 3)
  const odlomciModela = sviOdlomci ? nadjeni.odlomci : odlomciZaModel(nadjeni.odlomci);
  const { system, messages, horizont } = sastaviPrompt({
    rezim, pitanje, upitCir: nadjeni.upitCir, odlomci: odlomciModela, dan, tema, istorija, zapisPoId, zapisi, zapisDana,
  });
  return { nadjeni, zapisDana, odlomciModela, system, messages, horizont };
}
