// Předpřipravené scénáře (výchozí, demonstrační, syntetický) a propojení scénáře s výpočtem:
// z toho, co uživatel nastavil, sestaví seznam reforem a předá ho výpočetnímu jádru.
import { budgetNodes, defaultPropertyValues, entityById, political, scenariosData } from '../data/index.ts'
import { reformSchema, type Scenario } from '../schemas/scenario.ts'
import { automationToReform, defaultAutomation } from './automation.ts'
import { calculateScenario } from './calculate.ts'
import { defaultDesu, desuToReform } from './desu.ts'
import { forEachVariant, type Reform, type ScenarioResult, type Variant } from './types.ts'

// --- Předpřipravené scénáře ---

const leanProfile = political.profiles.find((p) => p.id === 'stihly-stat')!

/** Výchozí stav: všechny výdaje ponechány, nulová změna. Priority přednastavené, ale bez úspor. */
export function defaultScenario(): Scenario {
  return {
    name: 'Můj scénář',
    variant: 'mid',
    profileId: 'stihly-stat',
    weights: { ...leanProfile.weights } as Scenario['weights'],
    scoreOverrides: {},
    reforms: [],
    disposals: [],
    // Kopie, aby úpravy uživatele nezměnily společné výchozí hodnoty.
    propertyValues: structuredClone(defaultPropertyValues),
    automation: defaultAutomation(),
    desu: defaultDesu(),
  }
}

const demo = scenariosData.demoScenario
const synthetic = scenariosData.syntheticTestModel

/** Reformy demonstračního scénáře. Ověří se schématem, aby se chyba v datovém souboru projevila hned. */
export function demoReforms(): Reform[] {
  return demo.reforms.map((r) => reformSchema.parse(r) as Reform)
}

/** Reforma testovacího modelu s vymyšlenými čísly. */
export function syntheticReform(): Reform {
  return reformSchema.parse(synthetic.reform) as Reform
}

/** Skutečné položky rozpočtu 2025 s hypotetickými parametry reformy. */
export function demoScenario(): Scenario {
  return {
    ...defaultScenario(),
    name: demo.title,
    reforms: demoReforms(),
    disposals: demo.disposals.map((d) => ({ ...d })),
  }
}

/** Model s předem známým výsledkem, na kterém lze výpočet ověřit. */
export function syntheticScenario(): Scenario {
  return { ...defaultScenario(), name: synthetic.title, reforms: [syntheticReform()] }
}

/** Správné výsledky testovacího modelu (Kč). */
export const syntheticExpected = synthetic.expected as {
  netAnnual: Record<Variant, number>
  firstYear: Record<Variant, number>
}

// --- Výpočet scénáře ---

/** Všechny reformy, které vstupují do výpočtu (uživatelské + zahrnutá automatizace a DESÚ). */
export function effectiveReforms(s: Scenario): Reform[] {
  const reforms = [...(s.reforms as Reform[])]
  if (s.automation.included) reforms.push(automationToReform(s.automation))
  if (s.desu.included) reforms.push(desuToReform(entityById['org-desu']!.payroll!, s.desu))
  return reforms
}

/** Spočítá scénář v jedné sadě předpokladů; bez druhého parametru v té, kterou má uživatel zvolenou. */
export function computeScenario(s: Scenario, variant: Variant = s.variant): ScenarioResult {
  return calculateScenario({
    variant,
    reforms: effectiveReforms(s),
    disposals: s.disposals,
    properties: s.propertyValues,
    nodes: budgetNodes,
  })
}

/** Spočítá nízký, střední i vysoký scénář najednou. */
export function computeAllVariants(s: Scenario): Record<Variant, ScenarioResult> {
  return forEachVariant((v) => computeScenario(s, v))
}
