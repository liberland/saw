// Případ DESÚ → Úřad rozvoje území ČR (zákon č. 215/2026 Sb., čl. II).
// Pouhý převod agendy, zaměstnanců a majetku nesmí vytvořit úsporu.
import { roundKc, zeroValues } from './calculate.ts'
import { forEachVariant, type Reform, type ReformParams } from './types.ts'

/** Co uživatel nastaví na kartě DESÚ. */
export interface DesuInput {
  included: boolean
  /** Explicitní snížení kapacity převáděných zaměstnanců (0–1). */
  capacityReduction: number
  /** Další explicitní změna rozpočtových výdajů (Kč/rok, kladná = snížení). */
  extraBudgetReduction: number
  /** Náklady samotného přechodu — dokud nejsou známy, zůstávají null. */
  transitionCosts: number | null
}

/** Výchozí stav: pouhý převod ze zákona s neznámými náklady přechodu. */
export function defaultDesu(): DesuInput {
  return { included: false, capacityReduction: 0, extraBudgetReduction: 0, transitionCosts: null }
}

/**
 * Převede kartu DESÚ na reformu pro souhrnný scénář.
 * `payroll2025` jsou skutečné platy DESÚ v Kč. Bez snížení kapacity vyjde úspora přesně 0 Kč.
 */
export function desuToReform(payroll2025: number, d: DesuInput): Reform {
  const make = (): ReformParams => {
    const values = zeroValues()
    // Agenda i zaměstnanci odcházejí z DESÚ (hrubě) a pokračují v nástupnické instituci.
    values.payroll = payroll2025
    values.retainedStaff = payroll2025 - roundKc(payroll2025 * Math.min(1, Math.max(0, d.capacityReduction)))
    values.otherRecurring = Math.max(0, d.extraBudgetReduction)
    // Neznámé náklady přechodu zůstávají neznámé.
    values.reorganization = d.transitionCosts
    return { values, firstYearRecurringShare: 1, firstYearOneOffShare: 1 }
  }
  return {
    id: 'desu-transfer',
    targetId: 'org-desu',
    action: 'transfer',
    origin: 'desu',
    label: 'DESÚ → Úřad rozvoje území ČR (převod ze zákona)',
    legalPlan:
      'Zákon č. 215/2026 Sb., čl. II: DESÚ zaniká 31. 12. 2026; působnost, zaměstnanci, majetek a závazky přecházejí na Úřad rozvoje území ČR.',
    note: 'Personální a provozní výdaje převáděné agendy pokračují v nástupnické instituci.',
    params: forEachVariant(make),
  }
}
