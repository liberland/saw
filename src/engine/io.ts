// Export a import scénářů (schéma v README, část „Export a import“).
//
// JSON slouží k uložení a pozdějšímu načtení scénáře, CSV k prohlížení výsledků v Excelu.
// Importovaný soubor mohl kdokoliv upravit, proto se před použitím celý zkontroluje.
import { budgetNodes, entityById, manifest, propertiesData, type Entity } from '../data/index.ts'
import {
  SCENARIO_SCHEMA,
  SCENARIO_SCHEMA_VERSION,
  scenarioFileSchema,
  type Scenario,
  type ScenarioFile,
} from '../schemas/scenario.ts'
import { calculateReform } from './calculate.ts'
import { computeAllVariants, effectiveReforms } from './scenarios.ts'
import {
  ACTION_LABEL,
  PARAM_DEFS,
  VARIANTS,
  VARIANT_LABEL,
  paramLabel,
  type DedupAdjustment,
  type ParamKey,
  type PropertyResult,
  type Reform,
  type ReformResult,
  type ScenarioResult,
  type Variant,
} from './types.ts'

/** Verze oficiálních dat: začátek otisku zdrojového PDF. Změní se s každým novým importem. */
export const DATA_VERSION = `szu-2025@${manifest.source.sha256.slice(0, 12)}`

// ---------------------------------------------------------------------------
// Export do JSON
// ---------------------------------------------------------------------------

/** Uloží scénář s verzí schématu a dat. Čas lze předat zvenku, aby byl výstup v testech stálý. */
export function exportScenarioJson(s: Scenario, now = new Date()): string {
  const file: ScenarioFile = {
    schema: SCENARIO_SCHEMA,
    schemaVersion: SCENARIO_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    dataVersion: DATA_VERSION,
    scenario: s,
  }
  return JSON.stringify(file, null, 2)
}

// ---------------------------------------------------------------------------
// Import z JSON
// ---------------------------------------------------------------------------

export type ImportResult = { ok: true; scenario: Scenario; warnings: string[] } | { ok: false; errors: string[] }

/** Největší přijímaný soubor (počet znaků). Větší se odmítne dřív, než se začne číst. */
const MAX_IMPORT_LENGTH = 5_000_000
/** Kolik chyb schématu se nejvýše vypíše. */
const MAX_REPORTED_ISSUES = 8

/**
 * Odkazy, které schéma samo ověřit neumí: existují v datech položky a nemovitosti,
 * na které scénář míří? Nejsou dvě reformy se stejným ID? Vrací hotové české věty.
 */
function referenceErrors(s: Scenario): string[] {
  const errors: string[] = []
  const knownProperties = new Set(propertiesData.properties.map((p) => p.id))

  for (const r of s.reforms) {
    if (!budgetNodes[r.targetId]) errors.push(`Reforma „${r.label}“ odkazuje na neznámou položku ${r.targetId}.`)
  }
  for (const d of s.disposals) {
    if (!knownProperties.has(d.propertyId)) errors.push(`Prodej odkazuje na neznámou nemovitost ${d.propertyId}.`)
  }
  for (const id of Object.keys(s.propertyValues)) {
    if (!knownProperties.has(id)) errors.push(`Neznámá nemovitost ${id}.`)
  }
  if (!budgetNodes[s.automation.targetId]) {
    errors.push(`Automatizace odkazuje na neznámou položku ${s.automation.targetId}.`)
  }

  const seenIds = new Set<string>()
  for (const r of s.reforms) {
    if (seenIds.has(r.id)) errors.push(`Duplicitní ID reformy ${r.id}.`)
    seenIds.add(r.id)
  }
  return errors
}

/**
 * Načte scénář ze souboru. Buď vrátí celý platný scénář, nebo seznam chyb; nikdy nic mezi tím.
 * Jiná verze dat není chyba, jen upozornění: scénář lze použít, výsledky ale mohou vyjít jinak.
 */
export function importScenarioJson(text: string): ImportResult {
  if (text.length > MAX_IMPORT_LENGTH) return { ok: false, errors: ['Soubor je příliš velký.'] }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['Soubor není platný JSON.'] }
  }

  const parsed = scenarioFileSchema.safeParse(raw)
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, MAX_REPORTED_ISSUES)
    return { ok: false, errors: issues.map((i) => `Neplatná hodnota v poli „${i.path.join('.') || '(kořen)'}“: ${i.message}`) }
  }

  const { scenario, dataVersion } = parsed.data
  const errors = referenceErrors(scenario)
  if (errors.length > 0) return { ok: false, errors }

  const warnings =
    dataVersion === DATA_VERSION
      ? []
      : [`Scénář byl vytvořen nad jinou verzí dat (${dataVersion}); výsledky se mohou lišit.`]
  return { ok: true, scenario, warnings }
}

// ---------------------------------------------------------------------------
// Export do CSV
// ---------------------------------------------------------------------------

/**
 * Textová buňka CSV v uvozovkách.
 * Text začínající =, +, -, @, tabulátorem či CR by Excel spustil jako vzorec (CSV formula
 * injection), proto se před něj vloží apostrof.
 */
export function csvText(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return `"${safe.replace(/"/g, '""')}"`
}

/** Sloupce v pořadí, v jakém jsou v souboru. `kind` určuje zápis buňky (viz csvCell). */
const CSV_COLUMNS = [
  { key: 'rowType', kind: 'text', header: 'Typ řádku' },
  { key: 'itemId', kind: 'text', header: 'ID položky' },
  { key: 'itemName', kind: 'text', header: 'Název položky' },
  { key: 'chapter', kind: 'text', header: 'Kapitola' },
  { key: 'unitCode', kind: 'text', header: 'Kód programu/složky' },
  { key: 'historicalAmount', kind: 'number', header: 'Historické výdaje 2025 (Kč)' },
  { key: 'historicalPayroll', kind: 'number', header: 'Historické platy a OPPP 2025 (Kč)' },
  { key: 'action', kind: 'text', header: 'Reformní akce' },
  { key: 'proposal', kind: 'text', header: 'Popis návrhu' },
  { key: 'variant', kind: 'text', header: 'Scénář' },
  ...PARAM_DEFS.map((d) => ({ key: d.key, kind: 'number' as const, header: `${d.label} (Kč)` })),
  { key: 'recurringShare', kind: 'share', header: 'Podíl realizace opakovaných úspor v 1. roce' },
  { key: 'oneOffShare', kind: 'share', header: 'Podíl jednorázových nákladů v 1. roce' },
  { key: 'removedRecurring', kind: 'number', header: 'Odstraněné opakované výdaje (Kč)' },
  { key: 'addedRecurring', kind: 'number', header: 'Nové opakované výdaje (Kč)' },
  { key: 'revenueLoss', kind: 'number', header: 'Výpadek příjmů (Kč)' },
  { key: 'netAnnual', kind: 'number', header: 'Čistá roční úspora (Kč)' },
  { key: 'oneOffCosts', kind: 'number', header: 'Jednorázové náklady (Kč)' },
  { key: 'oneOffIncome', kind: 'number', header: 'Jednorázové výnosy (Kč)' },
  { key: 'firstYear', kind: 'number', header: 'Výsledek prvního roku (Kč)' },
  { key: 'completeness', kind: 'text', header: 'Úplnost výpočtu' },
  { key: 'unknownFields', kind: 'text', header: 'Neznámé hodnoty' },
  { key: 'verification', kind: 'text', header: 'Stav ověření historických dat' },
  { key: 'sources', kind: 'text', header: 'Zdroj' },
] as const

type CsvColumn = (typeof CSV_COLUMNS)[number]
type CsvKey<Kind> = Extract<CsvColumn, { kind: Kind }>['key']
/** Jeden řádek CSV. Vyplní se jen sloupce, které pro daný typ řádku dávají smysl; ostatní zůstanou prázdné. */
type CsvRow = { [K in CsvKey<'text'>]?: string } & { [K in CsvKey<'number' | 'share'>]?: number | null }

/** Zapíše jednu buňku. Prázdný text je `""`, neznámé či chybějící číslo zcela prázdná buňka (nikdy 0). */
function csvCell(row: CsvRow, column: CsvColumn): string {
  if (column.kind === 'text') return csvText(row[column.key] ?? '')
  const value = row[column.key]
  if (value === null || value === undefined) return ''
  // Podíly mají desetinnou čárku, aby je český Excel poznal jako čísla.
  return column.kind === 'share' ? String(value).replace('.', ',') : String(value)
}

/** Text sloupce „Stav ověření“ podle toho, zda je položka skutečná, nebo vymyšlená. */
function verificationText(entity: Entity | undefined): string {
  if (entity?.kind === 'synthetic') return 'Syntetická data'
  return 'Ověřeno importem ze SZÚ 2025; reformní parametry jsou předpoklady'
}

/** Řádek jedné reformy: historická data, zadané předpoklady a výsledek. */
function reformRow(reform: Reform, result: ReformResult, variant: Variant): CsvRow {
  const entity = entityById[reform.targetId]
  const params = reform.params[variant]
  return {
    rowType: 'Reforma',
    itemId: reform.targetId,
    itemName: entity?.name ?? reform.targetId,
    chapter: entity?.chapterCode ? String(entity.chapterCode) : '',
    unitCode: entity && entity.kind !== 'chapter' ? entity.code : '',
    historicalAmount: entity?.amount,
    historicalPayroll: entity?.payroll,
    action: ACTION_LABEL[reform.action],
    proposal: reform.label,
    variant: VARIANT_LABEL[variant],
    ...(params.values satisfies Record<ParamKey, number | null>),
    recurringShare: params.firstYearRecurringShare,
    oneOffShare: params.firstYearOneOffShare,
    removedRecurring: result.removedRecurring,
    addedRecurring: result.addedRecurring,
    revenueLoss: result.revenueLoss,
    netAnnual: result.netAnnual,
    oneOffCosts: result.oneOffCosts,
    oneOffIncome: 0,
    firstYear: result.firstYear,
    completeness: result.complete ? 'Úplný' : 'Vyčíslená část',
    unknownFields: result.unknownFields.map(paramLabel).join(', '),
    verification: verificationText(entity),
    sources: entity?.sources.map((x) => x.url).join(' | '),
  }
}

/** Řádek vyloučeného překryvu. Částky jsou záporné, aby součet sloupce odpovídal řádku „Celkem“. */
function overlapRow(dedup: DedupAdjustment, variant: Variant): CsvRow {
  return {
    rowType: 'Vyloučení překryvu',
    itemId: `kap-${dedup.chapterCode}`,
    itemName: dedup.explanation,
    chapter: String(dedup.chapterCode),
    proposal: dedup.reformIds.join(', '),
    variant: VARIANT_LABEL[variant],
    removedRecurring: -dedup.excluded,
    netAnnual: -dedup.excluded,
    verification: 'Pravidlo deduplikace D3',
  }
}

/** Řádek prodeje nemovitosti. Nezapočtený prodej se vypíše s nulami a důvodem. */
function saleRow(result: PropertyResult, scenario: Scenario, variant: Variant): CsvRow {
  const property = propertiesData.properties.find((p) => p.id === result.propertyId)
  const disposal = scenario.disposals.find((d) => d.id === result.disposalId)
  const calculated = result.unknownFields.length > 0 ? 'Vyčíslená část' : 'Úplný'
  return {
    rowType: 'Prodej majetku',
    itemId: result.propertyId,
    itemName: property?.name ?? result.propertyId,
    action: 'Prodej nepotřebného majetku',
    proposal: disposal?.proposal,
    variant: VARIANT_LABEL[variant],
    netAnnual: result.counted ? result.recurringNet : 0,
    oneOffIncome: result.counted ? result.oneOffNet : 0,
    firstYear: result.firstYear,
    completeness: result.counted ? calculated : 'Nezapočteno (duplicitní prodej)',
    unknownFields: result.unknownFields.join(', '),
    verification: 'Syntetický příklad',
    sources: 'https://www.uzsvm.gov.cz/dislokace',
  }
}

/** Součtový řádek scénáře. Odstraněné výdaje jsou už po vyloučení překryvů. */
function totalRow({ totals }: ScenarioResult, scenario: Scenario, variant: Variant): CsvRow {
  return {
    rowType: 'Celkem scénář',
    itemName: scenario.name,
    variant: VARIANT_LABEL[variant],
    removedRecurring: totals.removedRecurring - totals.dedupExcluded,
    addedRecurring: totals.addedRecurring,
    revenueLoss: totals.revenueLoss,
    netAnnual: totals.netAnnual,
    oneOffCosts: totals.oneOffCosts,
    oneOffIncome: totals.oneOffIncome,
    firstYear: totals.firstYear,
    completeness: totals.complete ? 'Úplný' : `Vyčíslená část (${totals.unknownCount} neznámých hodnot)`,
  }
}

/** Značka pořadí bajtů na začátku souboru. Bez ní Excel nepozná UTF-8 a rozbije diakritiku. */
const BYTE_ORDER_MARK = '\uFEFF'

/** Vypíše všechny tři scénáře pod sebe: reformy, překryvy, prodeje a součet. Odděleno středníkem. */
export function exportScenarioCsv(scenario: Scenario): string {
  const results = computeAllVariants(scenario)
  const reforms = effectiveReforms(scenario)

  const rows: CsvRow[] = VARIANTS.flatMap((variant) => {
    const result = results[variant]
    return [
      // Výsledky jsou ve stejném pořadí jako reformy, ze kterých vznikly.
      ...reforms.map((r, i) => reformRow(r, result.reforms[i] ?? calculateReform(r, variant, budgetNodes[r.targetId]), variant)),
      ...result.dedup.map((d) => overlapRow(d, variant)),
      ...result.properties.map((p) => saleRow(p, scenario, variant)),
      totalRow(result, scenario, variant),
    ]
  })

  const header = CSV_COLUMNS.map((c) => csvText(c.header))
  const lines = [header, ...rows.map((row) => CSV_COLUMNS.map((c) => csvCell(row, c)))]
  return BYTE_ORDER_MARK + lines.map((cells) => cells.join(';')).join('\r\n') + '\r\n'
}
