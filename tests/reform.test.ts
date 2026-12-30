// Výpočet jedné reformy a prodejů majetku (src/engine/calculate.ts, kroky 3.2 a 3.4 v README).
// Spuštění: npx vitest run tests/reform.test.ts
// Nic se nenahrazuje; malé položky rozpočtu jsou vymyšlené, aby šly výsledky spočítat z hlavy.
import { describe, expect, it } from 'vitest'
import { calculateProperties, calculateReform, calculateScenario, emptyParams, roundKc, zeroValues } from '../src/engine/calculate.ts'
import type { BudgetNode, PropertyDisposal, PropertyValues, Reform } from '../src/engine/types.ts'
import { reform } from './helpers.ts'

/** Úřad s výdaji 100 Kč, z toho platy 40 Kč. */
const office = (change: Partial<BudgetNode> = {}): BudgetNode => ({
  id: 'urad',
  chapterCode: 900,
  isAggregate: true,
  parentId: null,
  totalAmount: 100,
  payroll: 40,
  pools: ['personnel', 'nonPersonnel'],
  synthetic: false,
  protectedFunction: false,
  legallyMandatory: false,
  name: 'Úřad',
  ...change,
})
const codesFor = (r: Reform, node?: BudgetNode) =>
  calculateScenario({ variant: 'mid', reforms: [r], disposals: [], properties: {}, nodes: node ? { urad: node } : {} }).warnings.map((w) => w.code)

describe('Zaokrouhlení a výchozí hodnoty', () => {
  it('polovina koruny se zaokrouhluje od nuly u kladných i záporných částek', () => {
    // Math.round by −2,5 zaokrouhlil na −2 a úspora by se lišila od stejně velké ztráty.
    expect([2.5, -2.5, 2.4, -2.4, 0].map(roundKc)).toEqual([3, -3, 2, -2, 0])
  })

  it('nová reforma má všechny částky neznámé, nikoliv nulové', () => {
    expect(new Set(Object.values(emptyParams().values))).toEqual(new Set([null]))
    expect(new Set(Object.values(zeroValues()))).toEqual(new Set([0]))
  })
})

describe('Strop podle skutečných výdajů', () => {
  it('platy přesně ve výši stropu se nekrátí, o korunu víc už ano', () => {
    const atLimit = calculateReform(reform('r', 'urad', { payroll: 40 }), 'mid', office())
    const above = calculateReform(reform('r', 'urad', { payroll: 41 }), 'mid', office())
    const below = calculateReform(reform('r', 'urad', { payroll: 39 }), 'mid', office())

    expect(below.removedRecurring).toBe(39)
    expect(atLimit.capped.personnel).toBe(0)
    expect(above.capped.personnel).toBe(1)
    expect(above.removedRecurring).toBe(40)
  })

  it('nepersonální výdaje se vejdou jen do toho, co zbývá po platech', () => {
    // Zbývá 100 − 40 = 60 Kč.
    const atLimit = calculateReform(reform('r', 'urad', { operations: 60 }), 'mid', office())
    const above = calculateReform(reform('r', 'urad', { operations: 61 }), 'mid', office())

    expect(atLimit.capped.nonPersonnel).toBe(0)
    expect(above.capped.nonPersonnel).toBe(1)
    expect(above.removedRecurring).toBe(60)
  })

  it('krátí se postupně napříč položkami, celkem na dostupnou částku', () => {
    const r = calculateReform(reform('r', 'urad', { otherRecurring: 30, operations: 30, subsidies: 50 }), 'mid', office())

    expect(r.capped.nonPersonnel).toBe(50)
    expect(r.claims.nonPersonnel).toBe(60)
  })

  it('krácení nezmění scénář uživatele', () => {
    // Kdyby se měnil originál, uživatel by po otevření editoru našel jiná čísla, než zadal.
    const r = reform('r', 'urad', { payroll: 999 })

    calculateReform(r, 'mid', office())

    expect(r.params.mid.values.payroll).toBe(999)
  })

  it('bez známých výdajů položky se nic nekrátí', () => {
    const r = calculateReform(reform('r', 'urad', { payroll: 999, operations: 999 }), 'mid', office({ totalAmount: null, payroll: null }))

    expect(r.removedRecurring).toBe(1998)
  })
})

describe('Výsledek reformy', () => {
  it('odečte nové výdaje a výpadky příjmů a první rok počítá zvlášť', () => {
    const r = calculateReform(
      reform('r', 'urad', { payroll: 40, newStaff: 10, relatedRevenueLoss: 5, severance: 8 }, { share: 0.5, oneOffShare: 0.25 }),
      'mid',
      office(),
    )

    expect(r.netAnnual).toBe(25)
    expect(r.oneOffCosts).toBe(8)
    // 25 × 0,5 = 12,5 → 13; 8 × 0,25 = 2; 13 − 2 = 11
    expect(r.firstYear).toBe(11)
  })

  it('podíl prvního roku mimo 0–1 se ořízne a nečíselný se bere jako nula', () => {
    const firstYear = (share: number) => calculateReform(reform('r', 'urad', { payroll: 40 }, { share }), 'mid', office()).firstYear

    expect([firstYear(2), firstYear(-1), firstYear(NaN)]).toEqual([40, 0, 0])
  })

  it('neznámá částka se nepočítá, ale výsledek označí za neúplný', () => {
    const r = calculateReform(reform('r', 'urad', { payroll: 40, training: null }), 'mid', office())

    expect(r.netAnnual).toBe(40)
    expect(r.unknownFields).toEqual(['training'])
    expect(r.complete).toBe(false)
  })
})

describe('Upozornění k reformě', () => {
  it('reforma mířící na neexistující položku nespadne, jen upozorní', () => {
    expect(codesFor(reform('r', 'urad', {}))).toEqual(['UNKNOWN_TARGET'])
  })

  it('chráněnou funkci hlásí jen při zrušení a sloučení', () => {
    const node = office({ protectedFunction: true })

    expect(codesFor(reform('r', 'urad', {}, { action: 'abolish' }), node)).toContain('PROTECTED')
    expect(codesFor(reform('r', 'urad', {}, { action: 'merge' }), node)).toContain('PROTECTED')
    expect(codesFor(reform('r', 'urad', {}, { action: 'automate' }), node)).not.toContain('PROTECTED')
  })

  it('u zákonné agendy vyžaduje právní plán; samotné mezery nestačí', () => {
    const node = office({ legallyMandatory: true })

    expect(codesFor(reform('r', 'urad', {}, { action: 'transfer', legalPlan: '  ' }), node)).toContain('NO_LEGAL_PLAN')
    expect(codesFor(reform('r', 'urad', {}, { action: 'transfer', legalPlan: 'Novela zákona' }), node)).not.toContain('NO_LEGAL_PLAN')
    // Při automatizaci agenda zůstává, kde je.
    expect(codesFor(reform('r', 'urad', {}, { action: 'automate', legalPlan: '' }), node)).not.toContain('NO_LEGAL_PLAN')
  })

  it('vymyšlená data vždy přizná', () => {
    expect(codesFor(reform('r', 'urad', {}), office({ synthetic: true }))).toEqual(['SYNTHETIC'])
  })
})

describe('Překryv dvou reforem', () => {
  const half = reform('a', 'urad', { operations: 10 }, { share: 0.5 })
  const full = reform('b', 'urad', { operations: 10 }, { share: 1 })
  const totals = (node: BudgetNode) =>
    calculateScenario({ variant: 'mid', reforms: [half, full], disposals: [], properties: {}, nodes: { urad: node } }).totals

  it('vyloučená částka sníží i první rok, a to vyšším z obou podílů', () => {
    // První rok reforem je 5 + 10 = 15 Kč. Překryv 10 Kč se odečte celý (podíl 1), ne z poloviny.
    expect(totals(office())).toMatchObject({ dedupExcluded: 10, netAnnual: 10, firstYear: 5 })
  })

  it('vymyšlená položka se s ničím nepřekrývá, ani kdyby měla číslo kapitoly', () => {
    expect(totals(office({ synthetic: true })).dedupExcluded).toBe(0)
  })
})

describe('Prodej majetku', () => {
  const building: PropertyValues = { marketValue: 100, saleCosts: 5, relocationCosts: 10, newRentAnnual: 3, avoidedOperatingAnnual: 7 }
  const sale = (id: string, change: Partial<PropertyDisposal> = {}): PropertyDisposal => ({ id, propertyId: 'B', proposal: id, realizedFirstYear: true, ...change })

  it('oddělí jednorázový výnos od ročního efektu', () => {
    const { results } = calculateProperties([sale('a')], { B: building })

    expect(results[0]).toMatchObject({ counted: true, oneOffNet: 85, recurringNet: 4, firstYear: 89 })
  })

  it('prodej mimo první rok do prvního roku nic nepřinese', () => {
    const { results } = calculateProperties([sale('a', { realizedFirstYear: false })], { B: building })

    expect(results[0]).toMatchObject({ oneOffNet: 85, firstYear: 0 })
  })

  it('druhý prodej stejné budovy se nezapočte a upozornění jmenuje oba návrhy', () => {
    const { results, warnings } = calculateProperties([sale('a'), sale('b')], { B: building })

    expect(results.map((r) => r.counted)).toEqual([true, false])
    expect(warnings).toMatchObject([{ code: 'DUPLICATE_PROPERTY', reformIds: ['a', 'b'] }])
  })

  it('neznámou budovu nezapočte', () => {
    const { results, warnings } = calculateProperties([sale('a', { propertyId: 'X' })], { B: building })

    expect(results[0]).toMatchObject({ counted: false, oneOffNet: 0 })
    expect(warnings[0]!.code).toBe('UNKNOWN_PROPERTY')
  })
})
