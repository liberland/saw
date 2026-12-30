// Filtrování a řazení seznamu kapitol na stránce „Úřady a výdaje“.
import { chapterEntities, entityById, political, type Entity } from '../data/index.ts'
import { CRITERIA, scoreRange } from '../engine/ranking.ts'
import type { Reform, ReformResult } from '../engine/types.ts'
import type { CriterionKey, PriorityCategory } from '../schemas/data.ts'
import type { Scenario } from '../schemas/scenario.ts'
import { fold } from './text.ts'

export type SortKey = 'expenditure' | 'priority' | 'savings' | 'code'

export interface ChapterFilter {
  /** Hledaný text; prázdný = bez omezení. */
  query: string
  category: 'all' | PriorityCategory
  sort: SortKey
}

/**
 * Čistá roční úspora podle kapitol. Úspora programu či organizační složky se připíše její kapitole.
 * `results[i]` patří k `reforms[i]`. Výsledky navíc (automatizace, DESÚ) nemají v seznamu
 * reforem uživatele protějšek, a do řazení proto nevstupují.
 */
export function savingsByChapter(reforms: Pick<Reform, 'targetId'>[], results: ReformResult[]): Map<string, number> {
  const savings = new Map<string, number>()
  results.forEach((result, i) => {
    const reform = reforms[i]
    if (!reform) return
    const entity = entityById[reform.targetId]
    const chapterId = entity?.kind === 'chapter' ? entity.id : (entity?.parentId ?? '')
    savings.set(chapterId, (savings.get(chapterId) ?? 0) + result.netAnnual)
  })
  return savings
}

/** Politický profil zvolený ve scénáři. */
export const profileOf = (scenario: Pick<Scenario, 'profileId'>) =>
  political.profiles.find((p) => p.id === scenario.profileId)!

/**
 * Střed intervalu skóre, podle kterého se řadí. Nedefinované skóre (−1) skončí na konci.
 * Pozor: hodnocení, které uživatel výslovně změnil na „neznámé“, se tu bere z profilu,
 * zatímco karta ho ukazuje jako neznámé (viz useAssessment).
 */
function priorityForSorting(scenario: Scenario, entityId: string): number {
  const profileScores = profileOf(scenario).assessments[entityId]?.scores
  const overrides = scenario.scoreOverrides[entityId] ?? {}
  const scores = Object.fromEntries(CRITERIA.map((k) => [k, overrides[k] ?? profileScores?.[k] ?? null]))
  const range = scoreRange(scenario.weights as Record<CriterionKey, number>, scores)
  return range.defined ? ((range.low ?? 0) + (range.high ?? 0)) / 2 : -1
}

/** Kapitoly odpovídající filtru ve zvoleném pořadí. Hledá se v názvu, zkratce, kódu i popisu agend. */
export function listChapters(filter: ChapterFilter, scenario: Scenario, savings: Map<string, number>): Entity[] {
  const query = fold(filter.query)
  const assessments = profileOf(scenario).assessments

  const matches = (e: Entity) =>
    (filter.category === 'all' || assessments[e.id]?.category === filter.category) &&
    fold(`${e.name} ${e.shortName} ${e.code} ${e.agendas}`).includes(query)

  const compare: Record<SortKey, (a: Entity, b: Entity) => number> = {
    expenditure: (a, b) => (b.amount ?? 0) - (a.amount ?? 0),
    priority: (a, b) => priorityForSorting(scenario, b.id) - priorityForSorting(scenario, a.id),
    savings: (a, b) => (savings.get(b.id) ?? 0) - (savings.get(a.id) ?? 0),
    code: (a, b) => Number(a.code) - Number(b.code),
  }
  return chapterEntities.filter(matches).sort(compare[filter.sort])
}
