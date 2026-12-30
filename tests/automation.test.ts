// Automatizace, DESÚ a hodnocení priorit (src/engine/automation.ts, desu.ts, ranking.ts).
// Spuštění: npx vitest run tests/automation.test.ts
import { describe, expect, it } from 'vitest'
import { automationToReform, calculateAutomation, defaultAutomation, type AutomationInput } from '../src/engine/automation.ts'
import { defaultDesu, desuToReform } from '../src/engine/desu.ts'
import { scoreRange } from '../src/engine/ranking.ts'

const run = (change: Partial<AutomationInput>) => calculateAutomation({ ...defaultAutomation(), ...change })

describe('Automatizace', () => {
  it('výchozí příklad: hodiny, úvazky a zrychlení', () => {
    // 200 000 úkonů × 60 % = 120 000; po 30 minutách = 60 000 hodin; / 1 600 = 37,5 úvazku; 45 / 15 = 3×
    expect(run({})).toMatchObject({ automatedCases: 120_000, hoursSaved: 60_000, fteCapacity: 37.5, speedup: 3 })
  })

  it('delší čas po automatizaci neznamená zápornou úsporu hodin', () => {
    expect(run({ minutesBefore: 10, minutesAfter: 30 }).hoursSaved).toBe(0)
  })

  it('nedělí nulou', () => {
    // Nula v těchto polích by jinak na obrazovce ukázala „∞ úvazku“.
    expect(run({ minutesAfter: 0 }).speedup).toBeNull()
    expect(run({ productiveHoursPerFte: 0 }).fteCapacity).toBe(0)
  })

  it('za neznámou označí jen částku, která patří ke zvolenému režimu', () => {
    const nothing = { implementationCost: 0, annualOperations: 0, humanOversightAnnual: 0, realizedBudgetReduction: null, avoidedFutureHiring: null }

    expect(run({ ...nothing, mode: 'speed' }).unknown).toEqual([])
    expect(run({ ...nothing, mode: 'budgetCut' }).unknown).toEqual(['Realizované snížení výdajů'])
    expect(run({ ...nothing, mode: 'avoidHiring' }).unknown).toEqual(['Vyhnutý budoucí nábor'])
  })

  it('první rok = část roční úspory minus celé zavedení', () => {
    const r = run({ mode: 'budgetCut', realizedBudgetReduction: 30, annualOperations: 6, humanOversightAnnual: 4, implementationCost: 15, firstYearRecurringShare: 0.5 })

    expect(r).toMatchObject({ netBudgetAnnual: 20, firstYear: -5 })
  })

  it('převod na reformu zachová neznámé náklady a ostatní položky vynuluje', () => {
    const values = automationToReform({ ...defaultAutomation(), annualOperations: null }).params.low.values

    expect(values.aiOperations).toBeNull()
    expect(values.payroll).toBe(0)
    expect(values.severance).toBe(0)
  })
})

describe('DESÚ', () => {
  it('snížení kapacity zmenší jen pokračující platy', () => {
    const { values } = desuToReform(1000, { ...defaultDesu(), capacityReduction: 0.25, extraBudgetReduction: 50, transitionCosts: 7 }).params.high

    expect(values).toMatchObject({ payroll: 1000, retainedStaff: 750, otherRecurring: 50, reorganization: 7 })
  })
})

describe('Skóre priority', () => {
  const weights = { legalNecessityLow: 1, citizenImpactLow: 1, duplication: 0, poorResults: 0, cheaperAlternative: 0 }

  it('známky mimo rozsah 0–5 se oříznou', () => {
    expect(scoreRange(weights, { legalNecessityLow: 9, citizenImpactLow: -3 }).low).toBe(50)
  })

  it('neznámé kritérium s nulovou vahou nebrání přesnému skóre', () => {
    const r = scoreRange(weights, { legalNecessityLow: 5, citizenImpactLow: 5, duplication: null })

    expect(r).toMatchObject({ point: 100, coverage: 1 })
  })

  it('záporná váha se bere jako nulová', () => {
    expect(scoreRange({ ...weights, citizenImpactLow: -1 }, { legalNecessityLow: 5 }).point).toBe(100)
  })
})
