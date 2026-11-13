# -*- coding: utf-8 -*-
"""Faza 2: data/_pages.jsonl -> data/entries.json, data/chunks.json

- deli tekst dnevnika na dnevne zapise po zaglavljima (bold red sa datumom),
- računa gregorijanski datum (+13 dana), dan, praznik, mesto,
- vezuje fusnote za zapis, označava teme i osobe (teme.json, porodica.json),
- deli zapise na odlomke za pretragu (chunks.json).

Pokretanje:  python scripts/02_segment.py
"""
import json
import os
import re
import sys
from datetime import date, timedelta

sys.stdout.reconfigure(encoding="utf-8")

KOREN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(KOREN, "data")

PRVA_STRANA = 9          # dnevnik počinje na str. 9
KRAJ_MARKER = "Литература коришћена"  # prva strana posle dnevnika

MESECI = [("јан", 1), ("феб", 2), ("мар", 3), ("апр", 4), ("мај", 5), ("јун", 6), ("јул", 7),
          ("авг", 8), ("сеп", 9), ("окт", 10), ("нов", 11), ("дец", 12)]
DANI = ["понедеоник", "уторак", "среда", "четвртак", "петак", "субота", "недеља"]
DAN_VARIJANTE = {"понедељак": "понедеоник", "четрвртак": "четвртак"}

SL = "а-яёјљњћђџА-ЯЈЉЊЋЂЏ"
RE_ZAGLAVLJE = re.compile(
    rf"^(?:Од\s+)?(?P<dani>\d{{1,2}}(?:\s*[.,]?\s*(?:и\s*)?\d{{1,2}})*)\s*\.?\s*(?P<mes>[{SL}]+)[.,]?\s*"
    rf"(?:(?:и|до)\s+(?P<d2>\d{{1,2}})\.?\s*(?P<m2>[{SL}]+)[.,]?\s*)?(?P<god>19\d\d)(?P<ost>.*)$"
)
RE_MARKER = re.compile(r"\s*⟦(\d+)⟧")
RE_NAPOMENA = re.compile(r"^(а\s+)?њи(хов|н)\s+\d|^\d")  # „њихов 2ги децембар“ — beleška o novom kalendaru


def mesec_br(rec):
    r = rec.lower()
    for pref, n in MESECI:
        if r.startswith(pref):
            return n
    return None


def parsiraj_zaglavlje(tekst):
    """Vraća rečnik sa datumima, danom, praznikom i mestom, ili None ako red nije zaglavlje."""
    cist = RE_MARKER.sub("", tekst).strip()
    m = RE_ZAGLAVLJE.match(cist)
    if not m or len(cist) > 120:
        return None
    mes = mesec_br(m.group("mes"))
    if not mes:
        return None
    god = int(m.group("god"))
    dani = [int(x) for x in re.findall(r"\d{1,2}", m.group("dani"))]
    try:
        d1 = date(god, mes, dani[0])
        if m.group("d2"):
            mes2 = mesec_br(m.group("m2"))
            d2 = date(god, mes2, int(m.group("d2")))
        else:
            d2 = date(god, mes, dani[-1])
    except (ValueError, TypeError):
        return None
    ost = re.sub(r"^\s*\.?\s*(године|година|годне|год\.)?", "", m.group("ost"))
    ost = re.sub(r"\.\s+(?=Београд|Ћуприја)", ", ", ost)
    delovi = [d.strip(" .") for d in ost.split(",") if d.strip(" .")]
    mesto, dan, praznici, napomene = None, None, [], []
    for d in delovi:
        mala = d.lower()
        zagrada = re.search(r"\(([^)]*)\)", d)
        bez_zagrade = re.sub(r"\s*\([^)]*\)", "", mala).strip()
        bez_zagrade = DAN_VARIJANTE.get(bez_zagrade, bez_zagrade)
        if d.startswith("Београд") or d.startswith("Ћуприја"):
            mesto = d.split()[0]
        elif bez_zagrade in DANI or all(x.strip() in DANI for x in re.split(r"\s+и\s+", bez_zagrade)):
            dan = bez_zagrade if dan is None else f"{dan} и {bez_zagrade}"
            if zagrada:
                (napomene if RE_NAPOMENA.match(zagrada.group(1)) else praznici).append(zagrada.group(1))
        elif RE_NAPOMENA.match(mala):
            napomene.append(d)
        else:
            praznici.append(d)
    return {"d1": d1, "d2": d2, "dan": dan, "praznik": ", ".join(praznici) or None,
            "napomena": ", ".join(napomene) or None, "mesto": mesto, "zaglavlje": cist}


def ucitaj_pasuse():
    """Ravna lista pasusa dnevnika; pasusi prelomljeni preko strana (ili umetka sa slikama) se spajaju."""
    ravno = []
    with open(os.path.join(DATA, "_pages.jsonl"), encoding="utf-8") as f:
        strane = [json.loads(l) for l in f]
    fusnote = {}
    ceka_praznik = None
    for s in strane:
        if s["strana"] < PRVA_STRANA or s.get("ilustracija"):
            continue
        if s["tekst"].startswith(KRAJ_MARKER):
            break
        for fn in s["fusnote"]:
            fusnote[fn["n"]] = fn["t"]
        for p in s["pasusi"]:
            if p["b"] and re.match(r"^Нова година 19\d\d", p["t"]):
                ceka_praznik = "Нова година"  # naslov iznad zapisa od 1. januara
                continue
            zag = parsiraj_zaglavlje(p["t"]) if p["b"] else None
            if zag:
                if ceka_praznik and not zag["praznik"]:
                    zag["praznik"] = ceka_praznik
                ceka_praznik = None
                ravno.append({"t": p["t"], "zag": zag, "s1": s["strana"], "s2": s["strana"], "p": False})
                continue
            pret = ravno[-1] if ravno else None
            if pret and not p["u"] and not pret.get("zag"):
                pret["t"] = pret["t"] + ("" if pret["p"] else " ") + p["t"]
                pret["p"] = p["p"]
                pret["s2"] = s["strana"]
            elif pret and pret.get("zag") and p["b"] and not p["u"]:
                # zaglavlje prelomljeno u dva reda
                novo = parsiraj_zaglavlje(pret["t"] + " " + p["t"])
                if novo:
                    pret["t"] += " " + p["t"]
                    pret["zag"] = novo
                else:
                    ravno.append({"t": p["t"], "zag": None, "s1": s["strana"], "s2": s["strana"], "p": p["p"]})
            else:
                ravno.append({"t": p["t"], "zag": None, "s1": s["strana"], "s2": s["strana"], "p": p["p"]})
    return ravno, fusnote


def ucitaj_json(ime, podrazumevano):
    put = os.path.join(DATA, ime)
    if os.path.exists(put):
        with open(put, encoding="utf-8") as f:
            return json.load(f)
    return podrazumevano


def napravi_oznacivace():
    """Regexi za teme (teme.json) i osobe (porodica.json). Ako fajlovi ne postoje, oznake su prazne."""
    teme = ucitaj_json("teme.json", [])
    porodica = ucitaj_json("porodica.json", {"osobe": []})
    re_teme = []
    for t in teme:
        # ključna reč je početak reči; sa „$“ na kraju mora da bude cela reč
        delovi = [re.escape(k[:-1].lower()) + "(?![а-яёјљњћђџ])" if k.endswith("$") else re.escape(k.lower())
                  for k in t["kljucne_reci"]]
        re_teme.append((t["id"], re.compile(r"(?<![а-яёјљњћђџ])(?:" + "|".join(delovi) + ")"), t.get("prag", 1)))
    re_osobe = []
    for o in porodica.get("osobe", []):
        oblici = o.get("oblici") or [o["ime"]]
        re_osobe.append((o["ime"], re.compile(r"(?<![А-Яа-яЈјЉљЊњЋћЂђЏџ])(?:" + "|".join(re.escape(x) for x in oblici) + r")(?![а-яёјљњћђџ])")))
    return re_teme, re_osobe


def oznaci(tekst, re_teme, re_osobe):
    mala = tekst.lower()
    teme = [tid for tid, rx, prag in re_teme if len(rx.findall(mala)) >= prag]
    osobe = [ime for ime, rx in re_osobe if rx.search(tekst)]
    return teme, osobe


def broj_reci(t):
    return len(t.split())


def podeli_na_odlomke(pasusi, cilj=380, maks=450, min_rep=120):
    """Deli pasuse zapisa na odlomke ~300–450 reči po granici pasusa (predug pasus po rečenicama)."""
    jedinice = []
    for p in pasusi:
        if broj_reci(p) <= maks:
            jedinice.append(p)
        else:
            recenice = re.split(r"(?<=[.!?…“])\s+(?=[„A-ZА-ЯЈЉЊЋЂЏ])", p)
            tek = ""
            for r in recenice:
                if tek and broj_reci(tek) + broj_reci(r) > cilj:
                    jedinice.append(tek)
                    tek = r
                else:
                    tek = (tek + " " + r).strip()
            if tek:
                jedinice.append(tek)
    odlomci, tek = [], []
    for j in jedinice:
        if tek and broj_reci("\n".join(tek)) + broj_reci(j) > maks:
            odlomci.append("\n".join(tek))
            tek = [j]
        else:
            tek.append(j)
            if broj_reci("\n".join(tek)) >= cilj:
                odlomci.append("\n".join(tek))
                tek = []
    if tek:
        if odlomci and broj_reci("\n".join(tek)) < min_rep:
            odlomci[-1] += "\n" + "\n".join(tek)
        else:
            odlomci.append("\n".join(tek))
    return odlomci


def main():
    ravno, fusnote = ucitaj_pasuse()
    re_teme, re_osobe = napravi_oznacivace()
    zapisi, tek, pre_prvog = [], None, []
    for p in ravno:
        if p["zag"]:
            tek = {"zag": p["zag"], "s1": p["s1"], "s2": p["s2"], "pasusi": [], "zag_t": p["t"]}
            zapisi.append(tek)
        elif tek is None:
            pre_prvog.append(p["t"])
        else:
            tek["pasusi"].append(p["t"])
            tek["s2"] = max(tek["s2"], p["s2"])

    # štamparske greške u godini (npr. „5. новембар 1916“ usred novembra 1915): datum mora da
    # legne u prozor od 10 dana posle prethodnog zapisa kad se zameni godina
    for i in range(1, len(zapisi)):
        pret, zag = zapisi[i - 1]["zag"]["d1"], zapisi[i]["zag"]
        if not (timedelta(0) <= zag["d1"] - pret <= timedelta(days=10)):
            for god in (pret.year, pret.year + 1):
                try:
                    kand = zag["d1"].replace(year=god)
                except ValueError:
                    continue
                if timedelta(0) <= kand - pret <= timedelta(days=10):
                    pomak = kand - zag["d1"]
                    stara = zag["d1"].year
                    zag["d1"], zag["d2"] = kand, zag["d2"] + pomak
                    bel = f"у издању је штампана година {stara}"
                    zag["napomena"] = f"{zag['napomena']}; {bel}" if zag["napomena"] else bel
                    print(f"  ispravljena godina: {zag['zaglavlje']} -> {kand.isoformat()}")
                    break

    izlaz, odlomci, vidjeni = [], [], {}
    for z in zapisi:
        zag = z["zag"]
        osnovni = zag["d1"].isoformat()
        n = vidjeni.get(osnovni, 0)
        vidjeni[osnovni] = n + 1
        zid = osnovni if n == 0 else f"{osnovni}-{chr(ord('a') + n)}"
        sirovo = [z["zag_t"]] + z["pasusi"]
        fus = [fusnote[int(k)] for t in sirovo for k in re.findall(r"⟦(\d+)⟧", t) if int(k) in fusnote]
        pasusi = [RE_MARKER.sub("", t).strip() for t in z["pasusi"]]
        pasusi = [t for t in pasusi if t]
        tekst = "\n".join(pasusi)
        greg = zag["d1"] + timedelta(days=13)
        dan_racun = DANI[greg.weekday()]
        teme, osobe = oznaci(tekst, re_teme, re_osobe)
        if zag["praznik"] and "vera" not in teme and any(t[0] == "vera" for t in re_teme):
            teme.append("vera")
        zapis = {
            "id": zid,
            "datum_jul": osnovni,
            "datum_do": zag["d2"].isoformat() if zag["d2"] != zag["d1"] else None,
            "datum_greg": greg.isoformat(),
            "dan": zag["dan"] or dan_racun,
            "dan_racunski": dan_racun,
            "praznik": zag["praznik"],
            "napomena": zag["napomena"],
            "mesto": zag["mesto"],
            "zaglavlje": zag["zaglavlje"],
            "strana_od": z["s1"],
            "strana_do": z["s2"],
            "tekst": tekst,
            "fusnote": fus,
            "osobe": osobe,
            "teme": teme,
        }
        izlaz.append(zapis)
        delovi = podeli_na_odlomke(pasusi) if pasusi else []
        for i, d in enumerate(delovi):
            t_teme, t_osobe = oznaci(d, re_teme, re_osobe)
            odlomci.append({
                "id": f"{zid}#{i + 1}",
                "entry_id": zid,
                "datum_jul": osnovni,
                "datum_greg": zapis["datum_greg"],
                "mesto": zapis["mesto"],
                "strana": z["s1"],
                "deo": i + 1,
                "delova": len(delovi),
                "tekst": d,
                "osobe": t_osobe,
                "teme": t_teme,
            })

    # mesto koje nedostaje u zaglavlju: preuzmi iz prethodnog zapisa
    for i, z in enumerate(izlaz):
        if not z["mesto"] and i > 0:
            z["mesto"] = izlaz[i - 1]["mesto"]
            z["mesto_pretpostavljeno"] = True
    mesta = {z["id"]: z["mesto"] for z in izlaz}
    for o in odlomci:
        o["mesto"] = mesta[o["entry_id"]]

    with open(os.path.join(DATA, "entries.json"), "w", encoding="utf-8") as f:
        json.dump(izlaz, f, ensure_ascii=False, indent=1)
    with open(os.path.join(DATA, "chunks.json"), "w", encoding="utf-8") as f:
        json.dump(odlomci, f, ensure_ascii=False, indent=1)
    print(f"Zapisa: {len(izlaz)}, odlomaka: {len(odlomci)}, fusnota vezano: {sum(len(z['fusnote']) for z in izlaz)} / {len(fusnote)}")
    if pre_prvog:
        print(f"Tekst pre prvog zaglavlja ({len(pre_prvog)} pasusa): {pre_prvog[0][:120]}")


if __name__ == "__main__":
    main()
