// Vremenska osa 1915–1918: godine, meseci sa trakom gustine zapisa, izbor dana, marker horizonta.

import { stanje, el, $, MESECI, MESECI_KRATKO, POSLEDNJI_DAN, formatDatum } from './stanje.js';

let naIzborDana = () => {};
let otvoren = null; // 'YYYY-MM'
const paneoDana = el('li', { class: 'osa-dani', hidden: true });

export function napraviOsu(kalendar, rukovalac) {
  naIzborDana = rukovalac;
  const lista = $('#osa-lista');
  lista.textContent = '';
  const poGodini = {};
  for (const m of kalendar.meseci) poGodini[m.mesec.slice(0, 4)] = (poGodini[m.mesec.slice(0, 4)] || 0) + m.broj;
  let godina = null;
  let mesto = null;
  for (const m of kalendar.meseci) {
    const [g, mes] = m.mesec.split('-');
    if (g !== godina) {
      godina = g;
      lista.append(el('li', { class: 'osa-godina' }, g, el('small', {}, `${poGodini[g]} записа`)));
    }
    // mesto pisanja: Ћуприја do kraja januara 1916, zatim Београд
    const mestoMeseca = m.mesec <= '1916-01' ? 'Ћуприја' : 'Београд';
    if (mestoMeseca !== mesto) {
      mesto = mestoMeseca;
      lista.append(el('li', { class: 'osa-mesto' }, mesto));
    }
    const naziv = `${MESECI[Number(mes) - 1]} ${g}`;
    lista.append(el('li', { class: 'osa-mesec', 'data-mesec': m.mesec },
      el('button', {
        type: 'button',
        'aria-expanded': 'false',
        'aria-label': `${naziv}: ${m.broj} записа`,
        onclick: () => otvoriMesec(otvoren === m.mesec ? null : m.mesec),
      },
      el('span', {}, MESECI_KRATKO[Number(mes) - 1]),
      el('span', { class: 'gustina', style: `--udeo:${Math.min(1, m.broj / 31).toFixed(3)}` }, el('i')))));
  }
  lista.append(paneoDana);
  osveziOsu();
}

function otvoriMesec(mesec, fokus = false) {
  otvoren = mesec;
  for (const li of document.querySelectorAll('.osa-mesec')) {
    const jeste = li.dataset.mesec === mesec;
    li.classList.toggle('otvoren', jeste);
    li.firstElementChild.setAttribute('aria-expanded', String(jeste));
    if (jeste) li.after(paneoDana);
  }
  paneoDana.hidden = !mesec;
  if (!mesec) return;
  const m = stanje.kalendar.meseci.find((x) => x.mesec === mesec);
  const [g, mes] = mesec.split('-');
  paneoDana.textContent = '';
  const mreza = el('div', { class: 'mreza' });
  for (const d of m.dani) {
    const iso = `${mesec}-${String(d.d).padStart(2, '0')}`;
    mreza.append(el('button', {
      type: 'button',
      'aria-label': `${d.d}. ${MESECI[Number(mes) - 1]} ${g}${d.do ? ` (запис до ${d.do}.)` : ''}`,
      'aria-current': stanje.rezim === 'dan' && stanje.datum === iso ? 'date' : null,
      onclick: () => naIzborDana(iso),
    }, String(d.d)));
  }
  paneoDana.append(el('h3', {}, `${MESECI[Number(mes) - 1]} ${g} — изаберите дан`), mreza);
  if (fokus) mreza.querySelector('button')?.focus();
  // na uskim ekranima traka je horizontalna: dovedi mesec u vidno polje
  document.querySelector(`.osa-mesec[data-mesec="${mesec}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  // na širokim ekranima panel dana je ispod meseca: neka ceo stane u vidno polje ose
  if (matchMedia('(min-width: 1100px)').matches) paneoDana.scrollIntoView({ block: 'nearest' });
}

export function zatvoriMesec() {
  otvoriMesec(null);
}

/** Osvežava marker horizonta i zatamnjene mesece prema režimu i izabranom danu. */
export function osveziOsu() {
  if (!stanje.kalendar) return;
  const horizont = stanje.rezim === 'dan' && stanje.datum ? stanje.datum : POSLEDNJI_DAN;
  const mesecHorizonta = horizont.slice(0, 7);
  document.querySelector('.osa-horizont-oznaka')?.remove();
  for (const li of document.querySelectorAll('.osa-mesec')) {
    li.classList.toggle('posle', li.dataset.mesec > mesecHorizonta);
    const jeste = li.dataset.mesec === mesecHorizonta;
    li.classList.toggle('horizont', jeste);
    if (jeste) {
      const oznaka = el('li', { class: 'osa-horizont-oznaka' }, `Наталија зна до: ${formatDatum(horizont)}`);
      (li.nextElementSibling === paneoDana && !paneoDana.hidden ? paneoDana : li).after(oznaka);
    }
  }
  // na širokom ekranu mesec izabranog dana ostaje otvoren; na uskom se panel dana zatvara
  // (inače bi prekrio traku sa izabranim danom)
  if (stanje.rezim === 'dan' && stanje.datum) {
    if (matchMedia('(min-width: 1100px)').matches) otvoriMesec(mesecHorizonta);
    else otvoriMesec(null);
  }
}
