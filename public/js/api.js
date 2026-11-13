// Pozivi servera. Razgovor stiže kao SSE tok (događaji: meta, token, izvori, kraj, greska).

export class GreskaApi extends Error {
  constructor(poruka, status) {
    super(poruka);
    this.status = status;
  }
}

export async function uzmi(url) {
  const o = await fetch(url);
  if (!o.ok) {
    const t = await o.json().catch(() => ({}));
    throw new GreskaApi(t.greska || 'Сервер није одговорио.', o.status);
  }
  return o.json();
}

export async function posalji(url, telo) {
  const o = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(telo) });
  const t = await o.json().catch(() => ({}));
  if (!o.ok) throw new GreskaApi(t.greska || 'Сервер није одговорио.', o.status);
  return t;
}

/**
 * @param {object} telo  {pitanje, rezim, datum, tema, istorija, provajder}
 * @param {Record<string, (podaci: any) => void>} rukovaoci  po imenu događaja
 * @param {AbortSignal} [signal]
 */
export async function razgovor(telo, rukovaoci, signal) {
  const o = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(telo),
    signal,
  });
  if (!o.ok || !o.body) {
    const t = await o.json().catch(() => ({}));
    throw new GreskaApi(t.greska || 'Мастило је нестало — покушајте поново за тренутак.', o.status);
  }
  const citac = o.body.getReader();
  const dekoder = new TextDecoder();
  let ostatak = '';
  for (;;) {
    const { value, done } = await citac.read();
    if (done) break;
    ostatak += dekoder.decode(value, { stream: true });
    const blokovi = ostatak.split('\n\n');
    ostatak = blokovi.pop();
    for (const blok of blokovi) {
      const dogadjaj = (blok.match(/^event: (.*)$/m) || [])[1];
      const podaci = (blok.match(/^data: (.*)$/m) || [])[1];
      if (!dogadjaj || !podaci) continue;
      rukovaoci[dogadjaj]?.(JSON.parse(podaci));
    }
  }
}
