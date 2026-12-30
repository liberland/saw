// Úpravy scénáře jako čisté funkce: dostanou scénář (nebo reformu) a vrátí změněnou kopii.
// React o změně ví jen díky nové kopii, proto se předaný objekt nikdy nemění přímo.
import { entityById } from '../data/index.ts'
import { emptyParams } from '../engine/calculate.ts'
import {
  ACTION_LABEL,
  forEachVariant,
  type ParamKey,
  type Reform,
  type ReformAction,
  type ReformParams,
  type Variant,
} from '../engine/types.ts'
import type { CriterionKey } from '../schemas/data.ts'
import type { Scenario } from '../schemas/scenario.ts'

// --- Změny celého scénáře ---

/** Nová reforma od uživatele. Všechny částky jsou neznámé: volba akce sama úsporu nevytváří. */
export function newReform(entityId: string, action: ReformAction): Reform {
  const entity = entityById[entityId]
  return {
    id: `r-${entityId}`,
    targetId: entityId,
    action,
    origin: 'user',
    label: `${entity?.shortName ?? entityId}: ${ACTION_LABEL[action].toLowerCase()}`,
    legalPlan: '',
    note: '',
    params: forEachVariant(emptyParams),
  }
}

/**
 * Zvolí akci pro položku rozpočtu; „keep“ (ponechat) její reformu odstraní.
 * Při změně akce zůstanou vyplněné předpoklady zachované. Název se přepíše jen u reforem
 * založených uživatelem, reformy z předpřipravených scénářů si nechají svůj.
 */
export function withAction(s: Scenario, entityId: string, action: ReformAction | 'keep'): Scenario {
  const others = s.reforms.filter((r) => r.targetId !== entityId)
  if (action === 'keep') return { ...s, reforms: others }

  const existing = s.reforms.find((r) => r.targetId === entityId)
  const created = newReform(entityId, action)
  if (!existing) return { ...s, reforms: [...others, created] }

  const label = existing.origin === 'user' ? created.label : existing.label
  return { ...s, reforms: [...others, { ...existing, action, label }] }
}

/** Změní hodnocení kritéria. null = „neznámé“, undefined = vrátit hodnotu z politického profilu. */
export function withScore(s: Scenario, entityId: string, key: CriterionKey, score: number | null | undefined): Scenario {
  const overrides = { ...s.scoreOverrides[entityId] }
  if (score === undefined) delete overrides[key]
  else overrides[key] = score
  return { ...s, scoreOverrides: { ...s.scoreOverrides, [entityId]: overrides } }
}

/** Zařadí budovu do prodeje, nebo ji vyřadí. Už zařazená budova se nepřidá podruhé. */
export function withDisposal(s: Scenario, propertyId: string, selected: boolean): Scenario {
  if (!selected) return { ...s, disposals: s.disposals.filter((d) => d.propertyId !== propertyId) }
  if (s.disposals.some((d) => d.propertyId === propertyId)) return s
  const disposal = { id: `prodej-${propertyId}`, propertyId, proposal: 'Modul Nemovitosti státu', realizedFirstYear: true }
  return { ...s, disposals: [...s.disposals, disposal] }
}

// --- Změny předpokladů jedné reformy ---

/** Změní předpoklady v jediném scénáři. */
const withParams = (r: Reform, variant: Variant, change: Partial<ReformParams>): Reform => ({
  ...r,
  params: { ...r.params, [variant]: { ...r.params[variant], ...change } },
})

/** Nastaví jednu částku v jednom scénáři; null = neznámá hodnota. */
export function withParamValue(r: Reform, variant: Variant, key: ParamKey, value: number | null): Reform {
  return withParams(r, variant, { values: { ...r.params[variant].values, [key]: value } })
}

/** Nastaví podíl, který se projeví už v prvním roce (0–1). */
export function withFirstYearShare(
  r: Reform,
  variant: Variant,
  key: 'firstYearRecurringShare' | 'firstYearOneOffShare',
  share: number,
): Reform {
  return withParams(r, variant, { [key]: share })
}

/** Zkopíruje předpoklady jednoho scénáře do všech tří. Každý dostane vlastní kopii, aby šly dál měnit zvlášť. */
export function withVariantCopiedToAll(r: Reform, source: Variant): Reform {
  return { ...r, params: forEachVariant(() => structuredClone(r.params[source])) }
}

/** Nahradí všechny neznámé částky nulou — uživatel tím výslovně říká, že u této reformy nehrají roli. */
export function withUnknownAsZero(r: Reform): Reform {
  const zeroUnknown = (values: ReformParams['values']) =>
    Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? 0])) as ReformParams['values']
  return { ...r, params: forEachVariant((v) => ({ ...r.params[v], values: zeroUnknown(r.params[v].values) })) }
}
