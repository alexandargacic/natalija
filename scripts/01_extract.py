# -*- coding: utf-8 -*-
"""Faza 1: PDF -> data/_pages.jsonl

Za svaku stranu izdanja: očišćen tekst po pasusima, fusnote odvojene.
U tekstu pasusa fusnota je označena kao ⟦N⟧ (02_segment.py je vezuje za zapis i uklanja).

Pokretanje:  python scripts/01_extract.py
"""
import glob
import json
import os
import re
import sys
import unicodedata
from collections import Counter

import pymupdf

sys.stdout.reconfigure(encoding="utf-8")

KOREN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IZVOR = os.path.join(KOREN, "izvor")
IZLAZ = os.path.join(KOREN, "data", "_pages.jsonl")

SHY = "­"  # meka crtica (prelom reči na kraju reda)

# latinična slova koja izgledaju kao ćirilična (greške u slogu)
HOMO = {
    "a": "а", "e": "е", "o": "о", "p": "р", "c": "с", "x": "х", "y": "у", "j": "ј",
    "A": "А", "B": "В", "C": "С", "E": "Е", "H": "Н", "J": "Ј", "K": "К", "M": "М",
    "O": "О", "P": "Р", "T": "Т", "X": "Х", "Y": "У",
}
SAMA_SLOVA = {"a": "а", "o": "о", "y": "у", "c": "с", "A": "А", "O": "О", "Y": "У", "C": "С"}

# ručne ispravke preloma sa pravom crticom
ISPRAVKE = {"Атанацко-вићевих": "Атанацковићевих"}

RE_REC = re.compile(r"[A-Za-zÀ-ÿЀ-ӿ]+")
RE_CIR = re.compile(r"[Ѐ-ӿ]")
RE_LAT = re.compile(r"[A-Za-zÀ-ÿ]")

stat = Counter()


def normalizuj_pismo(tekst):
    """Latinična slova unutar ćiriličnih reči -> ćirilica; usamljeno a/o/y/c ispred ćirilične reči."""
    reci = list(RE_REC.finditer(tekst))
    izlaz = []
    kraj = 0
    for i, m in enumerate(reci):
        r = m.group()
        nova = r
        ima_c, ima_l = RE_CIR.search(r), RE_LAT.search(r)
        if ima_c and ima_l:
            if all((not RE_LAT.match(ch)) or ch in HOMO for ch in r):
                nova = "".join(HOMO.get(ch, ch) for ch in r)
                stat["mesana_rec_popravljena"] += 1
            else:
                stat["mesana_rec_ostavljena"] += 1
        elif len(r) == 1 and r in SAMA_SLOVA:
            sled = reci[i + 1].group() if i + 1 < len(reci) else None
            pret = reci[i - 1].group() if i > 0 else None
            if sled is not None:
                cir_okolina = bool(RE_CIR.search(sled)) and not RE_LAT.search(sled)
            else:
                cir_okolina = pret is not None and bool(RE_CIR.search(pret))
            # „à“ i slični ostaju; menjamo samo ako je sledeća reč ćirilična i prethodna nije latinična
            if cir_okolina and not (pret and RE_LAT.search(pret) and not RE_CIR.search(pret)):
                nova = SAMA_SLOVA[r]
                stat["samo_slovo_popravljeno"] += 1
        izlaz.append(tekst[kraj:m.start()])
        izlaz.append(nova)
        kraj = m.end()
    izlaz.append(tekst[kraj:])
    return "".join(izlaz)


def sredi(tekst):
    tekst = unicodedata.normalize("NFC", tekst).replace("\t", " ").replace(" ", " ")
    tekst = re.sub(r" {2,}", " ", tekst)
    return tekst.strip()


def vizuelne_linije(strana):
    """Spaja 'line' objekte sa istom osnovnom linijom u jednu vizuelnu liniju (lista spanova)."""
    sirove = []
    for b in strana.get_text("dict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            spanovi = [s for s in l["spans"] if s["text"]]
            if not spanovi:
                continue
            glavni = max(spanovi, key=lambda s: (s["size"], len(s["text"])))
            sirove.append({"y": glavni["origin"][1], "x": l["bbox"][0], "spanovi": spanovi})
    sirove.sort(key=lambda r: (round(r["y"]), r["x"]))
    linije = []
    for r in sirove:
        if linije and abs(linije[-1]["y"] - r["y"]) < 3:
            linije[-1]["spanovi"].extend(r["spanovi"])
            linije[-1]["x"] = min(linije[-1]["x"], r["x"])
        else:
            linije.append(r)
    for l in linije:
        l["spanovi"].sort(key=lambda s: s["bbox"][0])
    return linije


def dominantna_velicina(spanovi):
    c = Counter()
    for s in spanovi:
        c[round(s["size"], 1)] += len(s["text"].strip())
    return c.most_common(1)[0][0]


def obradi_stranu(strana, br):
    linije = vizuelne_linije(strana)
    telo, fus_linije = [], []
    for l in linije:
        tekst = "".join(s["text"] for s in l["spanovi"])
        if not tekst.strip():
            continue
        vel = dominantna_velicina(l["spanovi"])
        if l["y"] < 42 and vel <= 8.5:
            stat["zivi_naslov"] += 1
            continue
        if l["y"] > 585 and tekst.strip().isdigit():
            if int(tekst.strip()) != br:
                stat["broj_strane_neslaganje"] += 1
            continue
        if abs(vel - 9.0) < 0.3:
            fus_linije.append(l)
        else:
            l["vel"] = vel
            telo.append(l)

    # fusnote: počinju sitnim brojem (5.2)
    fusnote = []
    for l in fus_linije:
        prvi = l["spanovi"][0]
        if prvi["size"] < 6 and prvi["text"].strip().isdigit():
            ostatak = "".join(s["text"] for s in l["spanovi"][1:])
            fusnote.append({"n": int(prvi["text"].strip()), "t": ostatak})
        elif fusnote:
            pret = fusnote[-1]["t"].rstrip(" ")
            dod = "".join(s["text"] for s in l["spanovi"])
            fusnote[-1]["t"] = pret[:-1] + dod if pret.endswith(SHY) else pret + " " + dod
        else:
            # nastavak fusnote sa prethodne strane
            fusnote.append({"n": None, "t": "".join(s["text"] for s in l["spanovi"])})
    for f in fusnote:
        f["t"] = normalizuj_pismo(sredi(f["t"].replace(SHY, "")))

    # telo: pasusi po uvlaci prvog reda
    pasusi = []
    if telo:
        margina = Counter(round(l["x"]) for l in telo if l["vel"] == 10.5).most_common(1)
        margina = margina[0][0] if margina else min(round(l["x"]) for l in telo)
        for l in telo:
            delovi, bold, ukupno = [], 0, 0
            for s in l["spanovi"]:
                t = s["text"]
                cist = t.strip()
                if s["size"] < 7 and cist.isdigit():
                    delovi.append(f"⟦{int(cist)}⟧" + (" " if t.endswith(" ") else ""))
                    stat["marker_fusnote"] += 1
                    continue
                delovi.append(t)
                ukupno += len(cist)
                if "Bold" in s["font"]:
                    bold += len(cist)
            tekst = "".join(delovi).rstrip(" ")
            je_bold = ukupno > 0 and bold / ukupno > 0.8
            uvucen = round(l["x"]) - margina >= 8
            if pasusi and not uvucen and not je_bold and not pasusi[-1]["b"]:
                p = pasusi[-1]
                if p["t"].endswith(SHY):
                    p["t"] = p["t"][:-1] + tekst
                elif p["t"].endswith("-") and not p["t"].endswith(" -"):
                    p["t"] = p["t"] + tekst  # prava crtica na kraju reda: bez razmaka
                else:
                    p["t"] = p["t"] + " " + tekst
            else:
                pasusi.append({"t": tekst, "b": je_bold, "u": uvucen or je_bold})
            if tekst.endswith("-"):
                stat["red_zavrsava_crticom"] += 1

    prelom = bool(pasusi) and pasusi[-1]["t"].endswith(SHY)
    for p in pasusi:
        if prelom and p is pasusi[-1]:
            p["t"] = p["t"][:-1]
        p["t"] = normalizuj_pismo(sredi(p["t"].replace(SHY, "")))
    pasusi = [p for p in pasusi if p["t"]]
    for p in pasusi:
        for lose, dobro in ISPRAVKE.items():
            p["t"] = p["t"].replace(lose, dobro)
    cist_tekst = "\n".join(re.sub(r"\s*⟦\d+⟧", "", p["t"]) for p in pasusi)
    # strane sa ilustracijama (umetak 225–240, kolofon): sitni natpisi bez broja i gotovo bez teksta
    if any(f["n"] is None for f in fusnote) and len(cist_tekst) < 200:
        stat["strana_ilustracija"] += 1
        return {"strana": br, "tekst": "", "pasusi": [], "fusnote": [], "prelom": False,
                "ilustracija": True, "natpisi": [f["t"] for f in fusnote]}
    return {"strana": br, "tekst": cist_tekst, "pasusi": pasusi, "fusnote": fusnote, "prelom": prelom}


def main():
    pdfovi = sorted(glob.glob(os.path.join(IZVOR, "*.pdf")))
    if not pdfovi:
        sys.exit("Nema PDF-a u folderu izvor/ — stavite tamo izdanje dnevnika.")
    dok = pymupdf.open(pdfovi[0])
    os.makedirs(os.path.dirname(IZLAZ), exist_ok=True)
    br_fus = 0
    with open(IZLAZ, "w", encoding="utf-8") as f:
        for i in range(len(dok)):
            rez = obradi_stranu(dok[i], i + 1)
            br_fus += len(rez["fusnote"])
            f.write(json.dumps(rez, ensure_ascii=False) + "\n")
            if i + 1 in (10, 11):
                print(f"--- str. {i + 1} (uzorak): {rez['tekst'][:400]}")
                if rez["fusnote"]:
                    print(f"    fusnote: {rez['fusnote']}")
    print(f"Strana: {len(dok)}, fusnota: {br_fus}")
    for k, v in sorted(stat.items()):
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
