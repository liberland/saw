// Podrobnosti importu a CSV (src/engine/io.ts). Doplňuje io.test.ts.
// Spuštění: npx vitest run tests/csv.test.ts
import { describe, expect, it } from 'vitest'
import { DATA_VERSION, csvText, exportScenarioCsv, exportScenarioJson, importScenarioJson } from '../src/engine/io.ts'
import { demoScenario } from '../src/engine/scenarios.ts'
import type { Scenario } from '../src/schemas/scenario.ts'
import { withAction, withDisposal } from '../src/state/changes.ts'

const exported = (s: Scenario) => JSON.parse(exportScenarioJson(s, new Date(0)))
const importFile = (file: unknown) => importScenarioJson(JSON.stringify(file))
/** Řádky CSV jako objekty podle názvů sloupců. Data v testu neobsahují středník ani uvozovky. */
const rowsOf = (s: Scenario) => {
  const [header, ...lines] = exportScenarioCsv(s).slice(1).trimEnd().split('\r\n').map((l) => l.split(';').map((c) => c.replace(/^"|"$/g, '')))
  return lines.map((cells) => Object.fromEntries(header!.map((h, i) => [h, cells[i]])))
}

describe('Import', () => {
  it('jiná verze dat import nezakáže, jen upozorní', () => {
    const result = importFile({ ...exported(demoScenario()), dataVersion: 'stará' })

    expect(result).toMatchObject({ ok: true, warnings: [expect.stringContaining('stará')] })
    expect(importFile(exported(demoScenario()))).toMatchObject({ ok: true, warnings: [] })
    expect(DATA_VERSION).toMatch(/^szu-2025@[0-9a-f]{12}$/)
  })

  it('vyjmenuje všechny neplatné odkazy najednou', () => {
    const file = exported(demoScenario())
    file.scenario.reforms[1].id = file.scenario.reforms[0].id
    file.scenario.disposals[0].propertyId = 'BUDOVA-X'
    file.scenario.automation.targetId = 'kap-000'

    const result = importFile(file)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors).toHaveLength(3)
  })

  it('odmítne soubor nad 5 milionů znaků ještě před čtením', () => {
    expect(importScenarioJson(' '.repeat(5_000_001))).toEqual({ ok: false, errors: ['Soubor je příliš velký.'] })
  })
})

describe('CSV', () => {
  it('neznámá částka je prázdná buňka, známá nula je 0', () => {
    const s = withAction({ ...demoScenario(), reforms: [], disposals: [] }, 'kap-334', 'abolish')
    s.reforms[0]!.params.low.values.payroll = 0

    const row = rowsOf(s)[0]!

    expect(row['Platy (Kč)']).toBe('0')
    expect(row['Odstupné (Kč)']).toBe('')
    expect(row['Úplnost výpočtu']).toBe('Vyčíslená část')
  })

  it('podíl má desetinnou čárku', () => {
    const s = withAction({ ...demoScenario(), reforms: [], disposals: [] }, 'kap-334', 'abolish')
    s.reforms[0]!.params.low.firstYearRecurringShare = 0.25

    expect(rowsOf(s)[0]!['Podíl realizace opakovaných úspor v 1. roce']).toBe('0,25')
  })

  it('každý scénář končí součtem a prodej má vlastní řádek', () => {
    const rows = rowsOf(withDisposal({ ...demoScenario(), reforms: [], disposals: [] }, 'SYN-BUD-01', true))

    expect(rows.map((r) => r['Typ řádku'])).toEqual(Array(3).fill(['Prodej majetku', 'Celkem scénář']).flat())
    expect(rows[0]!['Jednorázové výnosy (Kč)']).toBe('20000000')
  })

  it('zneškodní vzorec na začátku buňky, uprostřed textu znak nechá', () => {
    expect(['=1', '+1', '\tx', 'a=1'].map(csvText)).toEqual([`"'=1"`, `"'+1"`, `"'\tx"`, '"a=1"'])
  })
})
