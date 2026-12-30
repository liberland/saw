// Čtyři hlavní čísla scénáře a informace, zda jsou úplná.
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useStore } from '../state/store.tsx'
import { formatKc, formatKcExact } from '../lib/format.ts'
import { Help, KindBadge, cx } from './ui.tsx'

/** Dlaždice s jedním číslem. `negativeIsCost` = záporné číslo je náklad, ne ztráta, a má jinou barvu. */
function Kpi({
  label,
  value,
  help,
  testId,
  negativeIsCost,
}: {
  label: string
  value: number
  help: string
  testId: string
  negativeIsCost?: boolean
}) {
  const neg = value < 0
  return (
    <div className="bg-bg p-3 sm:p-5">
      <div className="flex items-start gap-1.5 text-[11px] font-medium uppercase leading-tight tracking-wide text-muted sm:text-xs">
        {label} <Help text={help} />
      </div>
      <div
        data-testid={testId}
        title={formatKcExact(value)}
        className={cx(
          'num mt-3 text-lg font-medium leading-none sm:text-3xl',
          neg ? (negativeIsCost ? 'text-warn' : 'text-danger') : value > 0 ? 'text-ink' : 'text-muted',
        )}
      >
        {formatKc(value, { sign: !negativeIsCost })}
      </div>
    </div>
  )
}

/** Lišta zobrazená nad každou stránkou. Neúplný výsledek vždy doplní počet neznámých hodnot. */
export function KpiBar() {
  const { current } = useStore()
  const t = current.totals
  return (
    <div>
      {/* Linky mezi dlaždicemi jsou mezery, kterými prosvítá podklad. */}
      <div className="grid grid-cols-2 gap-px border border-line bg-line xl:grid-cols-4">
        <Kpi
          testId="kpi-annual"
          label="Čistá roční úspora"
          value={t.netAnnual}
          help="Ustálená roční úspora: odstraněné opakované výdaje − nové opakované výdaje − výpadky příjmů − vyloučené překryvy (+ opakované efekty prodaných budov)."
        />
        <Kpi
          testId="kpi-first-year"
          label="Čistý přínos v 1. roce"
          value={t.firstYear}
          help="Realizovaná část roční úspory − jednorázové náklady vzniklé v 1. roce + čistý výnos z prodeje majetku realizovaného v 1. roce."
        />
        <Kpi
          testId="kpi-one-off"
          label="Jednorázové náklady transformace"
          value={-t.oneOffCosts}
          negativeIsCost
          help="Odstupné, vývoj, migrace, integrace, školení, reorganizace, stěhování, právní náklady, sankce a existující závazky."
        />
        <Kpi
          testId="kpi-property"
          label="Jednorázový čistý výnos z nemovitostí"
          value={t.oneOffIncome}
          help="Tržní hodnota − náklady prodeje − vyklizení a stěhování. Nikdy se nepočítá jako trvalá roční úspora."
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {t.complete ? (
          <span className="inline-flex items-center gap-1 text-good" data-testid="completeness">
            <CheckCircle2 size={14} /> {t.reformCount === 0 && current.properties.length === 0 ? 'Výchozí stav: všechny výdaje ponechány, nulová změna.' : 'Všechny vstupy vyčísleny.'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-warn" data-testid="completeness">
            <AlertTriangle size={14} /> Vyčíslená část výsledku — neznámé hodnoty: {t.unknownCount}. Nejde o úplný čistý přínos.
          </span>
        )}
        <KindBadge k="calc" />
        {t.dedupExcluded > 0 && (
          <span className="text-warn">Vyloučeno kvůli možnému dvojímu započtení: {formatKc(t.dedupExcluded)}</span>
        )}
      </div>
    </div>
  )
}
