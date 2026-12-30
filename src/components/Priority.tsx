// Priorita přezkumu instituce: kategorie, skóre, známky kritérií a jejich váhy.
// Jde o politické hodnocení, nikoliv audit; výpočet skóre je v engine/ranking.ts.
import { Scale } from 'lucide-react'
import { political } from '../data/index.ts'
import { CRITERIA, scoreRange } from '../engine/ranking.ts'
import { formatPct } from '../lib/format.ts'
import type { CriterionKey, PriorityCategory } from '../schemas/data.ts'
import { useStore } from '../state/store.tsx'
import { Card, Help, KindBadge } from './ui.tsx'

/** Název a barva kategorie priority. Pořadí určuje pořadí ve filtru. */
export const CATEGORY: Record<PriorityCategory, { label: string; cls: string }> = {
  vysoka: { label: 'Vysoká priorita přezkumu', cls: 'border-primary/40 bg-primary/10 text-primary' },
  stredni: { label: 'Střední priorita', cls: 'border-info/40 bg-info/10 text-info' },
  opatrna: { label: 'Opatrná priorita', cls: 'border-warn/40 bg-warn/10 text-warn' },
  chranena: { label: 'Chráněná funkce', cls: 'border-danger/40 bg-danger/10 text-danger' },
  nehodnoceno: { label: 'Nehodnoceno', cls: 'border-line bg-elevated text-muted' },
}

/** Hodnocení instituce podle zvoleného profilu, doplněné o změny uživatele. */
export function useAssessment(entityId: string) {
  const { scenario } = useStore()
  const profile = political.profiles.find((p) => p.id === scenario.profileId)!
  const a = profile.assessments[entityId]
  const overrides = scenario.scoreOverrides[entityId] ?? {}
  const scores = Object.fromEntries(
    // Přepsané hodnocení může být i null („neznámé“), proto nestačí ??.
    CRITERIA.map((k) => [k, k in overrides ? overrides[k]! : (a?.scores[k] ?? null)]),
  ) as Record<CriterionKey, number | null>
  const range = scoreRange(scenario.weights as Record<CriterionKey, number>, scores)
  return { a, scores, range, overridden: (k: CriterionKey) => k in overrides }
}

/** Skóre 0–100 s pruhem. Světlá část pruhu je nejistota kvůli neznámým kritériím. */
export function ScoreBar({ entityId }: { entityId: string }) {
  const { range } = useAssessment(entityId)
  if (!range.defined) return <span className="text-xs text-muted">Skóre není definované (součet vah je 0).</span>
  const lo = range.low ?? 0
  const hi = range.high ?? 0
  return (
    <div className="space-y-1" title="Skóre priority přezkumu 0–100; interval odráží neznámá kritéria.">
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          Skóre priority <KindBadge k="political" />
        </span>
        <span className="num text-ink">
          {range.point !== null ? range.point.toLocaleString('cs-CZ') : `${lo.toLocaleString('cs-CZ')}–${hi.toLocaleString('cs-CZ')}`}
          <span className="text-muted"> / 100 · pokrytí {formatPct(range.coverage, 0)}</span>
        </span>
      </div>
      <div className="relative h-1.5 rounded-full bg-bg">
        <div className="absolute inset-y-0 rounded-full bg-primary/30" style={{ left: `${lo}%`, width: `${Math.max(1, hi - lo)}%` }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${lo}%` }} />
      </div>
    </div>
  )
}

/** Známky 0–5 jednotlivých kritérií, které může uživatel změnit. */
export function CriteriaEditor({ entityId }: { entityId: string }) {
  const { setScore } = useStore()
  const { a, scores, overridden } = useAssessment(entityId)
  return (
    <div className="space-y-1.5">
      {political.criteria.map((c) => (
        <div key={c.key} className="grid grid-cols-[1fr_auto] items-start gap-2 text-xs">
          <div>
            <div className="flex items-center gap-1 text-slate-300">
              {c.label} <Help text={c.help} />
              {overridden(c.key) && <span className="text-info">(upraveno)</span>}
            </div>
            <div className="text-muted">{a?.explanations[c.key]}</div>
          </div>
          <select
            aria-label={`Hodnocení: ${c.label}`}
            value={scores[c.key] === null ? '' : String(scores[c.key])}
            onChange={(e) => setScore(entityId, c.key, e.target.value === '' ? null : Number(e.target.value))}
            className="rounded-md border border-line bg-bg px-1.5 py-1 text-xs"
          >
            <option value="">neznámé</option>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  )
}

/** Posuvníky vah, kterými uživatel určí, na čem mu při řazení záleží. */
export function WeightsPanel() {
  const { scenario, update } = useStore()
  const total = CRITERIA.reduce((a, k) => a + (scenario.weights[k] ?? 0), 0)
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <Scale size={16} className="text-primary" /> Váhy kritérií priority <KindBadge k="political" />
        </h3>
        <span className="text-xs text-muted">Součet {total} — váhy se normalizují podle aktuálního součtu.</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {political.criteria.map((c) => (
          <label key={c.key} className="text-xs">
            <span className="flex items-center gap-1 text-slate-300">
              {c.label} <Help text={c.help} />
            </span>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={50}
                value={scenario.weights[c.key] ?? 0}
                onChange={(e) => update((s) => ({ ...s, weights: { ...s.weights, [c.key]: Number(e.target.value) } }))}
                className="w-full accent-emerald-500"
                aria-label={`Váha: ${c.label}`}
              />
              <span className="num w-10 text-right text-ink">{total ? formatPct((scenario.weights[c.key] ?? 0) / total, 0) : '—'}</span>
            </div>
          </label>
        ))}
      </div>
      {total === 0 && <p className="mt-2 text-xs text-warn">Součet vah je nulový — skóre není definované.</p>}
    </Card>
  )
}
