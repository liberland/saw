# Česká motorová pila

**Méně byrokracie. Lepší služby. Každá koruna dohledatelná.**

Neoficiální interaktivní simulátor reformy českého státu podle konceptu Víta Jedličky. Umožňuje zkoumat, kde stát vynakládá prostředky, modelovat sloučení, zrušení či automatizaci institucí a ukončení dotačních programů, náklady transformace, prodej nepotřebného majetku a funkční demonstraci digitálního stavebního archivu.

> Politicky odvážný, účetně konzervativní. Nejde o generátor fiktivních úspor, ale o transparentní model nad skutečnými daty státního závěrečného účtu 2025. Nejde o aplikaci vlády ČR ani Ministerstva financí.

- Online: **https://saw.ll.land** (nasazuje ji GitHub Pages po každém pushi do `main`)
- Offline záloha: [`offline/ceska-motorova-pila.html`](offline/) — jediný soubor, funguje bez internetu

## Co aplikace umí

| Sekce | Funkce |
|---|---|
| **Úřady a výdaje** | 27 kapitol se skutečnými výdaji, platy a počty zaměstnanců 2025 (zdroj u každého čísla), 6 dotačních programů, akce Ponechat / Automatizovat / Sloučit / Zrušit, editor předpokladů pro nízký/střední/vysoký scénář, hodnocení priorit (profil *Štíhlý stát* a *Neutrální*, editovatelné váhy i hodnocení, intervaly pro neznámá kritéria), vyhledávání, filtr, řazení, právní případ DESÚ, přehled reforem, konflikty, neznámé hodnoty, porovnání scénářů |
| **AI a automatizace** | Hodiny, kapacita, zrychlení služby a *oddělená* rozpočtová úspora; tři vzájemně vylučující se varianty (zrychlení / omezení budoucího náboru / skutečné snížení výdajů) |
| **Nemovitosti státu** | Syntetické budovy, jednorázový výnos oddělený od roční úspory, ochrana proti dvojímu prodeji |
| **Stavební archiv** | Spis DEMO-2026-001: fulltext (MiniSearch, čeština bez diakritiky, synonyma, deterministická pravidla), zvýraznění pasáží, prohlížeč dokumentu, kontrola úplnosti podle § 184 SZ (modelový případ), doplnění chybějícího podkladu, seznam toho, co musí ověřit člověk |
| **Data a metodika** | Typy údajů, pravidla výpočtu a deduplikace, manifest importu, tabulka všech oficiálních údajů s odkazy na stranu PDF |

Dále: export CSV (UTF-8 BOM, středník, české sloupce, ochrana proti formula injection), export/import JSON se schématem a validací, localStorage, prezentační režim (klávesa **P**), klávesy **1–5** pro sekce, responzivní rozložení.

## Jak program funguje

Z nastavení uživatele a skutečných dat rozpočtu spočítá, kolik by reforma ušetřila, a řekne, co do výsledku nezapočetl a co se neví.

**Vstup:** datové soubory v `data/` (součást aplikace), úpravy uživatele, scénář z minulé návštěvy nebo ze souboru
**Výstup:** výsledky na obrazovce, scénář uložený v prohlížeči, soubory CSV a JSON

```
ČESKÁ MOTOROVÁ PILA                                         [src/main.tsx]
|
+-- 1. Načíst data                                          [src/data/index.ts]
|      ověřit soubory proti schématům (chyba -> aplikace se nespustí)
|      spojit čísla s popisy institucí do položek rozpočtu
|
+-- 2. Obnovit scénář                                       [store.tsx, loadScenario]
|      IF je v prohlížeči platný uložený scénář?
|         yes -> použít ho
|         no  -> výchozí scénář: vše ponecháno, nulová změna
|
+-- 3. Spočítat scénář                                      [computeAllVariants, calculateScenario]
|   |  FOR EACH nízký, střední, vysoký
|   |
|   +-- 3.1 Sestavit reformy                                [effectiveReforms]
|   |       reformy uživatele + automatizace a DESÚ, jsou-li zahrnuté
|   |
|   +-- 3.2 FOR EACH reforma: spočítat                      [calculateReform]
|   |       IF ruší víc, než položka doopravdy utratila?    [capPayroll, capNonPersonnel]
|   |          yes -> započítat jen doloženou výši
|   |       roční úspora, jednorázové náklady, první rok
|   |       připravit upozornění                            [reformWarnings]
|   |
|   +-- 3.3 Vyloučit dvojí započtení                        [deduplicate]
|   |       rozdělit nároky podle kapitoly a fondu          [groupClaims]
|   |       IF je nárokováno víc, než lze započítat?        [countableAmount]
|   |          yes -> rozdíl odečíst a ukázat jako konflikt
|   |
|   +-- 3.4 FOR EACH prodej majetku                         [calculateProperties]
|   |       IF budova neexistuje, nebo se už prodává?
|   |          yes -> nezapočítat a upozornit
|   |          no  -> jednorázový výnos a zvlášť roční efekt
|   |
|   +-- 3.5 Sečíst                                          [sumTotals]
|
+-- 4. Zobrazit                                             [App.tsx]
|      souhrn nahoře                                        [KpiBar]
|      stránka podle adresy: výdaje, automatizace, nemovitosti, archiv, metodika
|
+-- 5. Uživatel něco změní?                                 [store.tsx, changes.ts]
       vytvořit změněnou kopii scénáře, uložit ji a pokračovat krokem 3
```

**Stavební archiv** (samostatný modul, na výpočet úspor nemá vliv)

```
STAVEBNÍ ARCHIV                                             [pages/Archive.tsx]
|
+-- Hledat ve spisu                                         [makeSearchProvider]
|      zaindexovat odstavce dokumentů                       [buildIndex]
|      dotaz bez diakritiky, doplněný o synonyma            [expandQuery]
|      IF dotaz odpovídá pravidlu (např. „elektřina“)?      [matchingRules]
|         yes -> zvýhodnit příslušné dokumenty
|      seřadit a zvýraznit nalezená slova                   [search, highlightMatches]
|
+-- Zkontrolovat úplnost                                    [checkCompleteness]
       FOR EACH pravidlo: vybrat kontrolu podle druhu       [runCheck]
          dokument ve spisu                                 [checkDocument]
          vyjádření všech vlastníků sítí                    [checkInfrastructure]
          stejná hodnota ve všech podkladech                [checkConsistency]
          stavebník = vlastník                              [checkOwnerMatch]
          ostatní -> nevyžaduje se, nebo ověří úředník
```

**Export a import**

```
SOUBORY                                                     [engine/io.ts]
|
+-- Uložit do JSON                                          [exportScenarioJson]
+-- Načíst z JSON                                           [importScenarioJson]
|      IF moc velký, není JSON, nebo nesedí schéma?
|         yes -> odmítnout s vysvětlením
|      IF odkazuje na neznámé položky?                      [referenceErrors]
|         yes -> odmítnout s vysvětlením
|      IF je z jiné verze dat?
|         yes -> načíst a upozornit
+-- Uložit do CSV                                           [exportScenarioCsv]
       FOR EACH scénář: reformy, překryvy, prodeje, součet  [reformRow, overlapRow, saleRow, totalRow]
```

**Import dat** (spouští se ručně, viz [Aktualizace dat](#aktualizace-dat))

```
IMPORT ZÁVĚREČNÉHO ÚČTU                                     [scripts/import-szu.ts, main]
|
+-- 1. Získat PDF                                           [getPdf]
|      IF je zadaná cesta? yes -> použít ji
|      IF je v .cache/?    yes -> použít ho, no -> stáhnout
|
+-- 2. Přečíst tabulky                                      ON ERROR -> skončit, nic nezapsat
|   +-- 2.1 bilance státu                                   [readBalance]
|   +-- 2.2 výdaje kapitol                                  [readChapters]
|   +-- 2.3 platy kapitol                                   [readPayroll]
|   +-- 2.4 platy DESÚ                                      [readOrgUnits]
|   +-- 2.5 počty zaměstnanců                               [readEmployees]
|   +-- 2.6 dotační programy                                [readProgrammes, readProgrammeRow]
|
+-- 3. Uložit data a manifest s otisky                      [writeOfficial]
```

**Proč to tak je**

- **Neznámé není nula.** Nevyplněná částka je `null`. Do součtu vstoupí jako 0, ale výsledek se označí „vyčíslená část“ a chybějící hodnoty se vypíšou.
- **Volba akce sama nic neušetří.** Úspora vznikne až zadáním konkrétních částek.
- **Při pochybnosti se počítá méně.** Když nelze doložit, že se dva návrhy nepřekrývají, započte se jen vyšší z nich (pravidla D1–D4 v [METHODOLOGY.md](METHODOLOGY.md)).
- **Prodej budovy není roční úspora.** Jednorázový výnos se drží odděleně, aby nešel zaměnit s trvalým efektem.
- **Import raději selže.** PDF nemá strojově čitelné tabulky a čísla v něm jsou oddělená jen mezerami. Správnost rozdělení proto potvrzují procenta uvedená ve zdroji; když nesedí, import skončí.

## Testy

```bash
npm test               # jednotkové testy: pár vteřin, bez sítě
npm run test:e2e       # aplikace v prohlížeči: asi 20 vteřin, vyžaduje npm run build a build:offline
npm run check          # úplná kontrola: data, typy, lint, oboje testy i sestavení
```

GitHub spouští `npm run check` u každého pull requestu a jednotkové testy před každým nasazením. Když selžou, nová verze se nezveřejní.

| Soubor | Co hlídá |
|---|---|
| `tests/calculation.test.ts` | Výpočet scénáře jako celek, výchozí stav bez úspor, testovací model se známým výsledkem |
| `tests/reform.test.ts` | Jedna reforma: strop podle skutečných výdajů, první rok, upozornění; prodeje budov |
| `tests/duplication.test.ts` | Zákaz dvojího započtení (pravidla D1–D4) |
| `tests/automation.test.ts`, `tests/desu.test.ts` | Hodiny nejsou koruny, převod úřadu = 0 Kč, skóre priority |
| `tests/changes.test.ts` | Úpravy scénáře uživatelem, hledání a řazení kapitol |
| `tests/io.test.ts`, `tests/csv.test.ts` | Export, odmítnutí poškozeného importu, obsah CSV a ochrana proti vzorcům |
| `tests/archive.test.ts`, `tests/archive-rules.test.ts` | Vyhledávání ve spisu a každý druh kontroly úplnosti |
| `tests/format.test.ts` | Zápis částek a čtení vstupu v milionech |
| `tests/import.test.ts` | Import přečte přesně uložená data a při závadě skončí bez zápisu |
| `tests/*.spec.ts` | Celá aplikace v prohlížeči, na mobilu a offline soubor bez sítě |

**Netestuje se:** skutečné PDF ministerstva a stahování z mf.gov.cz (import se zkouší na náhradních tabulkách), správnost redakčních popisů a právních textů a vzhled stránek.

## Stack

React 19 · TypeScript (strict) · Vite 8 · Tailwind CSS 4 · Lucide · Zod 4 · MiniSearch · Vitest · Playwright · písma Archivo, Playfair Display a IBM Plex Mono (lokálně). Bez backendu a bez placených API — výpočetní jádro běží v prohlížeči.

## Vzhled

Aplikace používá designový jazyk Liberlandu (Liberland Web v3) v tmavé variantě. Barvy, písma a zaoblení jsou na jednom místě v `src/index.css`, tlačítka, štítky a karty v `src/components/ui.tsx`.

- Žlutá znamená „tohle je hlavní“: zvolená položka, odkaz a jediné hlavní tlačítko na stránce. Nezdobí se jí.
- Čísla, kódy a štítky jsou v IBM Plex Mono a hranaté. Text je v Archivu, nadpisy v Playfair Display, který se nepoužívá pod 20 px.
- Žádné stíny ani barevné přechody.
- Znak Liberlandu v aplikaci záměrně není: jde o neoficiální nástroj, nikoliv o listinu státu.

## Instalace a spuštění

Vyžaduje Node.js ≥ 22.18 (skripty v `scripts/` jsou TypeScript spouštěný přímo Node.js).

```bash
git clone https://github.com/liberland/saw && cd saw
npm ci
npm run dev            # vývojový server
npm run build          # produkční build → dist/
npm run build:offline  # jednosouborová offline verze → offline/ceska-motorova-pila.html
npm run preview        # náhled produkčního buildu
```

## Aktualizace dat

```bash
npm run import:szu                 # stáhne PDF z mf.gov.cz do .cache/ (vyžaduje pdftotext / poppler-utils)
npm run import:szu -- cesta/k.pdf  # nebo použije lokální PDF
npm run validate:data
```

Importér (`scripts/import-szu.ts`) čte tabulky 1, 7, 10, 11 a 12 státního závěrečného účtu 2025, pouze sloupec „Skutečnost 2025“, převádí tis. Kč na celé Kč, ověřuje vnitřní součty (běžné + kapitálové = celkem; plnění % a index odpovídají vypočteným poměrům) a zapisuje `data/official/*.json` a `data/import-manifest.json` (URL, datum, období, SHA-256 zdroje, počty záznamů, kontrolní součty, verze importéru, omezení). Při změně rozložení PDF selže místo tichého chybného výsledku.

**Rozsah importéru:** jen vybraný vzorek (27 kapitol, 6 programů, DESÚ) z PDF. Import otevřených dat MONITOR zatím **není implementován** — další krok je napojit CSV exporty MONITORu (https://data.mf.gov.cz/topics/monitor) na stejná schémata.

## Struktura

```
src/engine/       výpočetní jádro bez Reactu: calculate, deduplicate, ranking, automation, desu, scenarios, io
src/archive/      vyhledávání ve spisu a kontrola úplnosti
src/schemas/      schémata datových souborů a scénáře (Zod)
src/data/         načtení a ověření dat
src/state/        stav aplikace (store) a úpravy scénáře (changes)
src/lib/          formátování čísel, porovnávání textů, řazení kapitol
src/components/   společné části obrazovek; základní prvky jsou v ui.tsx, vstupní pole v inputs.tsx
src/pages/        jednotlivé stránky
data/official/    oficiální data (generuje importér, ručně neupravovat)
data/assumptions/ politický profil, redakční popisy institucí, scénáře
data/synthetic/   vymyšlený stavební spis a nemovitosti
scripts/          import a kontrola dat
tests/            *.test.ts (Vitest), *.spec.ts (Playwright)
offline/          jednosouborová záloha + serve.mjs
```

## Nasazení

Workflow `.github/workflows/pages.yml` (push do `main`) spustí `npm ci`, validaci dat, jednotkové testy a build a výsledek `dist/` publikuje na `saw.ll.land` (vlastní doména je nastavena v Settings → Pages; v zóně ll.land na ni vede CNAME `saw` → `liberland.github.io.`). Build používá relativní cesty a hash routing, takže funguje v libovolné podsložce bez přepisovacích pravidel. Stránka nese `noindex` až do veřejného spuštění. Workflow `ci.yml` spouští `npm run check` (včetně e2e) u pull requestů.

GitHub Pages je **veřejný hosting bez přístupové kontroly**. Pokud by bylo potřeba neveřejné stagingové prostředí, doporučené řešení je Cloudflare Pages + Cloudflare Access (pozor: ochrana preview nasazení nechrání hlavní adresu `*.pages.dev`; je nutné chránit i aliasy větví a vlastní doménu). Nevkládejte tajné klíče do frontendu.

## Offline prezentace

Otevřete `offline/ceska-motorova-pila.html` dvojklikem (Chrome/Edge/Firefox). Pokud prohlížeč soubory z disku blokuje: `node offline/serve.mjs` → http://localhost:8080. Funkčnost bez sítě ověřuje e2e test (všechny požadavky mimo `file:` jsou zablokovány).

## Známá omezení

- Vzorek 27 kapitol (31,3 % výdajů SR 2025), nikoliv úplný rozpočet.
- Reformní parametry demonstračního scénáře jsou hypotetické; syntetický model je čistě testovací.
- Redakční popisy agend a politická hodnocení jsou předpoklady, nikoliv audit.
- Nemovitosti a stavební spis jsou syntetické; skutečné nemovitosti ÚZSVM nejsou importovány.
- Vyhledávání v archivu je lokální fulltext s pravidly, nikoliv generativní AI.
- Bez predikcí HDP, mezd a dopadů vystoupení z EU (chybí schválená metodika).

Viz též [METHODOLOGY.md](METHODOLOGY.md) a [VIDEO-SCRIPT.md](VIDEO-SCRIPT.md).
