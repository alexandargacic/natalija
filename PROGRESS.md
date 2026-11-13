# PROGRESS

## Faza 0 — Postavka
- [x] 0.1 Node/Python verzije, git init, .gitignore, package.json, .env.example
- [x] 0.2 PROGRESS.md, provera PDF-a, prvi commit

## Faza 1 — Ekstrakcija teksta
- [x] 1.1 scripts/01_extract.py → data/_pages.jsonl (čišćenje, spajanje reči, normalizacija pisma)
- [x] 1.2 Odvajanje fusnota

## Faza 2 — Segmentacija i metapodaci
- [ ] 2.1 scripts/02_segment.py → data/entries.json + scripts/check_corpus.py
- [ ] 2.2 Gregorijanski datum, dan, praznik; chunks.json
- [ ] 2.3 porodica.json, teme.json, označavanje tema i osoba
- [ ] 2.4 scripts/03_registri.py → osobe.json, mesta.json; pojmovnik.json, kontekst.md

## Faza 3 — Pretraga
- [ ] 3.1 server/translit.js + server/search.js (MiniSearch, nadimci, filteri)
- [ ] 3.2 CLI `npm run search`, provera na 5 pitanja grupe A

## Faza 4 — Server i LLM sloj (prvo mock)
- [ ] 4.1 prompts/natalija.md, prompts/kustos.md, server/prompt.js
- [ ] 4.2 server/llm.js (mock + anthropic, streaming, [[ИЗВОРИ]])
- [ ] 4.3 server/index.js (rute, SSE, rate limit)

## Faza 5 — Frontend
- [ ] 5.1 Osnova: index.html, CSS promenljive, fontovi, tamna tema, zaglavlje, početni ekran
- [ ] 5.2 Razgovor: streaming, efekat mastila, unos, čipovi, greške, feedback
- [ ] 5.3 Desna kolona izvora + fioka sa celim zapisom
- [ ] 5.4 Vremenska osa i režim „Један дан“
- [ ] 5.5 Režimi „Теме“ i „Кустос“; prekidač Ћирилица/Latinica
- [ ] 5.6 Mobilni raspored i pristupačnost

## Faza 6 — Pravi model
- [ ] 6.1 Uključi anthropic provajder (ako nema ključa — zabeleži i preskoči)
- [ ] 6.2 Proba 10 pitanja, popravke prompta

## Faza 7 — Stranica za testiranje
- [ ] 7.1 data/test_pitanja.json
- [ ] 7.2 public/test.html (/test)
- [ ] 7.3 Ceo set prolazi sa mock

## Faza 8 — Završnica
- [ ] 8.1 README.md
- [ ] 8.2 Pregled, commit „v0.1“

## Faza 9 — Opciono
- [ ] Ollama provajder; vektorska pretraga; „На данашњи дан“; TTS

## Beleške
- 0.1: Python 3.12.10, git 2.56. Node NIJE bio instaliran — pokrenuta instalacija `winget install OpenJS.NodeJS.LTS` (ako nije uspela, instalirati ručno sa nodejs.org pre Faze 3). PyMuPDF 1.2x instaliran preko pip. Git identitet postavljen samo lokalno za ovaj repo (`git config user.name/user.email` — promeniti po želji).
- 0.2: PDF se zove `izvor/Dnevnik Natalije Arandelovic web.pdf` (drugačije nego u CLAUDE.md) — skripte uzimaju prvi `*.pdf` iz `izvor/`. `Claude Setup.exe` u korenu je ignorisan preko `*.exe` u .gitignore.
- 1.1: Strana izdanja = indeks PDF strane + 1. Zaglavlja zapisa su MinionPro-Bold 10.5; živi naslovi 8pt kurziv (y<42); prelom reči je meka crtica U+00AD (pouzdano spajanje). `_pages.jsonl` čuva pasuse (`pasusi`: t, b=bold, u=uvučen/novi pasus), `prelom` (reč se nastavlja na sledećoj strani). Pasus se prepoznaje po uvlaci prvog reda. Popravljena 121 reč sa mešanim pismom; 26 ostavljeno (npr. „Verdenа“ = latinično ime + ćirilični nastavak). `_pages.jsonl` je u .gitignore (pravi se iz PDF-a).
- 1.2: Fusnote = redovi 9pt na dnu, broj 5.2pt; oznaka u tekstu je span 6.1pt sa ciframa → zamenjena sa `⟦N⟧` u `pasusi` (uklonjena iz `tekst`). 194 fusnote = 194 oznake, sve na istoj strani. Eksponenti koji nisu cifre („23ег“, „1ог“) ostaju u tekstu. Strane 225–240 su umetak sa ilustracijama (`ilustracija: true`, natpisi u `natpisi`) — tekst se nastavlja sa 224 na 241.

## Sledeći korak
- Faza 2.1: scripts/02_segment.py (zaglavlja su bold redovi; ima višednevnih zaglavlja tipa „23, 24, 25. октомбар 1917“, „Од 25. јула до 11. августа 1917“, „Нова година 1918. година“).
