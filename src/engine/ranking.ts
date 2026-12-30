// Hodnocení priority přezkumu. Politický nástroj, nikoliv audit hospodárnosti.
import type { CriterionKey } from '../schemas/data.ts'

/** Kritéria hodnocení. Každé má váhu a známku 0–5; 5 = nejsilnější důvod k přezkumu. */
export const CRITERIA: CriterionKey[] = ['legalNecessityLow', 'citizenImpactLow', 'duplication', 'poorResults', 'cheaperAlternative']

export interface ScoreRange {
  /** false, pokud je součet vah nulový — skóre pak není definované. */
  defined: boolean
  low: number | null
  high: number | null
  /** Bodové skóre jen při úplném pokrytí kritérií. */
  point: number | null
  /** Podíl vah kritérií se známým hodnocením (0–1). */
  coverage: number
}

/** Nejvyšší známka jednoho kritéria. */
const MAX_SCORE = 5

/** Převede vážený průměr známek 0–5 na skóre 0–100 s jedním desetinným místem. */
const toPercentScore = (average: number) => Math.round((average / MAX_SCORE) * 1000) / 10

/**
 * Skóre 0–100. Váhy se normalizují jejich aktuálním součtem.
 * Neznámé kritérium: dolní mez počítá s 0, horní mez s 5; vstup sám zůstává neznámý.
 */
export function scoreRange(
  weights: Record<CriterionKey, number>,
  scores: Partial<Record<CriterionKey, number | null>>,
): ScoreRange {
  const weightOf = (k: CriterionKey) => Math.max(0, weights[k] ?? 0)
  const totalWeight = CRITERIA.reduce((sum, k) => sum + weightOf(k), 0)
  if (totalWeight === 0) return { defined: false, low: null, high: null, point: null, coverage: 0 }
  let low = 0
  let high = 0
  let coverage = 0
  for (const k of CRITERIA) {
    const weight = weightOf(k) / totalWeight
    const score = scores[k]
    if (score === null || score === undefined) {
      high += weight * MAX_SCORE
      continue
    }
    const contribution = weight * Math.min(MAX_SCORE, Math.max(0, score))
    low += contribution
    high += contribution
    coverage += weight
  }

  // Součet zlomků nemusí vyjít přesně 1 (0,1 + 0,2 ≠ 0,3), proto drobná tolerance.
  const allKnown = coverage >= 1 - 1e-9
  return {
    defined: true,
    low: toPercentScore(low),
    high: toPercentScore(high),
    point: allKnown ? toPercentScore(low) : null,
    coverage,
  }
}
