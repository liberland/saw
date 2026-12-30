// Jednotlivé kontroly úplnosti a zvýrazňování (src/archive/). Doplňuje archive.test.ts,
// který zkouší celý ukázkový spis. Spuštění: npx vitest run tests/archive-rules.test.ts
// Dokumenty jsou vymyšlené a mají jen to, co daná kontrola potřebuje.
import { describe, expect, it } from 'vitest'
import { checkCompleteness, infrastructureOwners, type ChecklistRule } from '../src/archive/completeness.ts'
import { makeSearchProvider, stem, tokenize, type ArchiveDocument } from '../src/archive/search.ts'

const doc = (id: string, type: string, facts: Record<string, string> = {}, paragraphs = ['Text.']): ArchiveDocument => ({
  id,
  type,
  title: `Dokument ${id}`,
  date: '2026-01-01',
  issuer: 'Úřad',
  facts,
  paragraphs,
})
const check = (rule: Partial<ChecklistRule>, docs: ArchiveDocument[]) =>
  checkCompleteness([{ id: 'P', label: 'Pravidlo', basis: 'zákon', docType: null, kind: 'human', ...rule }], docs)[0]!
const map = doc('M', 'vypis-dtm', {}, ['Vodovod — vlastník Voda (fiktivní).', 'Kabel — vlastník Proud (fiktivní).', 'Bez údaje'])

describe('Kontroly úplnosti', () => {
  it('dokument: chybějící podklad se vypíše jménem pravidla', () => {
    expect(check({ kind: 'document', docType: 'zadost' }, [])).toMatchObject({ status: 'chybi', missingItems: ['Pravidlo'] })
    expect(check({ kind: 'document', docType: 'zadost' }, [doc('A', 'zadost')])).toMatchObject({ status: 'splneno', evidenceDocIds: ['A'] })
  })

  it('sítě: z mapy vyčte vlastníky a řádek bez údaje přeskočí', () => {
    expect(infrastructureOwners([map])).toEqual(['Voda', 'Proud'])
    expect(infrastructureOwners([])).toEqual([])
  })

  it('sítě: vyjmenuje jen vlastníky, kteří se nevyjádřili', () => {
    const r = check({ kind: 'infrastructure' }, [map, doc('V', 'vyjadreni-voda', { vlastnik_site: 'VODA' })])

    expect(r).toMatchObject({ status: 'chybi', missingItems: ['Vyjádření vlastníka sítě: Proud'] })
  })

  it('sítě: bez mapy nelze říct, že je vše v pořádku', () => {
    expect(check({ kind: 'infrastructure' }, [])).toMatchObject({ status: 'chybi', missingItems: ['Výpis z DTM'] })
  })

  it('shoda údajů: dvě různé hodnoty jsou nesoulad', () => {
    const docs = [doc('A', 'x', { parcela: '1/1' }), doc('B', 'x', { parcela: '1/2' })]

    expect(check({ kind: 'consistency', fact: 'parcela' }, docs).status).toBe('nesoulad')
    expect(check({ kind: 'consistency', fact: 'parcela' }, docs.slice(1)).status).toBe('splneno')
  })

  it('vlastník: liší-li se od stavebníka, je potřeba souhlas; bez údajů rozhodne člověk', () => {
    const request = doc('Z', 'zadost', { stavebnik: 'Jana Nová' })

    expect(check({ kind: 'owner-match' }, [request, doc('K', 'x', { vlastnik: 'jana nova' })]).status).toBe('splneno')
    expect(check({ kind: 'owner-match' }, [request, doc('K', 'x', { vlastnik: 'Petr' })]).status).toBe('nesoulad')
    expect(check({ kind: 'owner-match' }, [request]).status).toBe('k-overeni')
  })

  it('co program neposuzuje, předá úředníkovi s důvodem', () => {
    expect(check({ kind: 'human', reason: 'Posoudí úředník.' }, [])).toMatchObject({ status: 'k-overeni', detail: 'Posoudí úředník.' })
    expect(check({ kind: 'not-required' }, []).status).toBe('nevyzaduje-se')
  })
})

describe('Vyhledávání', () => {
  it('parcelní číslo zůstane jedním slovem', () => {
    expect(tokenize('Parcela č. 1287/4')).toEqual(['parcela', 'c', '1287/4'])
    expect([stem('pozemku'), stem('voda')]).toEqual(['pozem', 'voda'])
  })

  it('spojením zvýrazněných úseků vznikne přesně původní text', () => {
    const text = 'Vlastník pozemku: Jana, pozemek 1287/4.'

    const hit = makeSearchProvider([doc('A', 'x', {}, [text])], []).search('pozemek')[0]!

    expect(hit.highlights.map((h) => h.text).join('')).toBe(text)
    expect(hit.matchedTerms).toEqual(['pozemku', 'pozemek'])
  })

  it('pravidlo zvýhodní svůj typ dokumentu a podmínka alsoRequires platí', () => {
    const docs = [doc('A', 'bezny', {}, ['kabel']), doc('B', 'elektro', {}, ['kabel'])]
    const rule = { id: 'r', pattern: 'kabel', alsoRequires: 'zem', boostTypes: ['elektro'], explanation: '' }
    const provider = makeSearchProvider(docs, [], [rule])

    expect(provider.search('kabel zem')[0]!.docId).toBe('B')
    expect(provider.explain('kabel').appliedRules).toEqual([])
    expect(provider.explain('kabel zem').appliedRules).toEqual([rule])
  })

  it('dodrží nejvyšší počet výsledků', () => {
    const provider = makeSearchProvider([doc('A', 'x', {}, ['voda', 'voda', 'voda'])], [])

    expect(provider.search('voda', 2)).toHaveLength(2)
  })
})
