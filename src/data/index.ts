// Načtení dat (schéma v README, krok 1).
//
// JSON soubory se při sestavení stanou součástí aplikace. Při startu se ověří proti schématům
// (poškozená data aplikaci zastaví hned, ne až chybným výsledkem) a spojí do jednotných položek,
// se kterými pracuje zbytek programu. Oficiální data se nikdy nepřepisují uživatelským scénářem.
import budgetJson from '../../data/official/budget-2025.json'
import payrollJson from '../../data/official/payroll-2025.json'
import programmesJson from '../../data/official/programmes-2025.json'
import institutionsJson from '../../data/assumptions/institutions.json'
import profileJson from '../../data/assumptions/political-profile.json'
import scenariosJson from '../../data/assumptions/scenarios.json'
import propertiesJson from '../../data/synthetic/properties.json'
import caseJson from '../../data/synthetic/construction-case.json'
import sourcesJson from '../../data/sources.json'
import manifestJson from '../../data/import-manifest.json'
import {
  budgetFile,
  constructionCaseFile,
  institutionsFile,
  payrollFile,
  politicalProfileFile,
  programmesFile,
  propertiesFile,
} from '../schemas/data.ts'
import type { BudgetNode, PropertyValues } from '../engine/types.ts'

// --- Ověření souborů proti schématům ---

export const budget = budgetFile.parse(budgetJson)
export const payroll = payrollFile.parse(payrollJson)
export const programmes = programmesFile.parse(programmesJson).programmes
export const institutions = institutionsFile.parse(institutionsJson)
export const political = politicalProfileFile.parse(profileJson)
export const propertiesData = propertiesFile.parse(propertiesJson)
export const scenariosData = scenariosJson
export const constructionCase = constructionCaseFile.parse(caseJson)
export const sources = sourcesJson.sources
export const manifest = manifestJson

// --- Položky rozpočtu ---

/** Kapitola, její dotační program, její organizační složka, nebo vymyšlená testovací položka. */
export type EntityKind = 'chapter' | 'programme' | 'orgUnit' | 'synthetic'

export interface SourceLink {
  label: string
  url: string
}

/** Položka rozpočtu složená z oficiálních čísel a redakčního popisu instituce. */
export interface Entity {
  id: string
  kind: EntityKind
  chapterCode: number | null
  code: string
  name: string
  shortName: string
  /** Skutečné výdaje 2025 (Kč); u organizační složky neznámé. */
  amount: number | null
  payroll: number | null
  employees: number | null
  parentId: string | null
  children: string[]
  sources: SourceLink[]
  agendas: string
  legalConstraints: string
  legallyMandatory: boolean
  protectedFunction: boolean
  group: string
}

/** Redakční popis instituce; u některých položek chybí, proto se níže doplňují výchozí hodnoty. */
const info = (id: string) => institutions.institutions[id]

/** Odkaz na tabulku a stranu závěrečného účtu, ze které číslo pochází. */
const sourceLink = ({ source }: { source: { table: string; page: number; url: string } }): SourceLink => ({
  label: `${source.table}, s. ${source.page}`,
  url: source.url,
})

/** Kapitoly: výdaje z tabulky 7, platy z tabulky 11 a počty zaměstnanců z tabulky 10. */
const chapters: Entity[] = budget.chapters.map((c) => {
  const pay = payroll.chapters.find((p) => p.chapterCode === c.chapterCode)
  const emp = payroll.employees.find((p) => p.chapterCode === c.chapterCode)
  const i = info(c.id)
  return {
    id: c.id,
    kind: 'chapter',
    chapterCode: c.chapterCode,
    code: String(c.chapterCode),
    name: c.name,
    shortName: i?.shortName ?? c.name,
    amount: c.amount,
    payroll: pay?.amount ?? null,
    employees: emp?.amount ?? null,
    parentId: null,
    children: [
      ...programmes.filter((p) => p.parentId === c.id).map((p) => p.id),
      ...payroll.orgUnits.filter((o) => o.chapterCode === c.chapterCode).map((o) => o.id),
    ],
    sources: [c, pay, emp].filter((record) => record !== undefined).map(sourceLink),
    agendas: i?.agendas ?? '',
    legalConstraints: i?.legalConstraints ?? '',
    // Bez popisu se agenda opatrně považuje za povinnou ze zákona, aby se zobrazilo upozornění.
    legallyMandatory: i?.legallyMandatory ?? true,
    protectedFunction: i?.protectedFunction ?? false,
    group: i?.group ?? 'ustredni-urad',
  }
})

/** Dotační programy. Jejich výdaje jsou už součástí výdajů kapitoly. */
const programmeEntities: Entity[] = programmes.map((p) => {
  const i = info(p.id)
  return {
    id: p.id,
    kind: 'programme',
    chapterCode: p.chapterCode,
    code: p.programmeCode,
    name: p.name,
    shortName: i?.shortName ?? p.name,
    amount: p.amount,
    payroll: null,
    employees: null,
    parentId: p.parentId,
    children: [],
    sources: [sourceLink(p)],
    agendas: i?.agendas ?? '',
    legalConstraints: i?.legalConstraints ?? '',
    legallyMandatory: i?.legallyMandatory ?? false,
    protectedFunction: false,
    group: 'program',
  }
})

/** Organizační složky (jen DESÚ). Známe jejich platy, ne celkové výdaje. */
const orgUnitEntities: Entity[] = payroll.orgUnits.map((o) => {
  const i = info(o.id)
  return {
    id: o.id,
    kind: 'orgUnit',
    chapterCode: o.chapterCode,
    code: 'DESÚ',
    name: o.name,
    shortName: i?.shortName ?? o.name,
    amount: null,
    payroll: o.amount,
    employees: null,
    parentId: `kap-${o.chapterCode}`,
    children: [],
    sources: [sourceLink(o)],
    agendas: i?.agendas ?? '',
    legalConstraints: i?.legalConstraints ?? '',
    legallyMandatory: true,
    protectedFunction: false,
    group: 'ustredni-urad',
  }
})

/** Položka mimo skutečný rozpočet, na kterou míří testovací model. */
const syntheticEntity: Entity = {
  id: 'syn-model',
  kind: 'synthetic',
  chapterCode: null,
  code: 'SYN',
  name: 'Syntetický testovací model',
  shortName: 'Syntetický model',
  amount: null,
  payroll: null,
  employees: null,
  parentId: null,
  children: [],
  sources: [],
  agendas: 'Výhradně syntetická data pro ověření výpočtu.',
  legalConstraints: '',
  legallyMandatory: false,
  protectedFunction: false,
  group: 'synteticke',
}

export const entities: Entity[] = [...chapters, ...programmeEntities, ...orgUnitEntities, syntheticEntity]
/** Položka podle ID, např. „kap-334“, „prog-Z3408“ nebo „org-desu“. */
export const entityById: Record<string, Entity> = Object.fromEntries(entities.map((e) => [e.id, e]))
export const chapterEntities = chapters

/** Zúží položky na to, co potřebuje výpočetní jádro. */
export function toBudgetNodes(list: Entity[]): Record<string, BudgetNode> {
  return Object.fromEntries(
    list.map((e) => [
      e.id,
      {
        id: e.id,
        chapterCode: e.chapterCode,
        isAggregate: e.kind === 'chapter',
        parentId: e.parentId,
        totalAmount: e.amount,
        payroll: e.payroll,
        pools: ['personnel', 'nonPersonnel'],
        synthetic: e.kind === 'synthetic',
        protectedFunction: e.protectedFunction,
        legallyMandatory: e.legallyMandatory,
        name: e.name,
      } satisfies BudgetNode,
    ]),
  )
}
export const budgetNodes = toBudgetNodes(entities)

// --- Odvozené hodnoty ---

/** Výchozí ceny a náklady nemovitostí; uživatel je ve scénáři může změnit. */
export const defaultPropertyValues: Record<string, PropertyValues> = Object.fromEntries(
  propertiesData.properties.map((p) => [
    p.id,
    {
      marketValue: p.marketValue,
      saleCosts: p.saleCosts,
      relocationCosts: p.relocationCosts,
      newRentAnnual: p.newRentAnnual,
      avoidedOperatingAnnual: p.avoidedOperatingAnnual,
    },
  ]),
)

/** Celostátní údaj pro srovnání (příjmy, výdaje, saldo). */
export const contextValue = (id: string) => budget.context.find((c) => c.id === id)!

/** Součty vzorku. Platy organizačních složek jsou součástí platů kapitol, proto se nepřičítají. */
export const sampleTotals = {
  chapters: chapters.length,
  expenditure: chapters.reduce((a, c) => a + (c.amount ?? 0), 0),
  payroll: chapters.reduce((a, c) => a + (c.payroll ?? 0), 0),
  employees: chapters.reduce((a, c) => a + (c.employees ?? 0), 0),
  stateExpenditure: budget.stateTotalExpenditure,
}
