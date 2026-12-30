// Stav aplikace: scénář uživatele a jeho výsledky (schéma v README, kroky 2, 3 a 5).
//
// Každá změna scénáře vyvolá nový výpočet a uložení do prohlížeče. Všechny stránky čtou stav odtud
// přes useStore(), takže vždy ukazují stejná čísla. Oficiální data se tu nemění.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { computeAllVariants, defaultScenario } from '../engine/scenarios.ts'
import { scenarioSchema, type Scenario } from '../schemas/scenario.ts'
import type { CriterionKey } from '../schemas/data.ts'
import type { PropertyValues, Reform, ReformAction, ScenarioResult, Variant } from '../engine/types.ts'
import type { AutomationInput } from '../engine/automation.ts'
import type { DesuInput } from '../engine/desu.ts'
import { withAction, withDisposal, withScore } from './changes.ts'

/** Klíč v localStorage. „v1“ je verze tvaru uložených dat. */
const STORAGE_KEY = 'ceska-motorova-pila/scenario/v1'

/** Obnoví scénář z minulé návštěvy. Chybějící, poškozený nebo nedostupný záznam = výchozí scénář. */
function loadScenario(): Scenario {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultScenario()
    const parsed = scenarioSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : defaultScenario()
  } catch {
    return defaultScenario()
  }
}

/** Vše, co stránky potřebují: scénář, výsledky a povolené způsoby změny. */
interface Store {
  scenario: Scenario
  results: Record<Variant, ScenarioResult>
  /** Výsledek ve scénáři předpokladů, který má uživatel právě zvolený. */
  current: ScenarioResult
  setScenario: (s: Scenario) => void
  update: (f: (s: Scenario) => Scenario) => void
  setAction: (entityId: string, action: ReformAction | 'keep') => void
  updateReform: (id: string, f: (r: Reform) => Reform) => void
  removeReform: (id: string) => void
  setScore: (entityId: string, k: CriterionKey, v: number | null | undefined) => void
  setAutomation: (p: Partial<AutomationInput>) => void
  setDesu: (p: Partial<DesuInput>) => void
  setProperty: (id: string, p: Partial<PropertyValues>) => void
  toggleDisposal: (propertyId: string, on: boolean) => void
}

const Ctx = createContext<Store | null>(null)

/** Drží stav scénáře a zpřístupňuje ho všem vnořeným komponentám. */
export function ScenarioProvider({ children }: { children: ReactNode }) {
  const [scenario, setScenario] = useState<Scenario>(loadScenario)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(scenario))
    } catch {
      /* úložiště nemusí být dostupné (např. soukromý režim) */
    }
  }, [scenario])

  const results = useMemo(() => computeAllVariants(scenario), [scenario])
  const update = useCallback((f: (s: Scenario) => Scenario) => setScenario((s) => f(s)), [])

  const store = useMemo<Store>(
    () => ({
      scenario,
      results,
      current: results[scenario.variant],
      setScenario,
      update,
      setAction: (entityId, action) => update((s) => withAction(s, entityId, action)),
      updateReform: (id, f) =>
        update((s) => ({ ...s, reforms: s.reforms.map((r) => (r.id === id ? (f(r as Reform) as typeof r) : r)) })),
      removeReform: (id) => update((s) => ({ ...s, reforms: s.reforms.filter((r) => r.id !== id) })),
      setScore: (entityId, key, score) => update((s) => withScore(s, entityId, key, score)),
      setAutomation: (change) => update((s) => ({ ...s, automation: { ...s.automation, ...change } })),
      setDesu: (change) => update((s) => ({ ...s, desu: { ...s.desu, ...change } })),
      setProperty: (id, change) =>
        update((s) => ({ ...s, propertyValues: { ...s.propertyValues, [id]: { ...s.propertyValues[id]!, ...change } } })),
      toggleDisposal: (propertyId, selected) => update((s) => withDisposal(s, propertyId, selected)),
    }),
    [scenario, results, update],
  )
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

/** Stav scénáře pro komponentu. Funguje jen uvnitř ScenarioProvider. */
export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('Chybí ScenarioProvider')
  return s
}
