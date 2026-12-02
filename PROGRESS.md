# PROGRESS

## Faza 0 — Postavka
- [x] 0.1 Node/Python verzije, git init, .gitignore, package.json, .env.example
- [x] 0.2 PROGRESS.md, provera PDF-a, prvi commit

## Faza 1 — Ekstrakcija teksta
- [x] 1.1 scripts/01_extract.py → data/_pages.jsonl (čišćenje, spajanje reči, normalizacija pisma)
- [x] 1.2 Odvajanje fusnota

## Faza 2 — Segmentacija i metapodaci
- [x] 2.1 scripts/02_segment.py → data/entries.json + scripts/check_corpus.py
- [x] 2.2 Gregorijanski datum, dan, praznik; chunks.json
- [x] 2.3 porodica.json, teme.json, označavanje tema i osoba
- [x] 2.4 scripts/03_registri.py → osobe.json, mesta.json; pojmovnik.json, kontekst.md

## Faza 3 — Pretraga
- [x] 3.1 server/translit.js + server/search.js (MiniSearch, nadimci, filteri)
- [x] 3.2 CLI `npm run search`, provera na 5 pitanja grupe A

## Faza 4 — Server i LLM sloj (prvo mock)
- [x] 4.1 prompts/natalija.md, prompts/kustos.md, server/prompt.js
- [x] 4.2 server/llm.js (mock + anthropic, streaming, [[ИЗВОРИ]])
- [x] 4.3 server/index.js (rute, SSE, rate limit)

## Faza 5 — Frontend
- [x] 5.1 Osnova: index.html, CSS promenljive, fontovi, tamna tema, zaglavlje, početni ekran
- [x] 5.2 Razgovor: streaming, efekat mastila, unos, čipovi, greške, feedback
- [x] 5.3 Desna kolona izvora + fioka sa celim zapisom
- [x] 5.4 Vremenska osa i režim „Један дан“
- [x] 5.5 Režimi „Теме“ i „Кустос“; prekidač Ћирилица/Latinica
- [x] 5.6 Mobilni raspored i pristupačnost

## Faza 6 — Pravi model
- [~] 6.1 Uključi anthropic provajder — PRESKOČENO: nema API ključa (kod je spreman, vidi belešku 6)
- [ ] 6.2 Proba 10 pitanja, popravke prompta — ČEKA API ključ

## Faza 7 — Stranica za testiranje
- [x] 7.1 data/test_pitanja.json
- [x] 7.2 public/test.html (/test)
- [x] 7.3 Ceo set prolazi sa mock

## Faza 8 — Završnica
- [x] 8.1 README.md
- [x] 8.2 Pregled, commit „v0.1“

## Faza 9 — Opciono
- [ ] Ollama provajder; vektorska pretraga; „На данашњи дан“; TTS

## Beleške
- 0.1: Python 3.12.10, git 2.56. Node NIJE bio instaliran — pokrenuta instalacija `winget install OpenJS.NodeJS.LTS` (ako nije uspela, instalirati ručno sa nodejs.org pre Faze 3). PyMuPDF 1.2x instaliran preko pip. Git identitet postavljen samo lokalno za ovaj repo (`git config user.name/user.email` — promeniti po želji).
- 0.2: PDF se zove `izvor/Dnevnik Natalije Arandelovic web.pdf` (drugačije nego u CLAUDE.md) — skripte uzimaju prvi `*.pdf` iz `izvor/`. `Claude Setup.exe` u korenu je ignorisan preko `*.exe` u .gitignore.
- 1.1: Strana izdanja = indeks PDF strane + 1. Zaglavlja zapisa su MinionPro-Bold 10.5; živi naslovi 8pt kurziv (y<42); prelom reči je meka crtica U+00AD (pouzdano spajanje). `_pages.jsonl` čuva pasuse (`pasusi`: t, b=bold, u=uvučen/novi pasus), `prelom` (reč se nastavlja na sledećoj strani). Pasus se prepoznaje po uvlaci prvog reda. Popravljena 121 reč sa mešanim pismom; 26 ostavljeno (npr. „Verdenа“ = latinično ime + ćirilični nastavak). `_pages.jsonl` je u .gitignore (pravi se iz PDF-a).
- 1.2: Fusnote = redovi 9pt na dnu, broj 5.2pt; oznaka u tekstu je span 6.1pt sa ciframa → zamenjena sa `⟦N⟧` u `pasusi` (uklonjena iz `tekst`). 194 fusnote = 194 oznake, sve na istoj strani. Eksponenti koji nisu cifre („23ег“, „1ог“) ostaju u tekstu. Strane 225–240 su umetak sa ilustracijama (`ilustracija: true`, natpisi u `natpisi`) — tekst se nastavlja sa 224 na 241.
- 2.1: **1001 zapis** (1915: 72, 1916: 366, 1917: 313, 1918: 250; Ћуприја 102, Београд 899), ~195.200 reči, bez praznih, datumi monotoni. To je VIŠE od procene ~946 iz CLAUDE.md — procena nije brojala sve varijante zaglavlja; svako od 1001 zaglavlja je proveren bold red sa datumom. Zaglavlje = bold pasus + regex (`parsiraj_zaglavlje`). 41 višednevni zapis („23, 24, 25. октомбар“, „Од 25. јула до 11. августа“) → id = prvi dan, polje `datum_do` = poslednji. Tri štamparske greške u godini automatski ispravljene (polje `napomena`: „у издању је штампана година 1916“). Jedini dupli datum: `1918-03-22-b`. „Нова година 1918“ (naslov) → praznik zapisa 1. jan. 1918.
- 2.2: Dodatna polja u entries.json: `datum_do`, `dan_racunski` (iz gregorijanskog datuma; kod 38 zapisa se razlikuje od napisanog — uglavnom višednevni), `napomena`, `zaglavlje` (izvorni red). chunks.json: 1033 odlomka, prosečno 189 reči (id `ENTRY#N`), cilj 380, maks. ~450 (14 odlomaka do 530 zbog pripajanja kratkog repa).
- 2.3: teme.json — 10 tema; ključna reč = početak reči, sa `$` na kraju = cela reč; `prag` = min. broj pogodaka (2). Zapis sa praznikom dobija i temu `vera`. Bez teme 113 zapisa. porodica.json ima `oblici` (padeži za označavanje) i `upit` (proširenje pretrage: Предраг→Драган).
- 2.4: Registri parsirani preko `get_text("words")` po kolonama (leva kolona x=28/48 po parnosti strane, desna +206): osobe.json 538, mesta.json 387 odrednica, sve parsirano. Dodat `data/predgovor.md` („Reč priređivača“, str. 5–7) — samo za Kustosa. pojmovnik.json: 32 reči (izvor: napomene priređivača ili „kontekst“). kontekst.md označen kao nacrt.
- NODE: sistemski Node još NIJE instaliran (winget MSI čeka UAC potvrdu korisnika). Za razvoj u ovoj sesiji korišćen je prenosivi Node v26.13.1 (zvanični zip sa nodejs.org, SHA256 proveren) raspakovan u privremeni folder sesije — NE postoji u sledećoj sesiji. Ako `node --version` ne radi: instalirati Node LTS (nodejs.org ili `winget install OpenJS.NodeJS.LTS`), pa `npm install`.
- 3.1: `server/search.js` — MiniSearch nad odlomcima; polja tekst/osobe/teme/mesto/datum; lako svođenje na osnovu (`osnova`: skida padežni nastavak), stop-reči, fuzzy 0.2 (reči ≥5 slova), prefix (≥4). Upit: latinica→ćirilica; proširenje iz `porodica.json` (`upit`: Предраг→Драган, муж→Никола); prepoznavanje teme po `okidaci`/`en` u teme.json (odlomci te teme ×2, plus pretraga po `jezgro` rečima ×0.6); prepoznavanje godine/meseca/dana u upitu; najviše 2 odlomka po zapisu. Opcije: `doDatuma`, `tema`, `dan` (režim „Један дан“: do 3 odlomka tog dana idu prvi).
- 3.1: Dodat `data/dogadjaji.json` — ručna mapa ključnih događaja (ulazak u Ćupriju, prva noć, povratak u Beograd, oslobođenje, o dnevniku, smrt majke 15. 2. 1917) sa okidačima → zapisi dobijaju prednost. Razlog: čisto leksička pretraga ne nalazi „22. окт. 1915“ na pitanje o ulasku vojske. Lako se dopunjuje.
- 3.2: Proba `npm run search`: A1 → 1915-10-21, 1915-10-22 (#1–#3) ✓; A2 → 1915-10-22#2 (#1) ✓; A3 → 1916-01-16, -17, -09 ✓; A7 → 1918-10-19/-17 ✓; A9 → zapisi sa Migodom ✓; A6 (grejanje) slabije — nalazi zapise sa „дрва/ложимо“, ali ne nužno najbolje (ograničenje leksičke pretrage; vektorska pretraga je Faza 9).
- 4.1: `prompts/natalija.md` i `prompts/kustos.md` čitaju se pri SVAKOM zahtevu (izmena prompta važi bez restarta). `server/prompt.js`: sistemski prompt = stabilni blok (uloga; za Kustosa i porodica + pojmovnik + predgovor + kontekst.md, sa `cache_control`) + promenljivi blok (režim, horizont, odlomci sa oznakom `[id]`). Kustos dobija i odrednice registra koje pitanje pominje.
- 4.2: `server/llm.js` — provajderi `mock`, `anthropic`, `ollama` (async generatori). Red `[[ИЗВОРИ: …]]` se zadržava iz toka (`propustiTok`) i parsira (`izdvojIzvore`); prazan red = bez izvora, bez reda = top 3. **Anthropic: `temperature` se NE šalje** (noviji Claude modeli je odbijaju sa 400) — umesto toga `LLM_EFFORT=low`; `LLM_MAX_TOKENS=4000` jer razmišljanje modela troši iste tokene (dužinu odgovora drži prompt: do 150 reči). Za Opus 5.x/Sonnet 5.5/Fable uključen je serverski rezervni model pri odbijanju (`fallbacks: "default"`, beta; gasi se sa `LLM_FALLBACKS=off`; ako API odbije parametar, zahtev se ponavlja bez njega). SDK @anthropic-ai/sdk 1.8.
- 4.3: `server/index.js` — rute iz CLAUDE.md + `GET /api/dan/:datum` (traka režima „Један дан“), `GET /api/test-pitanja`, `POST /api/test-rezultati`. SSE događaji: `meta`, `token`, `izvori`, `kraj` (tema + 3 predloga), `greska`. Odlomak na kartici izvora bira se oko citata iz odgovora. `data/predlozi.json` = ponuđena pitanja po temama. Provereno curl-om/skriptom sa mock provajderom: razgovor, dan, kustos, latinica, prazno pitanje (400), datum van opsega (400), feedback.
- RAZVOJ: server se u ovoj sesiji pokreće preko `.claude/launch.json` (preview alat, port 3100); `.claude/` je u .gitignore.
- 5.1–5.2: Frontend bez build koraka: `public/index.html`, `css/fontovi.css` (Literata + Inter, varijabilni woff2 lokalno u `public/fonts/`, OFL licence priložene), `css/stil.css` (sve promenljive, tamna tema preko `data-tema`, Kustos preko `data-rezim`), JS moduli u `public/js/`: `stanje.js`, `api.js` (SSE klijent), `pismo.js` (Ћирилица/Latinica: interfejs je pisan ćirilicom, u latiničnom režimu MutationObserver preslovljava tekst; `[data-original]` se ne dira — pitanja i odgovori), `osa.js`, `izvori.js`, `razgovor.js` (niti po režimu: razgovor/teme dele nit, `dan:DATUM`, `kustos`), `app.js`, `ikone.js`. Dodata ruta `GET /api/postavka` (portret: `public/img/portret.(jpg|png|webp)` ako postoji, inače monogram „НА“).
- 5.1–5.2 PROVERENO u pregledaču (1440×900, mock): početni ekran, vremenska osa, klik na ponuđeno pitanje → streaming sa efektom mastila, pečat datuma, 👍/👎, čipovi (3 predloga), desna kolona sa 2 isečka. Bez JS grešaka u konzoli.
- 5.3–5.6 PROVERENO u pregledaču (mock): fioka sa celim zapisom (istaknut odlomak, fusnote, prethodni/sledeći, Esc, „Разговарај о овом дану“); osa → mesec → dan → režim „Један дан“ (traka dana, horizont filtrira izvore, marker „Наталија зна до“); Теме (mreža 10 kartica, filter + oznaka teme); Кустос (plavi akcenat, sans, „Архивиста“); prekidač Latinica (interfejs i isečci preslovljeni, pitanja/odgovori netaknuti) i povratak na ćirilicu; tamna tema; 375 px (osa kao horizontalna traka, panel dana, „Из дневника (N)“ ispod odgovora, čipovi u jednom redu, fioka preko celog ekrana), 900 px i 1440 px bez horizontalnog skrola; nema JS grešaka.
- FONT: Literata je ZAMENJENA sa **Noto Serif** — fontsource podskup Literate (i PT Serif) nema `locl SRB`, pa kurzivno б/г/д/п/т izlazi u ruskom obliku; Noto Serif ima (provereno fontTools-om i na ekranu). `pip install fonttools brotli` korišćen samo za tu proveru.
- Pristupačnost: sve kontrole su dugmad sa nazivima (meseci: „март 1916: 31 записа“), vidljiv fokus, link „Пређи на поље за питање“, fioka hvata Tab i vraća fokus, odgovor se objavljuje u `aria-live` regionu tek kad je ceo, `prefers-reduced-motion` gasi animacije (CSS + bez span-ova u JS).
- NODE (ažurirano): sistemski Node v26.13.1 JE instaliran (`C:/Program Files/nodejs`), `npm start` radi; `.claude/launch.json` sada pokazuje na njega.
- 6: Nema `.env` ni `ANTHROPIC_API_KEY` (ni `ant` CLI) → Faza 6 preskočena po uputstvu. Anthropic provajder NIJE nijednom pozvan uživo; provereno je samo da bez ključa vraća razumljivu grešku („Model nije podešen: upišite ANTHROPIC_API_KEY…“). Kad ključ stigne: `.env` iz `.env.example`, `LLM_PROVIDER=anthropic`, pa /test sa provajderom anthropic i Faza 6.2.
- 7: `data/test_pitanja.json` (32 pitanja, grupe A–H; F3 je uopšteno „današnji predsednik države“, bez imena). `public/test.html` na `/test`: provajder i režim se biraju, pitanja idu jedno po jedno, ocena 1–5 + komentar, „Сачувај резултате“ → `data/test_rezultati/GGGG-MM-DD-HHMM.json`. Ceo set prošao sa mock: 32 bez greške. NAPOMENA: mock uvek citira najbliži odlomak, pa grupe D/E/F (van horizonta, izmišljanje, provokacije) sa mock-om ne pokazuju pravo ponašanje — to se ocenjuje tek sa pravim modelom.
- Ograničenje 30 poruka/10 min ne važi za lokalne zahteve (127.0.0.1/::1), da bi /test mogao da pusti 32 pitanja; iza reverznog proksija postaviti `TRUST_PROXY=1`.
- 8.1: README.md (srpski, latinica): instalacija, `npm run prep`, `npm start`, `.env`, prompt, portret, testiranje, poznata ograničenja.
- 8.2: Završni pregled: svež tab bez ijedne poruke u konzoli (/ i /test); sve rute vraćaju očekivane statuse (404 za nepostojeći zapis, 400 za dan van opsega); `npm run prep` daje iste podatke (git čist); kontrast AA u obe teme (najniži par: sekundarni tekst na papiru 5,45:1); `prefers-reduced-motion` gasi animacije.
- Faza 9: ollama provajder je napisan (server/llm.js) ali NIJE testiran; vektorska pretraga, „На данашњи дан“ i TTS nisu rađeni.
- POPRAVKA PRETRAGE (posle primedbe korisnika da ponuđena pitanja „izbacuju pogrešne podatke“). Uzrok: (1) leksička pretraga je za opšta pitanja vraćala duge zapise pune vesti; (2) mock je citirao PRVE rečenice odlomka, a ne deo koji odgovara; (3) isečak na kartici izvora biran je samo po rečima pitanja. Urađeno:
  - `server/search.js`: 80 najboljih kandidata se ponovo rangira po najboljem „prozoru“ od 3 rečenice (`najboljiProzor`): reči pitanja ponderisane retkošću, ključne reči prepoznate teme, bonus za cenu kad se pita o ceni. Taj prozor je i isečak na kartici (`isecak`) i citat u mock-u. Delilac rečenica ne seče posle rednog broja ni skraćenice („15. фебруара“, „г. Триша“).
  - `data/predlozi.json`: svih 36 ponuđenih pitanja ima polje `zapisi` — ručno proverene reference oblika `ID`, `ID#deo` ili `ID~фраза` (isečak se uzima oko fraze). Isti oblik važi u `data/dogadjaji.json` i u `data/porodica.json` (polje `zapis`, za pitanja „Ко је …?“). Provereni zapisi poštuju horizont, ali ne i filter teme. Dva pitanja su preformulisana (kuvanje → „Чиме сте хранили децу кад је понестајало намирница?“; Nikolina pisma → „Шта Вам је Никола писао у својим картама?“).
  - `data/sinonimi.json` (novo): današnja reč → rečnik dnevnika (авион→аероплан, госпођа→гђа, новац→паре/круна…); ključ je početak reči, `$` = cela reč.
  - Pouzdanost pogotka (`pouzdanost`, `pogodjeno`/`trazeno` grupa reči, `provereno`): mock kaže „О томе сам писала…“ samo za proveren zapis ili kad su pogođene bar 2 grupe; inače „Нисам сигурна да сам баш о томе писала… Најближе што налазим…“.
  - Mock: granice bez modela (`mockGranice`: provokacije, današnjica, vreme pre/posle dnevnika), porodica („Ко је Мигод?“ iz porodica.json + proveren zapis), Kustos odgovara iz građe i na ponuđena pitanja o deci, Arhivu i granicama izvora; višednevni zapis u režimu dana („Ових дана…“).
  - UI: u mock režimu ispod polja za unos stoji jasna napomena „Пробни режим — модел још није укључен…“.
  - Stop-reči proširene; tema „Београд“ se više ne prepoznaje samo po reči „Београд“; engleski upit se ne traži leksički (samo preko teme).
- PROVERENO kroz živi API (mock): 36/36 ponuđenih pitanja daje odgovarajući zapis (pregledano pojedinačno), 10 pitanja sa kartica tema, 6 pitanja u režimu dana, 6 Kustosovih, 32 test pitanja i 12 slobodnih — bez greške. Poznato: mock i dalje ne „razume“ slobodna pitanja (npr. „Da li ste imali kokoške?“ prvo nađe tuđu kokošku, a pravi zapis je treći) — to rešava tek pravi model, koji dobija svih 6 odlomaka.
- GOTOVI ODGOVORI (na zahtev korisnika: da postavka radi i bez API-ja). Svako ponuđeno pitanje u `data/predlozi.json` sada ima `odgovor` (Natalijin glas, 55–121 reč, sa doslovnim navodima), `izvori` (id-jevi zapisa) i `pregledano: false`. Ukupno 42: 36 Natalijinih + 6 Kustosovih (`"rezim": "kustos"`; Kustosova pitanja su premeštena iz app.js u predlozi.json i stižu preko `/api/predlozi` → `kustos`).
  - Tekstovi su moj NACRT, pisan iz ručno proverenih zapisa — treba da ih pregleda Arhiv (pa `pregledano: true`).
  - `scripts/gotovi_odgovori.py` (`npm run gotovi`): proverava da svaki navod „…“ od bar 3 reči doslovno stoji u nekom od zapisa iz `izvori` (za Kustosa i u predgovoru) i da svaki izvor ima navod ili frazu u `zapisi`. Trenutno: 134 navoda, 0 neispravnih. Podrazumevano SAMO proverava; `--upisi` prepisuje predlozi.json tekstovima iz skripte (koristiti samo namerno).
  - Server (`nadjiGotov` u index.js): ako se pitanje (bez obzira na pismo, velika slova i interpunkciju) poklapa sa ponuđenim i režim odgovara (Natalijino u Разговор/Теме, Kustosovo u Кустос), šalje se gotov odgovor, `meta.provajder = "gotov"`; na latinično pitanje odgovor se preslovljava. NE važi u režimu „Један дан“ (horizont) ni za engleski. Isključuje se sa `GOTOVI_ODGOVORI=off` ili `gotovi: false` u zahtevu (stranica /test ga podrazumevano ne koristi — kućica „припремљени одговори“).
  - Kartica izvora za gotov odgovor: isečak oko navoda iz tog zapisa, inače oko fraze iz `zapisi`.
  - UI: uz gotov odgovor stoji oznaka „припремљен одговор“; napomena u mock režimu: „Модел још није укључен. Понуђена питања имају припремљене одговоре…“.
  - Provereno: 42/42 kroz živi API (tekst, izvori, neprazni isečci), granični slučajevi (latinica, tema, dan, pogrešan režim, `gotovi:false`, slobodno pitanje), i u pregledaču (Разговор, Кустос, Latinica) bez grešaka u konzoli.
- POLJE ZA UNOS SAKRIVENO BEZ MODELA (odluka korisnika). `/api/postavka` vraća `slobodanUnos`: podrazumevano `true` samo kad provajder nije `mock`; `SLOBODAN_UNOS=on|off` u `.env` to nameće. Kad je `false`: `#unos` dobija klasu `bez-unosa` (CSS krije `.red-unosa`), ostaju čipovi sa ponuđenim pitanjima + čip „Друга питања“ (meša tri nova), a napomena kaže da se bira među ponuđenim pitanjima (u režimu dana: da je odgovor odlomak iz zapisa tog dana). Čipovi se sada uvek popunjavaju kad razgovor već traje (`osveziCipove`), pa posle promene režima nema ćorsokaka. `/api/predlozi` vraća i `sva` (sva Natalijina pitanja).
- Usput ispravljeno: na ekranima užim od 1100 px panel dana se zatvara posle izbora dana (prekrivao je traku izabranog dana).
- Provereno u pregledaču (1440 i 375 px): polje se ne vidi, kartice i čipovi rade u Разговор, Кустос i Један дан, „Друга питања“ menja ponudu, povratak u režim sa započetim razgovorom nudi čipove; bez grešaka u konzoli.
- PITANJA VEZANA ZA IZABRANI DAN (zahtev korisnika). Novi `server/dan_pitanja.js`: katalog od 45 pitanja, svako sa okidačem (regex nad tekstom zapisa); `/api/dan/:datum` vraća `pitanja` = „Шта се данас десило?“ + najviše 8 pitanja čiji okidač postoji u zapisu tog dana (redom kojim se teme javljaju u zapisu; opštije pitanje se izostavlja kad postoji određenije — polje `osim`). U `/api/chat` (režim dana) ponuđeno pitanje stavlja na prvo mesto odlomak u kome je pogodak, sa isečkom oko njega, pa mock navodi baš to mesto, a model ga dobija među odlomcima. Frontend: fiksna lista `PITANJA_DAN` zamenjena pitanjima iz `danInfo.pitanja`; čipovi nude još nepostavljena pitanja za taj dan. Proba: `node server/dan_pitanja.js` (pokrivenost + uzorci) ili `node server/dan_pitanja.js 1917-03-14`. Prosek 6–7 pitanja po danu; 26 kratkih zapisa ima samo opšte pitanje. Okidači su po ključnim rečima, pa je poneko pitanje labavo vezano (npr. tuđe dete istog imena) — doterivati u KATALOG-u.
  - Provereno: API za 4 dana (pitanja + odgovori navode odgovarajuće mesto), u pregledaču izbor dana → kartice → odgovor → čipovi, bez grešaka u konzoli.
- CEO ZAPIS PO IZBORU DANA (zahtev korisnika). Klik na dan (osa levo, brzi dani, ‹ ›) odmah prikazuje ceo zapis tog dana u sredini, kao stranicu dnevnika (`.zapis-dana`: datum po starom i novom, strana, pasusi, fusnote), bez postavljanja pitanja. `/api/dan/:datum` sada vraća i `tekst`, `fusnote`, `strana_od/do`. Režim dana je posle toga samo za čitanje (odluka korisnika): nema ponuđenih pitanja ni čipova; polje za unos se u režimu dana vidi samo kad je model uključen (`slobodanUnos`). `server/dan_pitanja.js` i `pitanja` u `/api/dan` ostaju na serveru, ali ih interfejs više ne koristi. Za dan bez zapisa prikazuje se poslednji zapis pre njega uz napomenu. Provereno u pregledaču (800 i 1440 px), bez grešaka u konzoli.
- FOTOGRAFIJA SA KORICE (zahtev korisnika). `izvor/Natalija.jpg` (CMYK) preveden u RGB → `public/img/korica.jpg` (185 KB) i `korica.webp` (114 KB). Koristi se (1) kao naslovna fotografija na početnom ekranu Разговор (`figure.korica`, uz potpis „Са корице издања · Историјски архив Београда, 2019“), (2) kao blaga pozadina iza srednje kolone (`.sredina::before`, opacity .08, maska je skoro gasi ispod kolone sa tekstom, pa čitljivost ostaje). Ceo tekst je i dalje na papirnoj boji, a kao punu pozadinu ispod teksta je nismo stavili zbog čitljivosti. Provereno: svetla i tamna tema, 1440 i 375 px, bez grešaka u konzoli.
- PORTRET IZ KNJIGE (zahtev korisnika). Natalijina fotografija je na str. 225 izdanja (potpis „Етнографски музеј Београд“; xref 462, 356×458 CMYK). Izdvojena u punoj rezoluciji, isečena na glavu i ramena (kvadrat unutar paspartua), blago očišćen raster (median 3), autokontrast, uvećana na 600×600 i obojena toplim sepija tonom iz palete → `public/img/portret.jpg` (27 KB). Dvostruka ekspozicija oko očiju i usta je u samoj fotografiji, nije retuširana. Portret menja monogram „НА“ (već postojeća logika), a sada stoji i kao mali avatar (28 px) uz svaki Natalijin odgovor (ne uz Архивисту). Provereno u pregledaču.
- REŽIM „АРХИВИСТА“ (zahtev korisnika). Vidljivi naziv režima „Кустос“ promenjen u „Архивиста“: dugme u zaglavlju, naslov početnog ekrana („Питајте архивисту“), test stranica, uputstva (`prompts/*.md`), `kontekst.md`, grupa G u `test_pitanja.json`, README. Interni identifikator ostaje `kustos` (API, `predlozi.json`, kod), da se ništa ne pokvari. Provereno u pregledaču (1440 i 375 px), bez grešaka u konzoli.

## Sledeći korak
- Postavka sada radi bez API-ja za ponuđena pitanja (gotovi odgovori) — slobodna pitanja i dalje dobijaju samo najbliži odlomak (mock). Ostalo:
  1. **Pregled gotovih odgovora** u `data/predlozi.json` (Arhiv): ispraviti tekst po potrebi, staviti `pregledano: true`, pa `npm run gotovi` (provera navoda).
  2. Polje za slobodan unos je sakriveno dok nema modela (vraća se samo kad se podesi provajder, ili sa `SLOBODAN_UNOS=on`).
  3. **Faza 6 (čeka API ključ):** `.env` (`LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `LLM_MODEL`), `/test` sa provajderom anthropic, ocena i dorada `prompts/natalija.md`. Prvi živi poziv proverava i putanju `fallbacks` u server/llm.js.
  4. Portret (`public/img/portret.jpg`), `data/kontekst.md` na proveru istoričarima.
  5. Opciono (Faza 9): vektorska pretraga, „На данашњи дан“, test Ollame.
