// Linijske ikonice tema (24×24, bez ispune) — koristi ih mreža tema.

const PUTANJE = {
  hleb: '<path d="M4 11c0-3 3.5-5 8-5s8 2 8 5c0 1.5-1 2.5-2 3v4H6v-4c-1-.5-2-1.5-2-3Z"/><path d="M9 9.5v2M12 9v2M15 9.5v2"/>',
  vatra: '<path d="M12 3c1 3 4 4.5 4 8.5a4 4 0 0 1-8 0c0-1.5.5-2.5 1.5-3.5C10 9.5 11.5 7 12 3Z"/><path d="M5 20h14M8 17h8"/>',
  dete: '<circle cx="12" cy="7.5" r="3"/><path d="M6 20c0-4 2.5-7 6-7s6 3 6 7"/>',
  pismo: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="m3.5 7 8.5 6.5L20.5 7"/>',
  kaciga: '<path d="M4.5 15a7.5 7.5 0 0 1 15 0"/><path d="M3 15h18v2.5H3z"/><path d="M12 7.5V5"/>',
  novine: '<path d="M5 5h11v14H7a2 2 0 0 1-2-2V5Z"/><path d="M16 9h3v8a2 2 0 0 1-2 2"/><path d="M8 9h5M8 12h5M8 15h3"/>',
  svece: '<path d="M12 3c1 1.5 1.5 2.3 1.5 3.2a1.5 1.5 0 0 1-3 0C10.500 5.3 11 4.5 12 3Z"/><path d="M10 10h4v10h-4z"/><path d="M7 20h10"/>',
  kuca: '<path d="M4 11 12 4l8 7"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>',
  grad: '<path d="M3 20h18"/><path d="M5 20V9h5v11"/><path d="M10 20V5h5v15"/><path d="M15 20v-8h4v8"/><path d="M7 12h1M7 15h1M12 8h1M12 11h1M12 14h1"/>',
  zastava: '<path d="M6 21V4"/><path d="M6 5c3-1.5 5 1.5 8 0s4-.5 4-.5v8s-1-1-4 .5-5-1.5-8 0"/>',
};

export function ikona(ime) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${PUTANJE[ime] || PUTANJE.pismo}</svg>`;
}
