// Úpravy scénáře a řazení kapitol (src/state/changes.ts, src/lib/chapterList.ts).
// Spuštění: npx vitest run tests/changes.test.ts
// Pracuje se skutečnými daty aplikace; React ani prohlížeč nejsou potřeba.
import { describe, expect, it } from 'vitest'
import { defaultScenario, demoScenario, computeScenario } from '../src/engine/scenarios.ts'
import { listChapters, savingsByChapter, type ChapterFilter } from '../src/lib/chapterList.ts'
import { newReform, withAction, withDisposal, withFirstYearShare, withParamValue, withScore, withUnknownAsZero, withVariantCopiedToAll } from '../src/state/changes.ts'

describe('Volba akce', () => {
  it('založí reformu s neznámými částkami, takže sama nic neušetří', () => {
    const s = withAction(defaultScenario(), 'kap-334', 'abolish')

    expect(s.reforms).toHaveLength(1)
    expect(s.reforms[0]).toMatchObject({ id: 'r-kap-334', origin: 'user', action: 'abolish' })
    expect(computeScenario(s).totals).toMatchObject({ netAnnual: 0, complete: false })
  })

  it('změna akce zachová vyplněné částky a upraví název', () => {
    let s = withAction(defaultScenario(), 'kap-334', 'abolish')
    s = { ...s, reforms: s.reforms.map((r) => withParamValue(r, 'mid', 'payroll', 5)) }

    const changed = withAction(s, 'kap-334', 'merge').reforms[0]!

    expect(changed.params.mid.values.payroll).toBe(5)
    expect(changed.label).toMatch(/: sloučit$/)
  })

  it('název reformy z demonstračního scénáře se nepřepíše', () => {
    const demo = demoScenario()
    const first = demo.reforms[0]!

    const changed = withAction(demo, first.targetId, 'automate').reforms.find((r) => r.id === first.id)!

    expect(changed.action).toBe('automate')
    expect(changed.label).toBe(first.label)
  })

  it('„ponechat“ reformu odstraní a původní scénář nezmění', () => {
    const s = withAction(defaultScenario(), 'kap-334', 'abolish')

    expect(withAction(s, 'kap-334', 'keep').reforms).toEqual([])
    expect(s.reforms).toHaveLength(1)
  })
})

describe('Hodnocení a prodeje', () => {
  it('rozlišuje „neznámé“ (null) od návratu k profilu (undefined)', () => {
    const unknown = withScore(defaultScenario(), 'kap-334', 'duplication', null)

    expect(unknown.scoreOverrides['kap-334']).toEqual({ duplication: null })
    expect(withScore(unknown, 'kap-334', 'duplication', undefined).scoreOverrides['kap-334']).toEqual({})
  })

  it('budova se do prodeje nezařadí dvakrát', () => {
    const once = withDisposal(defaultScenario(), 'SYN-BUD-01', true)

    expect(withDisposal(once, 'SYN-BUD-01', true).disposals).toHaveLength(1)
    expect(withDisposal(once, 'SYN-BUD-01', false).disposals).toHaveLength(0)
  })
})

describe('Předpoklady reformy', () => {
  it('změna v jednom scénáři se nedotkne ostatních', () => {
    const r = withFirstYearShare(withParamValue(newReform('kap-334', 'merge'), 'low', 'payroll', 9), 'low', 'firstYearRecurringShare', 0.5)

    expect(r.params.low).toMatchObject({ firstYearRecurringShare: 0.5, values: { payroll: 9 } })
    expect(r.params.mid).toMatchObject({ firstYearRecurringShare: 1, values: { payroll: null } })
  })

  it('zkopírované scénáře jsou na sobě nezávislé', () => {
    const copied = withVariantCopiedToAll(withParamValue(newReform('kap-334', 'merge'), 'mid', 'payroll', 9), 'mid')

    expect(copied.params.high.values.payroll).toBe(9)
    expect(copied.params.high.values).not.toBe(copied.params.low.values)
  })

  it('„neznámé → 0“ nepřepíše vyplněné částky', () => {
    const r = withUnknownAsZero(withParamValue(newReform('kap-334', 'merge'), 'mid', 'payroll', 9))

    expect(r.params.mid.values).toMatchObject({ payroll: 9, severance: 0 })
    expect(r.params.low.values.payroll).toBe(0)
  })
})

describe('Seznam kapitol', () => {
  const all: ChapterFilter = { query: '', category: 'all', sort: 'expenditure' }
  const codes = (filter: Partial<ChapterFilter>, savings = new Map<string, number>()) =>
    listChapters({ ...all, ...filter }, defaultScenario(), savings).map((e) => e.code)

  it('bez filtru vrátí všech 27 kapitol od nejdražší', () => {
    expect(codes({})).toHaveLength(27)
    expect(codes({})[0]).toBe('333')
  })

  it('hledá bez ohledu na diakritiku a velikost písmen', () => {
    expect(codes({ query: 'USTAVNI SOUD' })).toContain('358')
    expect(codes({ query: 'něco, co není' })).toEqual([])
  })

  it('řadí podle kódu číselně a podle úspory od nejvyšší', () => {
    expect(codes({ sort: 'code' })[0]).toBe('315')
    expect(codes({ sort: 'savings' }, new Map([['kap-359', 10], ['kap-358', 20]])).slice(0, 2)).toEqual(['358', '359'])
  })

  it('filtr priority nechá jen zvolenou kategorii', () => {
    const list = codes({ category: 'chranena' })

    expect(list).toContain('375')
    expect(list).not.toContain('362')
  })

  it('úsporu programu připíše jeho kapitole', () => {
    const s = demoScenario()
    const savings = savingsByChapter(s.reforms, computeScenario(s).reforms)

    expect([...savings.keys()].every((id) => id.startsWith('kap-'))).toBe(true)
  })
})
