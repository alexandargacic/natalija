# -*- coding: utf-8 -*-
"""Provera korpusa: štampa samo brojke i kratke uzorke (nikad ceo tekst).

Pokretanje:  python scripts/check_corpus.py
"""
import json
import os
import sys
from collections import Counter

sys.stdout.reconfigure(encoding="utf-8")
DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")


def ucitaj(ime):
    put = os.path.join(DATA, ime)
    if not os.path.exists(put):
        return None
    with open(put, encoding="utf-8") as f:
        return json.load(f)


def main():
    z = ucitaj("entries.json")
    if z is None:
        sys.exit("Nema data/entries.json — pokrenite npm run prep.")
    print(f"ZAPISA: {len(z)}   reči: {sum(len(e['tekst'].split()) for e in z)}")
    print(f"  prvi: {z[0]['id']} ({z[0]['mesto']}, str. {z[0]['strana_od']})   poslednji: {z[-1]['id']} (str. {z[-1]['strana_do']})")
    print("  po godini:", dict(sorted(Counter(e["datum_jul"][:4] for e in z).items())))
    print("  po mestu:", dict(Counter(e["mesto"] for e in z)))
    print("  višednevnih:", sum(1 for e in z if e["datum_do"]), "  sa sufiksom:", [e["id"] for e in z if len(e["id"]) > 10])
    prazni = [e["id"] for e in z if not e["tekst"].strip()]
    print("  praznih:", prazni)
    kratki = [(e["id"], len(e["tekst"].split())) for e in z if 0 < len(e["tekst"].split()) < 8]
    print("  vrlo kratkih (<8 reči):", kratki[:10])
    nemonotono = [(z[i - 1]["id"], z[i]["id"]) for i in range(1, len(z)) if z[i]["datum_jul"] < z[i - 1]["datum_jul"]]
    print(f"  datumi ne rastu ({len(nemonotono)}):", nemonotono[:15])
    dan_razl = [(e["id"], e["dan"], e["dan_racunski"]) for e in z if e["dan_racunski"] not in e["dan"]]
    print(f"  dan u zaglavlju ≠ izračunat ({len(dan_razl)}):", dan_razl[:8])
    print("  mesto pretpostavljeno:", [e["id"] for e in z if e.get("mesto_pretpostavljeno")])
    print("  sa praznikom:", sum(1 for e in z if e["praznik"]), "  sa fusnotama:", sum(1 for e in z if e["fusnote"]),
          "  fusnota ukupno:", sum(len(e["fusnote"]) for e in z))
    rupa = []
    for i in range(1, len(z)):
        if z[i]["strana_od"] < z[i - 1]["strana_od"]:
            rupa.append(z[i]["id"])
    print("  strane ne rastu:", rupa[:10])

    teme = Counter(t for e in z for t in e["teme"])
    if teme:
        print("TEME (broj zapisa):")
        for t, n in teme.most_common():
            print(f"  {t}: {n}")
        print("  bez teme:", sum(1 for e in z if not e["teme"]))
    osobe = Counter(o for e in z for o in e["osobe"])
    if osobe:
        print("OSOBE (broj zapisa):", dict(osobe.most_common(20)))

    c = ucitaj("chunks.json")
    if c:
        duz = [len(x["tekst"].split()) for x in c]
        print(f"ODLOMAKA: {len(c)}   prosečno reči: {sum(duz) / len(duz):.0f}   min: {min(duz)}   max: {max(duz)}   >450: {sum(1 for d in duz if d > 450)}")
    for ime in ("osobe.json", "mesta.json", "pojmovnik.json", "porodica.json", "teme.json"):
        d = ucitaj(ime)
        if d is not None:
            n = len(d.get("osobe", d)) if isinstance(d, dict) else len(d)
            print(f"{ime}: {n} stavki")
    print("UZORAK", z[1]["id"], "|", z[1]["tekst"][:300].replace("\n", " ⏎ "))


if __name__ == "__main__":
    main()
