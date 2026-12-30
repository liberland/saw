// Zákaz dvojího započtení (schéma v README, krok 3.3; podrobně METHODOLOGY.md, oddíl 5).
//
// Kapitola je agregace. Programy a organizační složky jsou její atomické, vzájemně se
// nepřekrývající podřízené jednotky. Programové a druhové členění jsou různé pohledy na
// stejné výdaje a spolehlivou mapu jejich překryvu nemáme. Proto platí:
//
//  D1  Nárok na úsporu se eviduje ve dvou fondech kapitoly: personální a nepersonální.
//      Personální nárok = platy + ostatní personální výdaje + odvody − zachovaní/převedení zaměstnanci.
//  D2  Nároky atomických jednotek se sčítají (různé programy nebo složky se nepřekrývají);
//      více reforem téže atomické jednotky se nesčítá — započte se nejvyšší z nich.
//  D3  Nárok na úrovni kapitoly (agregace) se s nároky jejích podřízených jednotek ani s jinými
//      nároky na úrovni kapitoly nesčítá: v každém fondu se započte max(součet atomických, největší agregovaný).
//      Jde o konzervativní dolní mez sjednocení — rozdíl se vyloučí a zobrazí jako konflikt.
//  D4  Syntetické položky mimo strom rozpočtu se deduplikaci nepodrobují.

import type { BudgetNode, DedupAdjustment, ParamKey, Pool, Reform, ReformResult } from './types.ts'

/** Druhý pád do věty „nárok na stejné … výdaje“. */
const POOL_LABEL: Record<Pool, string> = { personnel: 'personálních', nonPersonnel: 'nepersonálních' }

/** D1: nárok reformy na úsporu v obou fondech. Záporný personální nárok se bere jako nulový. */
export function poolClaims(v: Record<ParamKey, number | null>): Record<Pool, number> {
  const personnel = (v.payroll ?? 0) + (v.otherPersonnel ?? 0) + (v.employerContributions ?? 0) - (v.retainedStaff ?? 0)
  return {
    personnel: Math.max(0, personnel),
    nonPersonnel: (v.operations ?? 0) + (v.subsidies ?? 0) + (v.otherRecurring ?? 0),
  }
}

/** Nárok jedné reformy na jeden fond. */
interface Claim {
  reformId: string
  targetId: string
  /** Míří na celou kapitolu (true), nebo na její program či organizační složku (false)? */
  aggregate: boolean
  amount: number
}

/** Všechny nároky na stejný fond stejné kapitoly. Jen uvnitř skupiny může dojít k překryvu. */
interface ClaimGroup {
  chapterCode: number
  pool: Pool
  claims: Claim[]
}

/** Rozdělí nároky podle kapitoly a fondu. `results[i]` patří k `reforms[i]`. */
function groupClaims(reforms: Reform[], results: ReformResult[], nodes: Record<string, BudgetNode>): ClaimGroup[] {
  const groups = new Map<string, ClaimGroup>()
  reforms.forEach((reform, i) => {
    const node = nodes[reform.targetId]
    const result = results[i]
    // D4: syntetické položky nejsou součástí rozpočtu, takže se nemají s čím překrývat.
    if (!node || !result || node.synthetic || node.chapterCode === null) return

    for (const pool of ['personnel', 'nonPersonnel'] as const) {
      const amount = result.claims[pool]
      if (amount <= 0) continue
      const key = `${node.chapterCode}:${pool}`
      const group = groups.get(key) ?? { chapterCode: node.chapterCode, pool, claims: [] }
      group.claims.push({ reformId: reform.id, targetId: reform.targetId, aggregate: node.isAggregate, amount })
      groups.set(key, group)
    }
  })
  return [...groups.values()]
}

/** Kolik se ze skupiny nároků smí započítat, aby se žádná koruna nepočítala dvakrát. */
function countableAmount(claims: Claim[]): number {
  // D2: z více reforem téže jednotky platí nejvyšší, různé jednotky se sčítají.
  const highestPerUnit = new Map<string, number>()
  for (const c of claims.filter((c) => !c.aggregate)) {
    highestPerUnit.set(c.targetId, Math.max(highestPerUnit.get(c.targetId) ?? 0, c.amount))
  }
  const unitsTotal = [...highestPerUnit.values()].reduce((a, b) => a + b, 0)

  // D3: nárok na celou kapitolu může nároky jejích jednotek už obsahovat, proto větší z obou.
  const highestAggregate = Math.max(0, ...claims.filter((c) => c.aggregate).map((c) => c.amount))
  return Math.max(unitsTotal, highestAggregate)
}

/**
 * Najde skupiny, ve kterých se nároky mohou překrývat, a spočítá, kolik z nich vyloučit.
 * Vrací jen skupiny s nenulovým vyloučením, seřazené podle kapitoly a fondu.
 */
export function deduplicate(
  reforms: Reform[],
  results: ReformResult[],
  nodes: Record<string, BudgetNode>,
): DedupAdjustment[] {
  const adjustments: DedupAdjustment[] = []
  for (const { chapterCode, pool, claims } of groupClaims(reforms, results, nodes)) {
    const claimed = claims.reduce((total, c) => total + c.amount, 0)
    const counted = countableAmount(claims)
    const excluded = claimed - counted
    if (excluded <= 0) continue
    adjustments.push({
      chapterCode,
      pool,
      reformIds: claims.map((c) => c.reformId),
      claimed,
      counted,
      excluded,
      explanation:
        `Kapitola ${chapterCode}: ${claims.length} návrhů uplatňuje nárok na stejné ${POOL_LABEL[pool]} výdaje. ` +
        `Protože nelze doložit, že se nepřekrývají, započte se jen ${withThousandsGaps(counted)} Kč z ${withThousandsGaps(claimed)} Kč.`,
    })
  }
  return adjustments.sort((a, b) => a.chapterCode - b.chapterCode || a.pool.localeCompare(b.pool))
}

/** 1234567 → „1 234 567“ s obyčejnými (nikoliv pevnými) mezerami; text jde i do CSV. */
function withThousandsGaps(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}
