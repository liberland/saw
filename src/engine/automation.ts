// Modelování automatizace agendy (stránka „AI a automatizace“).
//
// Ušetřená pracovní hodina NENÍ automaticky rozpočtová úspora: ta vznikne jen tehdy, když stát
// výdaje skutečně sníží. Proto se hodiny, kapacita a peníze počítají odděleně.
import { zeroValues } from './calculate.ts'
import { forEachVariant, type Reform, type ReformParams } from './types.ts'

/** Jak stát naloží s uvolněnou kapacitou. Varianty se vylučují. */
export type AutomationMode = 'speed' | 'avoidHiring' | 'budgetCut'

export const AUTOMATION_MODE_LABEL: Record<AutomationMode, string> = {
  speed: 'Zrychlit službu bez propouštění',
  avoidHiring: 'Omezit budoucí nábor (proti referenčnímu scénáři)',
  budgetCut: 'Skutečně snížit rozpočtované výdaje',
}

export interface AutomationInput {
  included: boolean
  /** Kapitola rozpočtu, které se změna výdajů připíše. */
  targetId: string
  casesPerYear: number
  minutesBefore: number
  minutesAfter: number
  /** Podíl úkonů vhodných k automatizaci (0–1). */
  automatableShare: number
  implementationCost: number | null
  annualOperations: number | null
  humanOversightAnnual: number | null
  mode: AutomationMode
  /** Skutečně realizované snížení rozpočtových výdajů (Kč/rok), jen v režimu budgetCut. */
  realizedBudgetReduction: number | null
  /** Vyhnuté náklady budoucího náboru proti samostatnému referenčnímu scénáři (Kč/rok). */
  avoidedFutureHiring: number | null
  /** Kolik hodin ročně skutečně odpracuje jeden úvazek. */
  productiveHoursPerFte: number
  /** Podíl roční úspory, který se projeví už v prvním roce (0–1). */
  firstYearRecurringShare: number
}

export interface AutomationOutput {
  automatedCases: number
  hoursSaved: number
  fteCapacity: number
  /** Kolikrát rychleji se úkon vyřídí; null, když je čas po automatizaci nulový. */
  speedup: number | null
  budgetSavings: number
  avoidedFutureCosts: number
  annualCosts: number
  netBudgetAnnual: number
  oneOff: number
  firstYear: number
  /** Názvy nevyplněných vstupů, které výsledek ovlivňují. */
  unknown: string[]
}

/** Výchozí ukázkové hodnoty. Jsou to modelové předpoklady, nikoliv údaje o skutečném úřadu. */
export function defaultAutomation(): AutomationInput {
  return {
    included: false,
    targetId: 'kap-346',
    casesPerYear: 200_000,
    minutesBefore: 45,
    minutesAfter: 15,
    automatableShare: 0.6,
    implementationCost: 40_000_000,
    annualOperations: 6_000_000,
    humanOversightAnnual: 4_000_000,
    mode: 'speed',
    realizedBudgetReduction: null,
    avoidedFutureHiring: null,
    productiveHoursPerFte: 1_600,
    firstYearRecurringShare: 0.5,
  }
}

/** Zaokrouhlí na jedno desetinné místo. */
const round1 = (x: number) => Math.round(x * 10) / 10

/** Názvy nevyplněných vstupů. Částka vázaná na jiný režim, než je zvolený, nechybí. */
function unknownInputs(a: AutomationInput): string[] {
  const unknown: string[] = []
  if (a.implementationCost === null) unknown.push('Náklady zavedení')
  if (a.annualOperations === null) unknown.push('Roční provoz')
  if (a.humanOversightAnnual === null) unknown.push('Lidská kontrola')
  if (a.mode === 'budgetCut' && a.realizedBudgetReduction === null) unknown.push('Realizované snížení výdajů')
  if (a.mode === 'avoidHiring' && a.avoidedFutureHiring === null) unknown.push('Vyhnutý budoucí nábor')
  return unknown
}

/** Spočítá čas, kapacitu a rozpočtový dopad automatizace. Neznámé náklady vstupují jako 0 a vypíšou se. */
export function calculateAutomation(a: AutomationInput): AutomationOutput {
  // Čas a kapacita. Když je úkon po automatizaci delší, úspora času je nulová, ne záporná.
  const share = Math.min(1, Math.max(0, a.automatableShare))
  const automatedCases = Math.round(Math.max(0, a.casesPerYear) * share)
  const deltaMin = Math.max(0, a.minutesBefore - a.minutesAfter)
  const hoursSaved = Math.round((automatedCases * deltaMin) / 60)
  const fteCapacity = a.productiveHoursPerFte > 0 ? round1(hoursSaved / a.productiveHoursPerFte) : 0
  const speedup = a.minutesAfter > 0 ? round1(a.minutesBefore / a.minutesAfter) : null

  // Peníze. Úspora i vyhnutý nábor se počítají jen ve svém režimu.
  const budgetSavings = a.mode === 'budgetCut' ? (a.realizedBudgetReduction ?? 0) : 0
  const avoidedFutureCosts = a.mode === 'avoidHiring' ? (a.avoidedFutureHiring ?? 0) : 0
  const annualCosts = (a.annualOperations ?? 0) + (a.humanOversightAnnual ?? 0)
  const netBudgetAnnual = budgetSavings - annualCosts
  const oneOff = a.implementationCost ?? 0
  const firstYearShare = Math.min(1, Math.max(0, a.firstYearRecurringShare))
  const firstYear = Math.round(netBudgetAnnual * firstYearShare) - oneOff
  return {
    automatedCases,
    hoursSaved,
    fteCapacity,
    speedup,
    budgetSavings,
    avoidedFutureCosts,
    annualCosts,
    netBudgetAnnual,
    oneOff,
    firstYear,
    unknown: unknownInputs(a),
  }
}

/**
 * Převede automatizaci na reformu pro souhrnný scénář.
 * Rozpočtová úspora vzniká jen v režimu „skutečně snížit výdaje“. Vyhnutý budoucí nábor
 * se do rozpočtové úspory nezapočítává — nesnižuje dnešní výdaje, jen budoucí referenční scénář.
 * Neznámé částky zůstávají neznámé (null). Každý náklad je zadán právě jednou (provoz AI, lidská kontrola, vývoj).
 */
export function automationToReform(a: AutomationInput): Reform {
  const make = (): ReformParams => {
    const values = zeroValues()
    values.payroll = a.mode === 'budgetCut' ? a.realizedBudgetReduction : 0
    values.aiOperations = a.annualOperations
    values.humanOversight = a.humanOversightAnnual
    values.systemDevelopment = a.implementationCost
    return { values, firstYearRecurringShare: a.firstYearRecurringShare, firstYearOneOffShare: 1 }
  }
  return {
    id: 'automation',
    targetId: a.targetId,
    action: 'automate',
    origin: 'automation',
    label: 'Automatizace agendy (modul AI a automatizace)',
    legalPlan: 'Agenda zůstává zachována; mění se způsob jejího výkonu.',
    note: AUTOMATION_MODE_LABEL[a.mode],
    // Modul má jen jednu sadu předpokladů, proto jsou všechny tři scénáře stejné.
    params: forEachVariant(make),
  }
}
