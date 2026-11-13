# -*- coding: utf-8 -*-
"""Faza 2.4: registri iz PDF-a -> data/osobe.json, data/mesta.json; predgovor -> data/predgovor.md

Registri su dvokolonski: odrednica počinje na margini kolone, nastavak je uvučen.
Format izlaza: [{"ime": "...", "strane": [12, 15, ...]}]

Pokretanje:  python scripts/03_registri.py
"""
import glob
import json
import os
import re
import sys
import unicodedata

import pymupdf

sys.stdout.reconfigure(encoding="utf-8")
KOREN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(KOREN, "data")
SHY = "­"

NASLOV_OSOBE = "Регистар личних имена"
NASLOV_MESTA = "Регистар географских појмова"
RE_ODREDNICA = re.compile(r"^(?P<ime>.*?\D)\s+(?P<strane>\d{1,3}(?:\s*[,–-]\s*\d{1,3})*)\s*,?$")


def linije_strane(strana):
    """Redovi registra razvrstani u levu i desnu kolonu, odozgo nadole.

    Radi nad pojedinačnim rečima (get_text("words")), jer PyMuPDF spaja obe kolone u isti red.
    Bold redovi (naslov registra, slova azbuke) se preskaču.
    """
    # leva kolona počinje na x=28 (neparne strane) ili x=48 (parne); desna je 206 pt udesno
    leva = 28 if (strana.number + 1) % 2 else 48
    granica = leva + 195
    bold = set()
    for b in strana.get_text("dict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            for sp in l["spans"]:
                if "Bold" in sp["font"]:
                    bold.add(tuple(sp["bbox"]))
    kolone = ({}, {})
    for x0, y0, x1, y1, rec, *_ in strana.get_text("words"):
        if y0 > 585 or y0 < 42:
            continue
        if any(bx0 - 2 <= x0 <= bx1 and by0 - 3 <= (y0 + y1) / 2 <= by1 + 3 for bx0, by0, bx1, by1 in bold):
            continue
        kol = kolone[0 if x0 < granica else 1]
        kljuc = next((k for k in kol if abs(k - y1) < 3), y1)
        kol.setdefault(kljuc, []).append((x0, rec))
    izlaz = []
    for k, kol in enumerate(kolone):
        if not kol:
            continue
        redovi = [(y, min(x for x, _ in reci), " ".join(r for _, r in sorted(reci))) for y, reci in kol.items()]
        redovi.sort()
        margina = leva + 206 * k
        for y, x, t in redovi:
            izlaz.append((x - margina >= 8, t))
    return izlaz


def parsiraj_registar(dok, od, do):
    odrednice, tek = [], None
    for i in range(od, do):
        for uvucen, t in linije_strane(dok[i]):
            if uvucen and tek is not None:
                tek = tek[:-1] + t.strip() if tek.rstrip().endswith(SHY) else tek.rstrip() + " " + t.strip()
            else:
                if tek is not None:
                    odrednice.append(tek)
                tek = t.strip()
    if tek:
        odrednice.append(tek)
    rez, lose = [], []
    for o in odrednice:
        o = unicodedata.normalize("NFC", o.replace(SHY, "").replace("\t", " "))
        o = re.sub(r"\s{2,}", "  ", o).strip()
        m = RE_ODREDNICA.match(o)
        if not m:
            lose.append(o)
            continue
        strane = []
        for deo in re.split(r"\s*,\s*", m.group("strane")):
            if re.search(r"[–-]", deo):
                a, b = [int(x) for x in re.split(r"\s*[–-]\s*", deo)]
                strane.extend(range(a, b + 1))
            elif deo:
                strane.append(int(deo))
        rez.append({"ime": m.group("ime").strip(" ,"), "strane": strane})
    return rez, lose


def main():
    pdfovi = sorted(glob.glob(os.path.join(KOREN, "izvor", "*.pdf")))
    if not pdfovi:
        sys.exit("Nema PDF-a u folderu izvor/.")
    dok = pymupdf.open(pdfovi[0])
    poc_o = poc_m = None
    for i in range(len(dok) - 30, len(dok)):
        t = dok[i].get_text()
        if NASLOV_OSOBE in t and poc_o is None:
            poc_o = i
        if NASLOV_MESTA in t and poc_m is None:
            poc_m = i
    if poc_o is None or poc_m is None:
        sys.exit("Nisu nađeni naslovi registara.")
    kraj = len(dok) - 1
    while kraj > poc_m and not any(ch.isdigit() for ch in dok[kraj - 1].get_text()[:200]):
        kraj -= 1
    osobe, lose_o = parsiraj_registar(dok, poc_o, poc_m)
    mesta, lose_m = parsiraj_registar(dok, poc_m, len(dok) - 1)
    for ime, podaci in (("osobe.json", osobe), ("mesta.json", mesta)):
        with open(os.path.join(DATA, ime), "w", encoding="utf-8") as f:
            json.dump(podaci, f, ensure_ascii=False, indent=0)
    print(f"osobe.json: {len(osobe)} odrednica (neparsirano {len(lose_o)}): {[o['ime'] for o in osobe[:4]]}")
    print(f"mesta.json: {len(mesta)} odrednica (neparsirano {len(lose_m)}): {[o['ime'] for o in mesta[:4]]}")
    for l in (lose_o + lose_m)[:8]:
        print("   neparsirano:", l[:90])

    # predgovor („Reč priređivača“, str. 5–7) — koristi ga samo režim Kustos
    put = os.path.join(DATA, "_pages.jsonl")
    if os.path.exists(put):
        with open(put, encoding="utf-8") as f:
            strane = [json.loads(l) for l in f][4:7]
        pasusi, fus = [], []
        for s in strane:
            for p in s["pasusi"]:
                t = re.sub(r"\s*⟦\d+⟧", "", p["t"])
                if pasusi and not p["u"] and not p["b"] and len(t) > 40:
                    pasusi[-1] += " " + t
                else:
                    pasusi.append(t)
            fus.extend(f["t"] for f in s["fusnote"])
        with open(os.path.join(DATA, "predgovor.md"), "w", encoding="utf-8") as f:
            f.write("# " + pasusi[0] + "\n\n" + "\n\n".join(pasusi[1:]) + "\n\n" + "\n".join(f"- Напомена: {x}" for x in fus) + "\n")
        print(f"predgovor.md: {len(pasusi)} pasusa")


if __name__ == "__main__":
    main()
