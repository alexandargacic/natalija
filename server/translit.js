// Deterministička srpska transliteracija latinica ↔ ćirilica.
// Isti modul koriste server i pregledač (servira se i kao /js/translit.js).

const CIR_U_LAT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k',
  л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u',
  ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š',
};

const LAT_U_CIR = {
  a: 'а', b: 'б', v: 'в', g: 'г', d: 'д', đ: 'ђ', e: 'е', ž: 'ж', z: 'з', i: 'и', j: 'ј', k: 'к',
  l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', t: 'т', ć: 'ћ', u: 'у', f: 'ф', h: 'х',
  c: 'ц', č: 'ч', š: 'ш', q: 'к', w: 'в', x: 'кс', y: 'и',
};
const DIGRAFI = { lj: 'љ', nj: 'њ', dž: 'џ' };

// reči u kojima „nj“, „dž“ nisu jedan glas (prefiks + j / ž)
const IZUZECI = ['injekc', 'injekt', 'konjug', 'konjunk', 'tanjug', 'vanjezi', 'nadživ', 'nadžnj', 'odžal', 'podžup', 'predživ'];

const jeVeliko = (s) => s !== s.toLowerCase() && s === s.toUpperCase();

export function cirULat(tekst) {
  let izlaz = '';
  for (let i = 0; i < tekst.length; i++) {
    const ch = tekst[i];
    const malo = ch.toLowerCase();
    const lat = CIR_U_LAT[malo];
    if (lat === undefined) {
      izlaz += ch;
    } else if (ch === malo) {
      izlaz += lat;
    } else if (lat.length === 2) {
      // Љ → „Lj“ osim ako je cela reč velikim slovima („LJ“)
      const sled = tekst[i + 1] || '';
      const pret = tekst[i - 1] || '';
      const svaVelika = (sled && jeVeliko(sled)) || (!/\p{L}/u.test(sled) && pret && jeVeliko(pret));
      izlaz += svaVelika ? lat.toUpperCase() : lat[0].toUpperCase() + lat[1];
    } else {
      izlaz += lat.toUpperCase();
    }
  }
  return izlaz;
}

function recLatUCir(rec) {
  const mala = rec.toLowerCase();
  const izuzetak = IZUZECI.some((p) => mala.includes(p));
  let izlaz = '';
  for (let i = 0; i < rec.length; i++) {
    const par = rec.slice(i, i + 2);
    const parMali = par.toLowerCase();
    if (!izuzetak && DIGRAFI[parMali]) {
      const c = DIGRAFI[parMali];
      izlaz += par[0] === parMali[0] ? c : c.toUpperCase();
      i++;
      continue;
    }
    const ch = rec[i];
    const malo = ch.toLowerCase();
    const c = LAT_U_CIR[malo];
    if (c === undefined) izlaz += ch;
    else izlaz += ch === malo ? c : c.toUpperCase();
  }
  return izlaz;
}

export function latUCir(tekst) {
  return tekst.replace(/[\p{Script=Latin}]+/gu, recLatUCir);
}

export function imaCirilicu(tekst) {
  return /\p{Script=Cyrillic}/u.test(tekst);
}

export function imaLatinicu(tekst) {
  return /\p{Script=Latin}/u.test(tekst);
}

/** Pismo teksta: 'cir' ako preovlađuje ćirilica, inače 'lat'. */
export function pismo(tekst) {
  const c = (tekst.match(/\p{Script=Cyrillic}/gu) || []).length;
  const l = (tekst.match(/\p{Script=Latin}/gu) || []).length;
  return c >= l ? 'cir' : 'lat';
}

const EN_RECI = /\b(the|what|who|how|why|when|where|was|were|did|does|you|your|about|tell|life|with|and|is|are|in|of|during)\b/gi;

/** Gruba provera da li je upit na engleskom (bar dve česte engleske reči, bez dijakritika). */
export function jeEngleski(tekst) {
  if (imaCirilicu(tekst) || /[čćžšđ]/i.test(tekst)) return false;
  return (tekst.match(EN_RECI) || []).length >= 2;
}
