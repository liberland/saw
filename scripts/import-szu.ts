// Import vzorku dat ze státního závěrečného účtu za rok 2025 (schéma v README, část „Import dat“).
//
// Spouští se ručně, když vyjde nový dokument nebo se mění vzorek. Aplikace sama z PDF nic nečte.
// Rozsah: tabulky 1 (saldo), 7 (výdaje kapitol), 10 (počty zaměstnanců), 11 (platy a OPPP)
// a 12 (programové financování) pro kapitoly a programy vybrané v scripts/sample.ts.
// Nejde o import celého MONITORu MF; viz README a METHODOLOGY.md.
//
// Použití:  node scripts/import-szu.ts [cesta-k-PDF]
// Bez argumentu stáhne PDF z mf.gov.cz do .cache/. Vyžaduje nástroj `pdftotext` (poppler-utils).
// Výstup: data/official/*.json a data/import-manifest.json.
//
// Zásada: raději skončit chybou (kód 1) než uložit nejisté číslo. Všechny tabulky se proto
// načtou a zkontrolují dřív, než se zapíše první soubor.

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SAMPLE_CHAPTERS, SAMPLE_ORG_UNITS, SAMPLE_PROGRAMMES, SZU_DOCUMENT, SZU_PDF_URL } from './sample.ts'

/** Zapisuje se do manifestu. Zvyšte při změně způsobu čtení PDF. */
const IMPORTER_VERSION = '1.0.0'
/** Kořen repozitáře, aby skript fungoval z libovolné složky. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const COL = 'Skutečnost 2025'
/** Strany PDF s celými tabulkami. Strany programů a složek jsou u nich v sample.ts. */
const PAGE = { balance: 3, chapters: 32, employees: 40, orgUnits: 44, payroll: 48 } as const

// ---------------------------------------------------------------------------
// Společné pomůcky: čtení PDF a českých čísel
// ---------------------------------------------------------------------------

/** Vypíše chybu a ukončí celý skript. */
function fail(msg: string): never {
  console.error(`CHYBA IMPORTU: ${msg}`)
  process.exit(1)
}

const sha256 = (buf: Buffer | string) => createHash('sha256').update(buf).digest('hex')

/** Řádky jedné strany PDF. `-layout` zachová sloupce tabulky jako mezery. */
function pageLines(pdf: string, page: number): string[] {
  const text = execFileSync('pdftotext', ['-layout', '-f', String(page), '-l', String(page), pdf, '-'], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  return text.split('\n')
}

/** Řádek tabulky, který začíná kódem kapitoly. */
function rowFor(lines: string[], code: number): string {
  const line = lines.find((l) => new RegExp(`^\\s*${code}\\s`).test(l))
  if (!line) fail(`Kapitola ${code} nenalezena`)
  return line
}

/** Odstraní z řádku kód a název (název končí před prvním číslem odděleným ≥2 mezerami). */
function afterName(line: string): { name: string; rest: string } {
  const m = /^\s*(?:\d{3}\s+)?(.+?)\s{2,}(-?\d[\d ,%-]*\d%?)\s*$/.exec(line)
  if (!m) fail(`Nelze oddělit název: "${line}"`)
  return { name: m[1]!.trim(), rest: m[2]! }
}

/** Čísla se dvěma desetinnými místy („31 550 353,61“). Procenta se vynechají. */
const decimalsIn = (line: string): string[] =>
  [...line.matchAll(/-?\d{1,3}(?: \d{3})*,\d{2}(?!\d|%)/g)].map((m) => m[0])

/** "31 550 353,61" (tis. Kč) → 31 550 353 610 Kč. Počítá se v celých číslech, aby nevznikla chyba zaokrouhlení. */
function thousandsWithDecimalsToKc(s: string): number {
  const m = /^(-?)([\d ]+),(\d{2})$/.exec(s.trim())
  if (!m) fail(`Neočekávaný formát čísla: "${s}"`)
  const sign = m[1] === '-' ? -1 : 1
  return sign * (Number(m[2]!.replace(/ /g, '')) * 1000 + Number(m[3]) * 10)
}

/** „96,2“ → 96.2 */
const pct = (s: string) => Number(s.replace(',', '.'))

/**
 * Rozdělí posloupnost číslic oddělených mezerami na `count` celých čísel.
 * Více mezer = jistá hranice sloupců. Jednotlivé mezery jsou nejednoznačné, proto
 * se zkoušejí všechna rozdělení a vybere se to, které projde kontrolou `check`.
 */
function splitIntegers(text: string, count: number, check: (nums: number[]) => boolean): number[] {
  const chunks = text.trim().split(/\s{2,}/).map((c) => c.trim().split(' '))
  const results: number[][] = []
  const numberOf = (groups: string[]) => Number(groups.join(''))

  // chunkIndex, tokenIndex = pozice čtení; done = hotová čísla; current = trojice rozečteného čísla
  const recurse = (chunkIndex: number, tokenIndex: number, done: number[], current: string[]) => {
    if (done.length > count) return
    const chunk = chunks[chunkIndex]
    if (!chunk) {
      if (current.length === 0 && done.length === count && check(done)) results.push(done)
      return
    }
    if (tokenIndex === chunk.length) {
      // konec bloku → číslo musí skončit
      if (current.length === 0) return recurse(chunkIndex + 1, 0, done, [])
      return recurse(chunkIndex + 1, 0, [...done, numberOf(current)], [])
    }
    const token = chunk[tokenIndex]!
    if (!/^-?\d{1,3}$/.test(token)) return
    if (current.length === 0) {
      recurse(chunkIndex, tokenIndex + 1, done, [token])
    } else {
      if (token.length === 3 && !token.startsWith('-')) recurse(chunkIndex, tokenIndex + 1, done, [...current, token]) // pokračování
      recurse(chunkIndex, tokenIndex + 1, [...done, numberOf(current)], [token]) // nové číslo
    }
  }
  recurse(0, 0, [], [])
  // Žádné i několik možných rozdělení znamená, že číslu nelze věřit.
  if (results.length !== 1) fail(`Nejednoznačné rozdělení čísel (${results.length} variant): "${text}"`)
  return results[0]!
}

/**
 * Řádek tabulky 10/11: 2024 | schválený | po změnách | skutečnost 2025 | plnění % | rozdíl | index %.
 * Vrací skutečnost 2025. Správnost rozdělení čísel potvrzují obě procenta uvedená ve zdroji.
 * `rounded` = počty osob, které jsou ve zdroji zaokrouhlené, takže procenta sedí jen přibližně.
 */
function actual2025(row: string, rounded = false): number {
  const m = /^(.*?)\s+(\d{1,3},\d{2})\s+(-?[\d ]+?)\s+(\d{1,3},\d{2})\s*$/.exec(row)
  if (!m) fail(`Řádek neodpovídá formátu tabulky: "${row}"`)
  const fulfilment = pct(m[2]!)
  const index = pct(m[4]!)

  // Odpovídá podíl actual/base procentům ve zdroji?
  const matches = (actual: number, base: number, percent: number) => {
    // Přesná čísla: jen zaokrouhlení procent. Zaokrouhlené počty: navíc chyba ±0,5 osoby v obou číslech.
    const tolerance = rounded ? 100 * (0.5 / base + (0.5 * actual) / (base * base)) + 0.02 : 0.011
    return Math.abs((actual / base) * 100 - percent) <= tolerance
  }
  const numbers = splitIntegers(m[1]!, 4, ([previous, , amended, actual]) => {
    if (amended === 0 || previous === undefined || amended === undefined || actual === undefined) return false
    const indexOk = previous === 0 ? index === 0 : matches(actual, previous, index)
    return matches(actual, amended, fulfilment) && indexOk
  })
  return numbers[3]!
}

/** Údaje společné všem oficiálním záznamům. */
const source = (table: string, page: number, column = COL) => ({
  url: `${SZU_PDF_URL}#page=${page}`,
  document: SZU_DOCUMENT,
  table,
  page,
  column,
})
const PRECISION_THOUSANDS = 'Zdroj v tis. Kč se 2 desetinnými místy, převedeno na celé Kč (přesnost 10 Kč).'

// ---------------------------------------------------------------------------
// 1. Získat PDF
// ---------------------------------------------------------------------------

/** Cesta k PDF: z příkazové řádky, z .cache/, nebo nově stažené. */
async function getPdf(): Promise<string> {
  const arg = process.argv[2]
  if (arg) return arg
  const cache = join(root, '.cache')
  mkdirSync(cache, { recursive: true })
  const path = join(cache, 'szu-2025-tabulkova-cast.pdf')
  if (!existsSync(path)) {
    console.log(`Stahuji ${SZU_PDF_URL}`)
    const res = await fetch(SZU_PDF_URL)
    if (!res.ok) fail(`Stažení selhalo: HTTP ${res.status}`)
    writeFileSync(path, Buffer.from(await res.arrayBuffer()))
  }
  return path
}

// ---------------------------------------------------------------------------
// 2. Přečíst tabulky
// ---------------------------------------------------------------------------

/** 2.1 Tabulka 1: příjmy, výdaje a saldo celého státu (tis. Kč). Slouží jen pro srovnání. */
function readBalance(pdf: string) {
  const lines = pageLines(pdf, PAGE.balance)
  const amountOf = (label: string) => {
    const line = lines.find((l) => l.trimStart().startsWith(label))
    if (!line) fail(`Tabulka 1: ${label} nenalezeno`)
    const numbers = [...line.matchAll(/-?\d{1,3}(?: \d{3})*,\d{2}/g)].map((x) => x[0])
    if (numbers.length < 4) fail(`Tabulka 1: málo hodnot u ${label}`)
    return thousandsWithDecimalsToKc(numbers[3]!) // 4. sloupec = Skutečnost 31.12.2025
  }
  return [
    { id: 'ctx-prijmy-2025', name: 'Příjmy státního rozpočtu celkem', amount: amountOf('Příjmy státního rozpočtu celkem') },
    { id: 'ctx-vydaje-2025', name: 'Výdaje státního rozpočtu celkem', amount: amountOf('Výdaje státního rozpočtu celkem') },
    { id: 'ctx-saldo-2025', name: 'Saldo státního rozpočtu', amount: amountOf('Saldo státního rozpočtu') },
  ].map((r) => ({
    ...r,
    referenceYear: 2025,
    unit: 'CZK',
    kind: 'official',
    expenditureType: 'kontext-bilance',
    isAggregate: true,
    source: source('Tabulka č. 1: Úhrnná bilance příjmů a výdajů státního rozpočtu', PAGE.balance, 'Skutečnost 31.12.2025'),
    verification: 'overeno-importem',
    precision: PRECISION_THOUSANDS,
    limitations: ['Historický údaj, nikoliv prognóza.'],
  }))
}

/** 2.2 Tabulka 7: výdaje kapitol a celého státu (tis. Kč). */
function readChapters(pdf: string) {
  const lines = pageLines(pdf, PAGE.chapters)
  const chapters = SAMPLE_CHAPTERS.map((code) => {
    const line = rowFor(lines, code)
    const { name } = afterName(line)
    const amounts = decimalsIn(line)
    if (amounts.length !== 3) fail(`Tabulka 7, kapitola ${code}: očekávány 3 hodnoty skutečnosti, nalezeno ${amounts.length}`)
    const [current, capital, total] = amounts.map(thousandsWithDecimalsToKc) as [number, number, number]
    // Zdroj zaokrouhluje každý sloupec zvlášť → tolerance jedné setiny tis. Kč.
    if (Math.abs(current + capital - total) > 10) fail(`Tabulka 7, kapitola ${code}: běžné + kapitálové ≠ celkem`)
    return {
      id: `kap-${code}`,
      referenceYear: 2025,
      chapterCode: code,
      name,
      amount: total,
      currentExpenditure: current,
      capitalExpenditure: capital,
      unit: 'CZK',
      kind: 'official',
      expenditureType: 'vydaje-kapitoly-celkem',
      parentId: null,
      isAggregate: true,
      source: source('Tabulka č. 7: Celkové výdaje státního rozpočtu podle kapitol', PAGE.chapters),
      verification: 'overeno-importem',
      precision: PRECISION_THOUSANDS,
      limitations: [
        'Výdaje celé rozpočtové kapitoly, nikoliv vlastní administrativní výdaje úřadu.',
        'Zahrnuje transfery, investice, dotace a další kategorie.',
      ],
    }
  })

  const totalLine = lines.find((l) => /^\s+Celkem\s/.test(l))
  if (!totalLine) fail('Tabulka 7: řádek Celkem nenalezen')
  return { chapters, stateTotal: thousandsWithDecimalsToKc(decimalsIn(totalLine)[2]!) }
}

/** 2.3 Tabulka 11: platy a OPPP kapitol (Kč). */
function readPayroll(pdf: string) {
  const lines = pageLines(pdf, PAGE.payroll)
  return SAMPLE_CHAPTERS.map((code) => {
    const { rest } = afterName(rowFor(lines, code))
    return {
      id: `plat-${code}`,
      referenceYear: 2025,
      chapterCode: code,
      name: `Platy a OPPP v OSS — kapitola ${code}`,
      amount: actual2025(rest),
      unit: 'CZK',
      kind: 'official',
      expenditureType: 'platy-oppp-oss',
      parentId: `kap-${code}`,
      isAggregate: true,
      source: source('Tabulka č. 11: Platy a ostatní platby za provedenou práci v OSS celkem', PAGE.payroll),
      verification: 'overeno-importem',
      precision: 'Celé Kč.',
      limitations: [
        'Pouze platy a ostatní platby za provedenou práci v organizačních složkách státu.',
        'Nezahrnuje povinné pojistné placené zaměstnavatelem ani zaměstnance příspěvkových organizací.',
      ],
    }
  })
}

/** 2.4 Tabulka 11: platy jednotlivých organizačních složek (Kč). */
function readOrgUnits(pdf: string) {
  const lines = pageLines(pdf, PAGE.orgUnits)
  return SAMPLE_ORG_UNITS.map((u) => {
    const line = lines.find((l) => l.includes(u.match))
    if (!line) fail(`Organizační složka ${u.name} nenalezena`)
    const { rest } = afterName(line)
    return {
      id: u.id,
      referenceYear: 2025,
      chapterCode: u.chapter,
      name: u.name,
      amount: actual2025(rest),
      unit: 'CZK',
      kind: 'official',
      expenditureType: 'platy-oppp-oss',
      parentId: `plat-${u.chapter}`,
      isAggregate: false,
      source: source('Tabulka č. 11: Platy a OPPP v jednotlivých organizačních složkách státu', u.page),
      verification: 'overeno-importem',
      precision: 'Celé Kč.',
      limitations: [`Součást platů kapitoly ${u.chapter}; nepřičítat k nim podruhé.`],
    }
  })
}

/** 2.5 Tabulka 10: počty zaměstnanců (zaokrouhlené na osoby). */
function readEmployees(pdf: string) {
  const lines = pageLines(pdf, PAGE.employees)
  return SAMPLE_CHAPTERS.map((code) => {
    const { rest } = afterName(rowFor(lines, code))
    return {
      id: `zam-${code}`,
      referenceYear: 2025,
      chapterCode: code,
      name: `Počet zaměstnanců OSS — kapitola ${code}`,
      amount: actual2025(rest, true),
      unit: 'osoby',
      kind: 'official',
      expenditureType: 'pocet-zamestnancu-oss',
      parentId: `kap-${code}`,
      isAggregate: true,
      source: source('Tabulka č. 10: Počet zaměstnanců v organizačních složkách státu celkem', PAGE.employees),
      verification: 'overeno-importem',
      precision: 'Počet zaměstnanců tak, jak je uveden v tabulce (zaokrouhleno na celé osoby).',
      limitations: ['Pouze organizační složky státu; nezahrnuje příspěvkové organizace.'],
    }
  })
}

/**
 * Řádek programu v tabulce 12: název a skutečnost 2025 v tis. Kč. Program může být na více
 * řádcích; platí poslední, který má všechny čtyři hodnoty.
 */
function readProgrammeRow(lines: string[], code: string): { officialName: string; actual: number } {
  let row: { officialName: string; actual: number } | null = null
  for (const line of lines.filter((l) => new RegExp(`\\s${code}\\s`).test(l))) {
    const m = new RegExp(`${code}\\s+(.+?)\\s{2,}([\\d ]+?)(?:\\s+(\\d{1,3},\\d) %)?\\s*$`).exec(line)
    if (!m) continue
    const fulfilment = m[3] ? pct(m[3]) : null
    // Pozor: řádek s číslicemi, které nelze rozdělit na 4 hodnoty, ukončí celý import (viz fail).
    const numbers = splitIntegers(m[2]!, 4, ([, approved, , actual]) => {
      if (fulfilment === null) return true
      if (approved === undefined || actual === undefined || approved <= 0) return false
      return Math.abs((actual / approved) * 100 - fulfilment) < 0.06
    })
    row = { officialName: m[1]!.trim(), actual: numbers[3]! }
  }
  if (!row) fail(`Program ${code}: úplný řádek se 4 hodnotami nenalezen`)
  return row
}

/** 2.6 Tabulka 12: dotační programy (tis. Kč). */
function readProgrammes(pdf: string) {
  return SAMPLE_PROGRAMMES.map((p) => {
    const { officialName, actual } = readProgrammeRow(pageLines(pdf, p.page), p.code)
    return {
      id: `prog-${p.code}`,
      referenceYear: 2025,
      chapterCode: p.chapter,
      programmeCode: p.code,
      name: p.name,
      officialName,
      amount: actual * 1000,
      unit: 'CZK',
      kind: 'official',
      expenditureType: 'program-dotace',
      parentId: `kap-${p.chapter}`,
      isAggregate: false,
      source: source('Tabulka č. 12: Výdaje kapitol státního rozpočtu na programové financování', p.page),
      verification: 'overeno-importem',
      precision: 'Zdroj v celých tis. Kč (přesnost 1 000 Kč).',
      limitations: [
        'Již zahrnuto ve výdajích kapitoly — nepřičítat podruhé.',
        'Historické čerpání neznamená pokračování programu ve stejné výši.',
      ],
    }
  })
}

// ---------------------------------------------------------------------------
// 3. Uložit data a manifest
// ---------------------------------------------------------------------------

/** Zapíše jeden datový soubor a vrátí jeho otisk pro manifest. */
function writeOfficial(name: string, data: unknown) {
  const json = JSON.stringify(data, null, 2) + '\n'
  writeFileSync(join(root, 'data', 'official', name), json)
  return { file: `data/official/${name}`, sha256: sha256(json) }
}

const sum = (xs: { amount: number }[]) => xs.reduce((a, b) => a + b.amount, 0)

async function main() {
  // 1. Získat PDF
  const pdf = await getPdf()
  const pdfBuf = readFileSync(pdf)

  // 2. Přečíst tabulky (při jakékoliv nejistotě skript skončí ještě před zápisem)
  const context = readBalance(pdf)
  const { chapters: budget, stateTotal } = readChapters(pdf)
  const payroll = readPayroll(pdf)
  const orgUnits = readOrgUnits(pdf)
  const employees = readEmployees(pdf)
  const programmes = readProgrammes(pdf)

  // 3. Uložit data
  const files = [
    writeOfficial('budget-2025.json', { stateTotalExpenditure: stateTotal, context, chapters: budget }),
    writeOfficial('payroll-2025.json', { chapters: payroll, orgUnits, employees }),
    writeOfficial('programmes-2025.json', { programmes }),
  ]

  // Manifest: odkud data jsou a otisky, podle kterých validate-data.ts pozná ruční úpravu.
  const manifest = {
    importerVersion: IMPORTER_VERSION,
    importedAt: new Date().toISOString().slice(0, 10),
    referencePeriod: '2025 (sloupec „Skutečnost 2025“)',
    source: { url: SZU_PDF_URL, document: SZU_DOCUMENT, sha256: sha256(pdfBuf), bytes: pdfBuf.length },
    recordCounts: {
      chapters: budget.length,
      payroll: payroll.length,
      orgUnits: orgUnits.length,
      employees: employees.length,
      programmes: programmes.length,
      context: context.length,
    },
    valueChecksums: {
      chaptersTotalKc: sum(budget),
      payrollTotalKc: sum(payroll),
      employeesTotal: sum(employees),
      programmesTotalKc: sum(programmes),
      stateTotalExpenditureKc: stateTotal,
    },
    outputFiles: files,
    knownLimitations: [
      'Importér zpracovává pouze vybraný vzorek 27 kapitol, 6 programů a 1 organizační složku z PDF státního závěrečného účtu.',
      'Nejde o import otevřených dat MONITOR; ten je navržen jako další krok (viz README).',
      'Parsování závisí na rozložení PDF; při změně dokumentu importér selže místo tichého chybného výsledku.',
    ],
  }
  writeFileSync(join(root, 'data', 'import-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log('Import dokončen:', manifest.recordCounts, manifest.valueChecksums)
}

await main()
