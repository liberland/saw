// Výpočetní jádro: z reforem a prodejů majetku spočítá roční úsporu, první rok a upozornění.
//
// Čisté funkce bez Reactu a bez náhody, takže stejný vstup dá vždy stejný výsledek.
// Všechny částky jsou celé Kč a null znamená neznámou hodnotu: do součtů vstupuje jako 0,
// ale výsledek se označí jako neúplný. Pořadí funkcí odpovídá schématu v README, krok 3.
//
// Zaokrouhlení: vstupy jsou v celých Kč. Násobení podílem (např. realizace v prvním roce)
// se zaokrouhluje funkcí roundKc — na nejbližší celou korunu, polovina od nuly.

import { deduplicate, poolClaims } from './deduplicate.ts'
import {
  PARAM_DEFS,
  PARAM_KEYS,
  type BudgetNode,
  type DedupAdjustment,
  type EngineWarning,
  type ParamGroup,
  type ParamKey,
  type PropertyDisposal,
  type PropertyResult,
  type PropertyValues,
  type Reform,
  type ReformAction,
  type ReformParams,
  type ReformResult,
  type ScenarioResult,
  type ScenarioTotals,
  type Variant,
} from './types.ts'

type ParamValues = ReformParams['values']

// ---------------------------------------------------------------------------
// Společné pomůcky
// ---------------------------------------------------------------------------

/** Zaokrouhlí na celé Kč, polovinu od nuly. Samotné Math.round by −2,5 zaokrouhlilo na −2. */
export function roundKc(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x)
}

/** Omezí podíl na 0–1. Nečíselná hodnota se bere jako 0, aby nezničila celý součet. */
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0)

/** Sečte zvolenou hodnotu přes všechny položky seznamu. */
const sumOf = <T>(items: T[], amount: (item: T) => number) => items.reduce((total, item) => total + amount(item), 0)

/** Vyplní všechny položky reformy stejnou hodnotou. */
const fillValues = (value: number | null) => Object.fromEntries(PARAM_KEYS.map((k) => [k, value])) as ParamValues

/** Položky nové reformy: nic zatím nevíme, proto null. */
export function emptyValues(): ParamValues {
  return fillValues(null)
}

/** Položky reformy, u které víme, že se nevyplněné částky nemění, proto 0. */
export function zeroValues(): ParamValues {
  return fillValues(0)
}

/** Předpoklady nové reformy: neznámé částky, vše se projeví už v prvním roce. */
export function emptyParams(): ReformParams {
  return { values: emptyValues(), firstYearRecurringShare: 1, firstYearOneOffShare: 1 }
}

// ---------------------------------------------------------------------------
// 3.2 Spočítat jednu reformu
// ---------------------------------------------------------------------------

const keysOf = (group: ParamGroup): ParamKey[] => PARAM_DEFS.filter((d) => d.group === group).map((d) => d.key)
const REMOVED = keysOf('removed')
const ADDED = keysOf('added')
const REVENUE = keysOf('revenue')
const ONE_OFF = keysOf('oneOff')

/** Součet známých hodnot. Neznámé se přeskočí; neúplnost hlásí `unknownFields`. */
const sumKnown = (values: ParamValues, keys: ParamKey[]) => sumOf(keys, (k) => values[k] ?? 0)

/**
 * Sníží odstraněné platy na doložené platy položky. Vrací, o kolik je snížila.
 * Mění předané `values`.
 */
function capPayroll(values: ParamValues, node: BudgetNode | undefined): number {
  if (node?.payroll == null || values.payroll === null || values.payroll <= node.payroll) return 0
  const excess = values.payroll - node.payroll
  values.payroll = node.payroll
  return excess
}

/**
 * Sníží odstraněné nepersonální výdaje na to, co z celkových výdajů položky zbývá po odečtení platů.
 * Vrací, o kolik je snížila. Mění předané `values`; neznámé hodnoty nechává neznámé.
 */
function capNonPersonnel(values: ParamValues, node: BudgetNode | undefined): number {
  if (node?.totalAmount == null) return 0
  const claimed = poolClaims(values).nonPersonnel
  const available = node.totalAmount - (node.payroll ?? 0)
  if (claimed <= available) return 0

  const excess = claimed - Math.max(0, available)
  // Krátí se nejprve „další výdaje“, pak provoz, nakonec dotace. Na součet pořadí nemá vliv,
  // důvod právě tohoto pořadí není v projektu zapsán.
  let toCut = excess
  for (const key of ['otherRecurring', 'operations', 'subsidies'] as const) {
    const current = values[key] ?? 0
    const cut = Math.min(current, toCut)
    if (values[key] !== null) values[key] = current - cut
    toCut -= cut
  }
  return excess
}

/**
 * Výsledek jedné reformy v jednom scénáři.
 *
 * Čistá roční úspora = odstraněné opakované výdaje − nové opakované výdaje − výpadky příjmů.
 * Přínos v 1. roce = realizovaná část čisté roční úspory − vzniklá část jednorázových nákladů.
 *
 * Bez `node` (neznámá položka rozpočtu) se částky neomezují, protože není s čím je porovnat.
 */
export function calculateReform(reform: Reform, variant: Variant, node?: BudgetNode): ReformResult {
  const params = reform.params[variant]
  const unknownFields = PARAM_KEYS.filter((k) => params.values[k] === null)

  // Nelze ušetřit víc, než kolik položka podle závěrečného účtu skutečně utratila.
  // Pracuje se s kopií, aby se scénář uživatele nezměnil.
  const values = { ...params.values }
  const capped = { personnel: capPayroll(values, node), nonPersonnel: capNonPersonnel(values, node) }

  const removedRecurring = sumKnown(values, REMOVED)
  const addedRecurring = sumKnown(values, ADDED)
  const revenueLoss = sumKnown(values, REVENUE)
  const oneOffCosts = sumKnown(values, ONE_OFF)
  const netAnnual = removedRecurring - addedRecurring - revenueLoss
  const firstYear =
    roundKc(netAnnual * clamp01(params.firstYearRecurringShare)) - roundKc(oneOffCosts * clamp01(params.firstYearOneOffShare))

  return {
    reformId: reform.id,
    variant,
    removedRecurring,
    addedRecurring,
    revenueLoss,
    netAnnual,
    oneOffCosts,
    firstYear,
    unknownFields,
    complete: unknownFields.length === 0,
    claims: poolClaims(values),
    capped,
  }
}

/** Akce, po kterých původní instituce agendu nevykonává; u zákonné agendy proto vyžadují právní plán. */
const ACTIONS_NEEDING_LEGAL_PLAN: ReformAction[] = ['abolish', 'merge', 'transfer', 'end-programme']

/** Upozornění k jedné reformě. Pořadí odpovídá pořadí, v jakém je uživatel uvidí. */
function reformWarnings(reform: Reform, result: ReformResult, node: BudgetNode | undefined): EngineWarning[] {
  const warnings: EngineWarning[] = []
  const warn = (level: EngineWarning['level'], code: string, message: string) =>
    warnings.push({ level, code, message, reformIds: [reform.id] })

  if (!node) {
    warn('danger', 'UNKNOWN_TARGET', `Reforma „${reform.label}“ odkazuje na neznámou položku ${reform.targetId}.`)
  }
  if (result.capped.personnel > 0 || result.capped.nonPersonnel > 0) {
    warn(
      'warning',
      'CAPPED',
      `„${reform.label}“: zadané odstraněné výdaje převyšují doložené historické výdaje položky; započtena jen doložená výše.`,
    )
  }
  if (!result.complete) {
    warn(
      'info',
      'UNKNOWN_VALUES',
      `„${reform.label}“: neznámé hodnoty (${result.unknownFields.length}) — zobrazena pouze vyčíslená část.`,
    )
  }
  if (node?.protectedFunction && (reform.action === 'abolish' || reform.action === 'merge')) {
    warn(
      'danger',
      'PROTECTED',
      `„${node.name}“ zajišťuje chráněnou základní funkci státu. Návrh musí popsat, jak bude funkce zachována.`,
    )
  }
  if (node?.legallyMandatory && ACTIONS_NEEDING_LEGAL_PLAN.includes(reform.action) && reform.legalPlan.trim() === '') {
    warn(
      'warning',
      'NO_LEGAL_PLAN',
      `„${reform.label}“: chybí způsob zachování či převodu zákonné agendy nebo potřebná legislativní změna.`,
    )
  }
  if (node?.synthetic) {
    warn('info', 'SYNTHETIC', `„${reform.label}“ používá syntetická testovací data, nikoliv ověřený potenciál úspor.`)
  }
  return warnings
}

// ---------------------------------------------------------------------------
// 3.4 Spočítat prodeje majetku
// ---------------------------------------------------------------------------

const PROPERTY_KEYS: (keyof PropertyValues)[] = [
  'marketValue',
  'saleCosts',
  'relocationCosts',
  'newRentAnnual',
  'avoidedOperatingAnnual',
]

/** Prodej, který se do výsledku nepočítá. Zůstává v seznamu, aby uživatel viděl proč. */
function uncountedDisposal(disposal: PropertyDisposal): PropertyResult {
  return {
    disposalId: disposal.id,
    propertyId: disposal.propertyId,
    counted: false,
    oneOffNet: 0,
    recurringNet: 0,
    firstYear: 0,
    unknownFields: [],
  }
}

/** Výsledek jednoho započteného prodeje. */
function countedDisposal(disposal: PropertyDisposal, values: PropertyValues): PropertyResult {
  const oneOffNet = (values.marketValue ?? 0) - (values.saleCosts ?? 0) - (values.relocationCosts ?? 0)
  const recurringNet = (values.avoidedOperatingAnnual ?? 0) - (values.newRentAnnual ?? 0)
  return {
    disposalId: disposal.id,
    propertyId: disposal.propertyId,
    counted: true,
    oneOffNet,
    recurringNet,
    firstYear: disposal.realizedFirstYear ? oneOffNet + recurringNet : 0,
    unknownFields: PROPERTY_KEYS.filter((k) => values[k] === null),
  }
}

/**
 * Prodej majetku: jednorázový čistý výnos = tržní hodnota − náklady prodeje − vyklizení/stěhování.
 * Opakovaný efekt (zaniklý provoz − nový nájem) je oddělený a do jednorázového výnosu se nemíchá.
 * Stejná nemovitost se započte jen jednou, i když ji obsahuje více návrhů; platí první z nich.
 */
export function calculateProperties(
  disposals: PropertyDisposal[],
  properties: Record<string, PropertyValues>,
): { results: PropertyResult[]; warnings: EngineWarning[] } {
  const firstDisposalOf = new Map<string, string>()
  const warnings: EngineWarning[] = []

  const results = disposals.map((disposal) => {
    const values = properties[disposal.propertyId]
    if (!values) {
      warnings.push({
        level: 'danger',
        code: 'UNKNOWN_PROPERTY',
        message: `Návrh „${disposal.proposal}“ odkazuje na neexistující nemovitost ${disposal.propertyId}; nezapočteno.`,
        reformIds: [disposal.id],
      })
      return uncountedDisposal(disposal)
    }

    const firstId = firstDisposalOf.get(disposal.propertyId)
    if (firstId) {
      warnings.push({
        level: 'danger',
        code: 'DUPLICATE_PROPERTY',
        message: `Nemovitost ${disposal.propertyId} je už prodávána v jiném návrhu; druhý prodej (${disposal.proposal}) se nezapočítává.`,
        reformIds: [firstId, disposal.id],
      })
      return uncountedDisposal(disposal)
    }

    firstDisposalOf.set(disposal.propertyId, disposal.id)
    return countedDisposal(disposal, values)
  })
  return { results, warnings }
}

// ---------------------------------------------------------------------------
// 3.5 Sečíst scénář
// ---------------------------------------------------------------------------

/**
 * Část vyloučeného překryvu, která připadá na první rok. Bere se nejvyšší podíl realizace
 * z dotčených reforem: není jisté, která z nich se překrývá, a tohle je opatrnější odhad.
 */
function dedupInFirstYear(adjustment: DedupAdjustment, reforms: Reform[], variant: Variant): number {
  const shares = adjustment.reformIds.map(
    (id) => reforms.find((r) => r.id === id)?.params[variant].firstYearRecurringShare ?? 1,
  )
  return roundKc(adjustment.excluded * clamp01(Math.max(...shares)))
}

/** Sečte reformy, odečte překryvy a přičte započtené prodeje. */
function sumTotals(
  variant: Variant,
  reforms: Reform[],
  reformResults: ReformResult[],
  dedup: DedupAdjustment[],
  propertyResults: PropertyResult[],
): ScenarioTotals {
  const sold = propertyResults.filter((p) => p.counted)

  const removedRecurring = sumOf(reformResults, (r) => r.removedRecurring)
  const addedRecurring = sumOf(reformResults, (r) => r.addedRecurring)
  const revenueLoss = sumOf(reformResults, (r) => r.revenueLoss)
  const dedupExcluded = sumOf(dedup, (d) => d.excluded)
  const dedupFirstYear = sumOf(dedup, (d) => dedupInFirstYear(d, reforms, variant))
  const propertyRecurring = sumOf(sold, (p) => p.recurringNet)
  const unknownCount = sumOf(reformResults, (r) => r.unknownFields.length) + sumOf(sold, (p) => p.unknownFields.length)

  return {
    removedRecurring,
    addedRecurring,
    revenueLoss,
    dedupExcluded,
    propertyRecurring,
    netAnnual: removedRecurring - dedupExcluded - addedRecurring - revenueLoss + propertyRecurring,
    oneOffCosts: sumOf(reformResults, (r) => r.oneOffCosts),
    oneOffIncome: sumOf(sold, (p) => p.oneOffNet),
    firstYear: sumOf(reformResults, (r) => r.firstYear) - dedupFirstYear + sumOf(sold, (p) => p.firstYear),
    complete: unknownCount === 0,
    unknownCount,
    reformCount: reforms.length,
  }
}

// ---------------------------------------------------------------------------
// 3. Spočítat scénář
// ---------------------------------------------------------------------------

export interface ScenarioInput {
  variant: Variant
  reforms: Reform[]
  disposals: PropertyDisposal[]
  properties: Record<string, PropertyValues>
  /** Položky rozpočtu podle ID; vůči nim se omezují částky a hlídá dvojí započtení. */
  nodes: Record<string, BudgetNode>
}

/** Spočítá celý scénář v jedné sadě předpokladů. Chybný odkaz výpočet nezastaví, jen vyvolá upozornění. */
export function calculateScenario({ variant, reforms, disposals, properties, nodes }: ScenarioInput): ScenarioResult {
  const warnings: EngineWarning[] = []

  // 3.2 Každá reforma zvlášť
  const reformResults = reforms.map((reform) => {
    const node = nodes[reform.targetId]
    const result = calculateReform(reform, variant, node)
    warnings.push(...reformWarnings(reform, result, node))
    return result
  })

  // 3.3 Vyloučit výdaje, které by se započetly dvakrát
  const dedup = deduplicate(reforms, reformResults, nodes)
  for (const d of dedup) {
    warnings.push({ level: 'warning', code: 'OVERLAP', message: d.explanation, reformIds: d.reformIds })
  }

  // 3.4 Prodeje majetku
  const sales = calculateProperties(disposals, properties)
  warnings.push(...sales.warnings)

  return {
    variant,
    reforms: reformResults,
    dedup,
    properties: sales.results,
    warnings,
    // 3.5 Součty
    totals: sumTotals(variant, reforms, reformResults, dedup, sales.results),
  }
}
