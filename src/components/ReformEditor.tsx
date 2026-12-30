// Tabulka předpokladů reformy. Zobrazuje se u rozbalené instituce i programu.
import { ChevronDown, ChevronRight, Copy, Eraser, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { budgetNodes, entityById } from '../data/index.ts'
import { calculateReform } from '../engine/calculate.ts'
import {
  GROUP_LABEL,
  PARAM_DEFS,
  VARIANTS,
  VARIANT_LABEL,
  forEachVariant,
  type ParamGroup,
  type ParamKey,
  type Reform,
  type Variant,
} from '../engine/types.ts'
import { withFirstYearShare, withParamValue, withUnknownAsZero, withVariantCopiedToAll } from '../state/changes.ts'
import { useStore } from '../state/store.tsx'
import { MilInput, PctInput } from './inputs.tsx'
import { Button, Help, KindBadge, Money, cx } from './ui.tsx'

/** Pořadí skupin položek v tabulce. */
const GROUPS: ParamGroup[] = ['removed', 'added', 'revenue', 'oneOff']

/** Tlačítka nad tabulkou: předvyplnění podílem skutečných výdajů, kopírování a odebrání návrhu. */
function QuickActions({ reform }: { reform: Reform }) {
  const { scenario, updateReform, removeReform } = useStore()
  const active = scenario.variant
  const entity = entityById[reform.targetId]

  /** Vyplní položku podílem skutečné částky roku 2025, jen v aktivním scénáři. */
  const prefill = (key: ParamKey, actual2025: number | null, share: number) => {
    if (actual2025 === null) return
    updateReform(reform.id, (r) => withParamValue(r, active, key, Math.round(actual2025 * share)))
  }

  return (
    <div className="pres-hide flex flex-wrap gap-2">
      {entity?.kind === 'programme' && (
        <>
          <span className="self-center text-xs text-muted">Předvyplnit dotace ({VARIANT_LABEL[active].toLowerCase()}):</span>
          {[0.25, 0.5, 1].map((p) => (
            <Button key={p} onClick={() => prefill('subsidies', entity.amount, p)} className="text-xs">
              {p * 100} % čerpání 2025
            </Button>
          ))}
        </>
      )}
      {entity?.payroll != null && entity.kind !== 'programme' && (
        <>
          <span className="self-center text-xs text-muted">Předvyplnit zaniklé platy ({VARIANT_LABEL[active].toLowerCase()}):</span>
          {[0.1, 0.25, 0.5, 1].map((p) => (
            <Button key={p} onClick={() => prefill('payroll', entity.payroll, p)} className="text-xs">
              {p * 100} % platů 2025
            </Button>
          ))}
        </>
      )}
      <Button onClick={() => updateReform(reform.id, (r) => withVariantCopiedToAll(r, active))} className="text-xs" title="Zkopíruje hodnoty aktivního scénáře do všech tří">
        <Copy size={13} /> Aktivní → všechny scénáře
      </Button>
      <Button onClick={() => updateReform(reform.id, withUnknownAsZero)} className="text-xs" title="Výslovně označí neznámé položky jako nerelevantní (0 Kč)">
        <Eraser size={13} /> Neznámé → 0 (nerelevantní)
      </Button>
      <Button variant="danger" onClick={() => removeReform(reform.id)} className="text-xs">
        <Trash2 size={13} /> Odebrat návrh
      </Button>
    </div>
  )
}

/** Editor předpokladů jedné reformy: všechny částky ve třech scénářích a průběžný výsledek. */
export function ReformEditor({ reform }: { reform: Reform }) {
  const { scenario, updateReform } = useStore()
  // Méně používané výpadky příjmů jsou na začátku sbalené.
  const [open, setOpen] = useState<Record<ParamGroup, boolean>>({ removed: true, added: true, revenue: false, oneOff: true })
  const active = scenario.variant
  const entity = entityById[reform.targetId]
  const node = budgetNodes[reform.targetId]

  const setValue = (v: Variant, key: ParamKey, value: number | null) => updateReform(reform.id, (r) => withParamValue(r, v, key, value))
  const setShare = (v: Variant, key: 'firstYearRecurringShare' | 'firstYearOneOffShare', share: number) =>
    updateReform(reform.id, (r) => withFirstYearShare(r, v, key, share))

  // Editor ukazuje výsledky všech tří scénářů vedle sebe, proto je počítá sám.
  const results = forEachVariant((v) => calculateReform(reform, v, node))

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <KindBadge k="assumption" />
        <span className="text-xs text-muted">
          Hodnoty v <strong>mil. Kč</strong> za rok. Prázdné pole = <em>neznámé</em> (nenahrazuje se nulou). Upravujete všechny tři scénáře; aktivní je zvýrazněn.
        </span>
      </div>
      <QuickActions reform={reform} />

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[520px] border-collapse">
          <thead>
            <tr className="bg-elevated/60 text-xs text-muted">
              <th className="px-2 py-1.5 text-left font-medium">Položka</th>
              {VARIANTS.map((v) => (
                <th key={v} className={cx('w-28 px-2 py-1.5 text-right font-medium', v === active && 'text-primary')}>
                  {VARIANT_LABEL[v]}
                </th>
              ))}
            </tr>
          </thead>
          {GROUPS.map((g) => (
            <tbody key={g}>
              <tr className="border-t border-line">
                <td colSpan={4} className="px-1 py-1">
                  <button
                    type="button"
                    className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted hover:text-ink"
                    aria-expanded={open[g]}
                    onClick={() => setOpen((o) => ({ ...o, [g]: !o[g] }))}
                  >
                    {open[g] ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {GROUP_LABEL[g]}
                  </button>
                </td>
              </tr>
              {open[g] &&
                PARAM_DEFS.filter((d) => d.group === g).map((d) => (
                  <tr key={d.key} className="border-t border-line/50">
                    <td className="px-2 py-1 text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        {d.label} {d.help && <Help text={d.help} />}
                      </span>
                    </td>
                    {VARIANTS.map((v) => (
                      <td key={v} className={cx('px-1 py-0.5', v === active && 'bg-primary/5')}>
                        <MilInput
                          label={`${d.label}, ${VARIANT_LABEL[v]} scénář`}
                          value={reform.params[v].values[d.key]}
                          onCommit={(x) => setValue(v, d.key, x)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          ))}
          <tbody>
            <tr className="border-t border-line">
              <td className="px-2 py-1 text-slate-300">
                <span className="inline-flex items-center gap-1">
                  Realizace roční úspory v 1. roce (%) <Help text="Jaká část ustálené čisté roční úspory se projeví už v prvním roce." />
                </span>
              </td>
              {VARIANTS.map((v) => (
                <td key={v} className={cx('px-1 py-0.5', v === active && 'bg-primary/5')}>
                  <PctInput label={`Realizace v 1. roce, ${VARIANT_LABEL[v]}`} value={reform.params[v].firstYearRecurringShare} onChange={(x) => setShare(v, 'firstYearRecurringShare', x)} />
                </td>
              ))}
            </tr>
            <tr className="border-t border-line/50">
              <td className="px-2 py-1 text-slate-300">Jednorázové náklady vzniklé v 1. roce (%)</td>
              {VARIANTS.map((v) => (
                <td key={v} className={cx('px-1 py-0.5', v === active && 'bg-primary/5')}>
                  <PctInput label={`Jednorázové náklady v 1. roce, ${VARIANT_LABEL[v]}`} value={reform.params[v].firstYearOneOffShare} onChange={(x) => setShare(v, 'firstYearOneOffShare', x)} />
                </td>
              ))}
            </tr>
          </tbody>
          <tfoot>
            {(
              [
                ['Čistá roční úspora', 'netAnnual'],
                ['Jednorázové náklady', 'oneOffCosts'],
                ['Výsledek 1. roku', 'firstYear'],
              ] as const
            ).map(([label, key]) => (
              <tr key={key} className="border-t border-line bg-elevated/40 font-semibold">
                <td className="px-2 py-1.5">
                  <span className="inline-flex items-center gap-2">
                    {label} <KindBadge k="calc" />
                  </span>
                </td>
                {VARIANTS.map((v) => (
                  <td key={v} className={cx('px-2 py-1.5 text-right', v === active && 'bg-primary/10')}>
                    <Money v={key === 'oneOffCosts' ? -results[v][key] : results[v][key]} />
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-line/50 text-xs">
              <td className="px-2 py-1 text-muted">Úplnost</td>
              {VARIANTS.map((v) => (
                <td key={v} className="px-2 py-1 text-right">
                  {results[v].complete ? (
                    <span className="text-primary">úplný</span>
                  ) : (
                    <span className="text-warn" title={results[v].unknownFields.join(', ')}>
                      neznámé: {results[v].unknownFields.length}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <label className="block">
        <span className="mb-1 flex items-center gap-1 text-xs font-medium text-muted">
          Zachování, převod agendy nebo potřebná legislativní změna
          {entity?.legallyMandatory && <span className="text-warn">(povinné u zákonné agendy)</span>}
        </span>
        <textarea
          value={reform.legalPlan}
          onChange={(e) => updateReform(reform.id, (r) => ({ ...r, legalPlan: e.target.value }))}
          rows={2}
          placeholder="Např. novela zákona …, převod působnosti na …, zachování služby …"
          className="w-full rounded-lg border border-line bg-bg/70 p-2 text-sm outline-none focus:border-info"
        />
      </label>
      {reform.note && <p className="text-xs text-muted">Poznámka k předpokladům: {reform.note}</p>}
    </div>
  )
}
