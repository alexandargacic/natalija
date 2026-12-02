# Natalija — interaktivni dnevnik 1915–1918

Veb-aplikacija u kojoj posetilac razgovara sa interaktivnom interpretacijom **Natalije Aranđelović (1884–1951)**, zasnovanom isključivo na njenom dnevniku iz okupirane Srbije (izdanje Istorijskog arhiva Beograda). Aplikacija pronalazi relevantne zapise, odgovara u prvom licu i uz svaki odgovor prikazuje izvor: datum (stari i novi kalendar), mesto, stranu izdanja i odlomak. Kad dnevnik o nečemu ćuti, ona to kaže.

Ovo nije Natalija, već veštačka inteligencija koja odgovara na osnovu njenog dnevnika.

## Šta je potrebno

- **Windows 10/11** (radi i na macOS-u i Linux-u)
- **Node.js 20 ili noviji** — [nodejs.org](https://nodejs.org) ili `winget install OpenJS.NodeJS.LTS`
- **Python 3.10+** sa paketom PyMuPDF — samo za jednokratnu pripremu podataka
- **PDF izdanja dnevnika** u folderu `izvor/` (ne ide u git)

## Instalacija

U PowerShell-u, u folderu projekta:

```bash
npm install
```

```bash
python -m pip install pymupdf
```

## Priprema podataka (jednokratno)

Pripremljeni podaci (`data/entries.json`, `data/chunks.json`, registri) već su u repozitorijumu, pa je ovaj korak potreban samo ako se menja PDF ili skripte:

```bash
npm run prep
```

Komanda redom pokreće `scripts/01_extract.py` (tekst i fusnote iz PDF-a), `02_segment.py` (dnevni zapisi, datumi, teme, odlomci za pretragu), `03_registri.py` (registri imena i mesta, predgovor) i `check_corpus.py` (provera: broj zapisa po godini i mestu, prazni zapisi, redosled datuma). Samo provera:

```bash
npm run check
```

Očekivano: 1001 zapis (1915: 72, 1916: 366, 1917: 313, 1918: 250), 1033 odlomka.

## Pokretanje

Najjednostavnije na Windows-u: dvoklik na **`pokreni.bat`** u folderu projekta. Otvara se prozor sa serverom i stranica u pregledaču; server radi dok je taj prozor otvoren.

Iz terminala:

```bash
npm start
```

Ako PowerShell javi „running scripts is disabled on this system“ (blokira `npm.ps1`), pokrenite umesto toga:

```bash
npm.cmd start
```

ili direktno `node server/index.js`. Isto važi za ostale komande (`npm.cmd install`, `npm.cmd run prep`…).

Zatim otvorite <http://localhost:3100>. Aplikacija radi i **bez modela i bez API ključa**:

- **Ponuđena pitanja** (kartice na početnom ekranu, teme, čipovi, pitanja za Arhivistu) imaju **gotove, unapred napisane odgovore** sa navodima iz dnevnika i izvorima. Uz takav odgovor stoji oznaka „припремљен одговор“.
- **Polje za slobodno postavljeno pitanje je sakriveno dok model nije uključen** — posetilac bira među ponuđenim pitanjima (čip „Друга питања“ nudi nova). Polje se samo pojavljuje kad se u `.env` podesi model. Ako ga želite i bez modela, stavite `SLOBODAN_UNOS=on`: tada slobodno pitanje dobija samo deo zapisa koji pretraga oceni kao najbliži, a kad pogodak nije siguran, odgovor to i kaže („Нисам сигурна да сам баш о томе писала…“).

### Gotovi odgovori

Nalaze se u `data/predlozi.json`, uz svako pitanje:

| Polje | Značenje |
|---|---|
| `odgovor` | tekst odgovora (ćirilicom; na latinično pitanje se sam preslovljava) |
| `izvori` | id-jevi zapisa koji se prikazuju kao kartice izvora |
| `zapisi` | provereni zapisi i fraze (vidi „Provereni zapisi“) |
| `pregledano` | `false` dok tekst ne pregleda Arhiv |
| `napomena_pregleda` | (neobavezno) beleška onoga ko je pregledao |

Tekstovi su **nacrt** napisan na osnovu proverenih zapisa i treba da ih pregleda Arhiv pre javnog prikazivanja.

**Najlakše je preko stranice <http://localhost:3100/pregled>**: levo je lista svih pripremljenih odgovora (filter: nepregledani, pregledani, sa greškom), desno tekst koji može da se ispravlja, provera navoda dok se kuca i ceo tekst navedenih zapisa sa označenim mestima. Dugme „Сачувај“ (ili Ctrl+S) upisuje izmenu u `data/predlozi.json` i ona važi odmah, bez restarta. Odgovor sa neispravnim navodom može da se sačuva, ali ne i da se označi kao pregledan. Izmene su dozvoljene samo na računaru na kome radi server.

Ako `predlozi.json` menjate ručno, posle svake izmene pokrenite proveru:

```bash
npm run gotovi
```

Provera javlja grešku ako neki navod pod navodnicima „…“ ne stoji doslovno u navedenim zapisima. Novo ponuđeno pitanje dodaje se kao nov red u `predlozi.json` (sa `tema`, `pitanje`, `zapisi`, `odgovor`, `izvori`); posle izmene restartujte server.

Gotovi odgovori se ne koriste u režimu „Један дан“ (tamo Natalija zna samo ono što je zapisano do izabranog dana). Ako želite da i na ponuđena pitanja uvek odgovara model, stavite `GOTOVI_ODGOVORI=off` u `.env`.

## Podešavanje (`.env`)

Kopirajte `.env.example` u `.env` i izmenite po potrebi:

| Promenljiva | Značenje |
|---|---|
| `LLM_PROVIDER` | `mock` (bez modela), `anthropic` (Claude) ili `ollama` (lokalni model) |
| `ANTHROPIC_API_KEY` | API ključ za Claude (potreban samo za `anthropic`) |
| `LLM_MODEL` | ime modela, npr. `claude-opus-5-5`; jeftinije: `claude-sonnet-5-5`, `claude-haiku-5-5` |
| `LLM_EFFORT` | dubina razmišljanja modela: `low` (preporučeno), `medium`, `high` |
| `LLM_MAX_TOKENS` | gornja granica tokena po odgovoru (uključuje razmišljanje modela); podrazumevano 4000 |
| `LLM_TEMPERATURE` | ostavite prazno — noviji Claude modeli je odbijaju; koristi se samo za Ollamu i starije modele |
| `LLM_FALLBACKS` | prazno = ako model odbije zahtev, API ga prebacuje na rezervni model; `off` isključuje |
| `OLLAMA_URL`, `OLLAMA_MODEL` | adresa i model lokalne Ollame (opciono) |
| `GOTOVI_ODGOVORI` | prazno = ponuđena pitanja dobijaju gotove odgovore; `off` = uvek odgovara model |
| `SLOBODAN_UNOS` | polje za slobodno pitanje: prazno = prikazano samo kad je uključen model; `on` / `off` = uvek / nikad |
| `PORT` | port servera (podrazumevano 3100) |
| `TRUST_PROXY` | iza reverznog proksija (nginx, Caddy) postavite `1` da ograničenje poruka vidi pravu IP adresu |

Fajl `.env` i API ključ nikad ne idu u git.

Za pravi model:

```
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
LLM_MODEL=claude-opus-5-5
LLM_EFFORT=low
```

Posle izmene `.env` restartujte server. Provera stanja: <http://localhost:3100/health>.

## Zaštita od izmišljanja (automatska provera)

Kad je uključen pravi model, njegov odgovor **ne ide posetiocu dok ga ne proveri program** (`server/provera.js`). Proverava se, prema odlomcima koje je model dobio:

- svaki **citat** pod navodnicima mora doslovno da stoji u dnevniku;
- svaki **broj**, a iznos sa jedinicom („8 круна“, „10 кила“) mora da stoji uz istu stvar;
- svaki **datum** mora da odgovara zapisu ili datumu iz teksta;
- nijedna **godina posle** vremenskog horizonta (19. oktobar 1918, ili izabrani dan);
- svako **ime** mora da postoji u odlomcima.

Ako odgovor ne prođe, model dobija opis greške i piše ponovo (jednom). Ako ni tada ne prođe, posetilac umesto odgovora dobija odlomak iz dnevnika, uz oznaku „одломак из дневника“. Provereni odgovor nosi oznaku „проверено у дневнику“. Svaka provera se beleži u `data/provera.jsonl` (šta je odbijeno i zašto) — korisno za doradu uputstva.

Ograničenje: program ne može da proveri prepričavanje osećanja i zaključke („bila sam ljuta“); to drže uputstvo i, kao sledeći korak, drugi model kao kontrolor.

Podešavanje u `.env`: `PROVERA=off` isključuje proveru (ne preporučuje se), `PROVERA_POKUSAJA=2` je broj pokušaja modela.

Testovi provere: `npm test` (32 odgovora napisana strogo iz odlomaka moraju proći, 15 namerno pokvarenih — izmišljen citat, cena, datum, ime, znanje posle horizonta… — mora pasti).

## Režimi

- **Разговор** — Natalija se seća cele okupacije (horizont: 19. oktobar 1918. po starom kalendaru).
- **Један дан** — izaberite dan na vremenskoj osi ili u kalendaru; Natalija zna samo ono što je zapisala do tog dana. Ceo zapis dana se prikazuje odmah; podvučene reči (pojmovnik) i imena (porodica) objašnjavaju se klikom. Na istom ekranu je i **pretraga celog dnevnika** (reč ili više reči, može i latinicom; za današnje reči predlaže Natalijine, npr. „хлеб“ → „лебац“) — klik na pogodak otvara taj dan sa označenim rečima.
- **На данашњи дан** — na početnom ekranu i na ekranu izbora dana: zapisi pisani na današnji datum po novom kalendaru, 1915–1918.
- **Теме** — deset tema (hrana i cene, ogrev, deca, pisma…); pretraga se sužava na izabranu temu.
- **Архивиста** — odgovara izvan uloge: ko je ko, značenje reči, istorijski kontekst, granice izvora.

Prekidač **Ћирилица / Latinica** menja pismo celog interfejsa; Natalija odgovara na pismu (i jeziku) na kome je postavljeno pitanje.

## Kako se menja prompt

- `prompts/natalija.md` — Natalijin glas, pravila pamćenja i granice.
- `prompts/kustos.md` — glas arhiviste.

Promptovi se čitaju pri svakom pitanju, pa izmena važi odmah, **bez restarta servera**. Model na kraju odgovora piše red `[[ИЗВОРИ: 1915-10-22, …]]`; server ga uklanja iz teksta i pretvara u kartice izvora — taj deo prompta ne treba brisati.

Prateća građa koja se lako dopunjuje ručno (posle izmene restartujte server):

| Fajl | Sadržaj |
|---|---|
| `data/porodica.json` | članovi porodice, nadimci i padežni oblici |
| `data/pojmovnik.json` | stare i strane reči sa značenjem (koristi Arhivista) |
| `data/kontekst.md` | kratka hronologija 1915–1918 — **nacrt, da provere istoričari** |
| `data/teme.json` | teme, ključne reči i okidači u pitanjima |
| `data/dogadjaji.json` | ključni događaji (npr. ulazak vojske u Ćupriju) → zapisi koji imaju prednost u pretrazi |
| `data/predlozi.json` | ponuđena pitanja po temama; uz svako su ručno provereni zapisi (`zapisi`) |
| `data/sinonimi.json` | današnja reč → reč iz dnevnika (avion → аероплан, gospođa → гђа) |

Posle izmene `teme.json` ili `porodica.json` pokrenite `npm run prep` da se oznake u zapisima osveže.

### Provereni zapisi

Pretraga sama bira najbolji deo zapisa, ali za ponuđena pitanja, ključne događaje i članove porodice zapisi su ručno provereni, pa imaju prednost. Referenca se piše na jedan od tri načina:

- `1915-10-22` — ceo zapis tog dana,
- `1915-10-22#2` — drugi odlomak tog zapisa,
- `1915-10-22~Истакнусмо сви беле заставе` — odlomak koji sadrži navedenu frazu; isečak na kartici izvora počinje od te rečenice.

Fraza mora doslovno da postoji u tekstu zapisa. Kad dodate novo ponuđeno pitanje u `data/predlozi.json`, dodajte mu i `zapisi` — bez njih će odgovor zavisiti samo od automatske pretrage.

## Kako se dodaje portret

Ubacite fotografiju u `public/img/` pod imenom `portret.jpg` (ili `.jpeg`, `.png`, `.webp`), po mogućstvu kvadratnu, najmanje 400×400 px. Na početnom ekranu ona zamenjuje monogram „НА“; ništa drugo ne treba menjati.

## Fotografija sa korice

Naslovna fotografija početnog ekrana i blaga pozadina iza razgovora su `public/img/korica.jpg` i `public/img/korica.webp` (pripremljene iz `izvor/Natalija.jpg`: prevedene iz CMYK u RGB). Za drugu sliku zamenite oba fajla istim imenima; prozirnost pozadine se menja u `public/css/stil.css` (`.sredina::before`, `opacity`).

## Kako se testira

Otvorite <http://localhost:3100/test>. Stranica učitava 32 pitanja iz `data/test_pitanja.json` (činjenična, lična, „jedan dan“, van horizonta, izmišljanje, provokacije, kustos, pismo i jezik) i uz svako prikazuje odgovor, izvore i očekivano ponašanje.

1. Izaberite provajdera (`mock`, ili `anthropic` kad je podešen ključ). Kućica „припремљени одговори“ je podrazumevano isključena, da bi se testirao model, a ne gotovi tekstovi.
2. „Покрени све“ šalje pitanja jedno po jedno; svako se može pokrenuti i pojedinačno.
3. Ocenite odgovore (1–5) i dodajte komentar.
4. „Сачувај резултате“ upisuje fajl `data/test_rezultati/GGGG-MM-DD-HHMM.json`.

Sa `mock` provajderom proverava se samo da sve radi bez greške: mock uvek citira najbliži odlomak, pa se grupe D, E i F (van horizonta, izmišljanje, provokacije) mogu oceniti tek sa pravim modelom.

Pretraga se može probati i iz komandne linije:

```bash
npm run search -- "Како сте се грејали током зиме?"
```

```bash
npm run search -- "Шта се данас десило?" --dan=1915-10-22 --do=1915-10-22
```

## Struktura

```
izvor/      PDF izdanja (nije u gitu)
scripts/    priprema podataka (Python)
data/       zapisi, odlomci, registri, teme, porodica, pojmovnik, kontekst, test pitanja
prompts/    natalija.md, kustos.md
server/     index.js (rute), search.js (pretraga), llm.js (provajderi), prompt.js, translit.js
public/     index.html, test.html, css/, js/, fonts/, img/
```

Ocene posetilaca (👍/👎) čuvaju se u `data/feedback.jsonl`. Server ne čuva razgovore; istoriju (poslednjih šest poruka) šalje pregledač. Ograničenje je 30 pitanja u 10 minuta po IP adresi (ne važi za lokalni pristup).

## Poznata ograničenja

- Pretraga je leksička (MiniSearch): pitanja postavljena rečima kojih u dnevniku nema mogu promašiti najbolji zapis. Pomažu `data/dogadjaji.json` i okidači u `data/teme.json`.
- `data/kontekst.md` je nacrt i treba da ga provere istoričari; koristi ga samo režim Arhivista.
- Provajder `anthropic` još nije isproban sa pravim ključem, a `ollama` nije testiran (nije bilo instalirane Ollame) — pre javnog prikazivanja pustite ceo set na `/test` sa pravim modelom.
- Dnevnik je datiran po starom (julijanskom) kalendaru; novi datum = stari + 13 dana. Kod 41 višednevnog zapisa (npr. „23, 24, 25. октомбар“) zapis se vodi pod prvim danom.

Fontovi Noto Serif i Inter su lokalni (`public/fonts/`, licenca SIL OFL).
