// Karta jedné rozpočtové kapitoly na stránce „Úřady a výdaje“ včetně jejích dotačních programů.
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { entityById, type Entity } from '../data/index.ts'
import { ACTION_LABEL, type Reform, type ReformAction } from '../engine/types.ts'
import { formatInt, formatKc, formatKcExact, formatPct } from '../lib/format.ts'
import { useStore } from '../state/store.tsx'
import { CATEGORY, CriteriaEditor, ScoreBar, useAssessment } from './Priority.tsx'
import { ReformEditor } from './ReformEditor.tsx'
import { Badge, Button, Callout, Card, Help, KindBadge, Money, Segmented, SourceLink, cx } from './ui.tsx'

/** Akce nabízené u instituce a u dotačního programu. */
const INSTITUTION_ACTIONS: (ReformAction | 'keep')[] = ['keep', 'automate', 'merge', 'abolish']
const PROGRAMME_ACTIONS: (ReformAction | 'keep')[] = ['keep', 'reduce-programme', 'end-programme']

/** Jednořádkový výsledek reformy v aktivním scénáři. */
function ReformResultLine({ reform }: { reform: Reform }) {
  const { current } = useStore()
  const res = current.reforms.find((r) => r.reformId === reform.id)
  if (!res) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-bg/50 px-2.5 py-1.5 text-xs">
      <span className="text-muted">Roční úspora</span>
      <Money v={res.netAnnual} sign className="font-semibold" />
      <span className="text-muted">Jednorázově</span>
      <Money v={-res.oneOffCosts} />
      {!res.complete && <span className="text-warn">vyčíslená část · neznámé: {res.unknownFields.length}</span>}
      {res.complete && res.netAnnual === 0 && res.oneOffCosts === 0 && <span className="text-muted">zatím bez vyčíslení</span>}
    </div>
  )
}

/** Dotační program v detailu kapitoly s vlastní akcí a předpoklady. */
function ProgrammeRow({ e }: { e: Entity }) {
  const { scenario, setAction } = useStore()
  const reform = scenario.reforms.find((r) => r.targetId === e.id) as Reform | undefined
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-xl border border-line bg-bg/40 p-2.5" data-testid={`programme-${e.code}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium">
            <span className="mr-1.5 font-mono text-xs text-muted">{e.code}</span>
            {e.name}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="num text-ink" title={formatKcExact(e.amount)}>
              {formatKc(e.amount)}
            </span>
            <KindBadge k="fact" />
            <span>čerpání 2025 · již zahrnuto ve výdajích kapitoly</span>
            <SourceLink href={e.sources[0]!.url}>zdroj</SourceLink>
          </div>
        </div>
        <Segmented
          size="sm"
          label={`Reformní akce pro program ${e.code}`}
          value={(reform?.action ?? 'keep') as ReformAction | 'keep'}
          onChange={(v) => {
            setAction(e.id, v)
            if (v !== 'keep') setOpen(true)
          }}
          options={PROGRAMME_ACTIONS.map((a) => ({ value: a, label: ACTION_LABEL[a] }))}
        />
      </div>
      {reform && (
        <div className="mt-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <ReformResultLine reform={reform} />
            <Button variant="subtle" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-xs">
              <SlidersHorizontal size={13} /> {open ? 'Skrýt předpoklady' : 'Upravit předpoklady'}
            </Button>
          </div>
          {open && <ReformEditor reform={reform} />}
        </div>
      )}
    </div>
  )
}

/** Skutečné výdaje a platy kapitoly za rok 2025 a jejich poměr. */
function InstitutionNumbers({ e }: { e: Entity }) {
  const payrollShare = e.payroll !== null && e.amount ? e.payroll / e.amount : null
  return (
    <>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <dt className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted">
            Výdaje kapitoly 2025 <Help text="Skutečné výdaje celé rozpočtové kapitoly (tab. 7 SZÚ), nikoliv vlastní administrativní výdaje úřadu." />
          </dt>
          <dd className="num mt-0.5 text-xl font-bold text-ink" title={formatKcExact(e.amount)}>
            {formatKc(e.amount)}
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted">
            Platy a OPPP <Help text="Platy a ostatní platby za provedenou práci v organizačních složkách státu (tab. 11). Bez odvodů zaměstnavatele a bez příspěvkových organizací." />
          </dt>
          <dd className="num mt-0.5 text-xl font-bold text-info" title={formatKcExact(e.payroll)}>
            {formatKc(e.payroll)}
          </dd>
        </div>
      </dl>
      {payrollShare !== null && (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-bg" aria-hidden>
            <div className="h-full bg-info" style={{ width: `${Math.max(0.5, payrollShare * 100)}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted">
            <span>
              platy = {formatPct(payrollShare)} výdajů · {formatInt(e.employees)} zaměstnanců OSS
            </span>
            <span className="inline-flex items-center gap-1">
              <KindBadge k="fact" />
            </span>
          </div>
        </div>
      )}
    </>
  )
}

/** Rozbalená část karty: vlevo popis, omezení a zdroje, vpravo editor reformy a programy kapitoly. */
function InstitutionDetail({ e }: { e: Entity }) {
  const { scenario } = useStore()
  const { a } = useAssessment(e.id)
  const reform = scenario.reforms.find((r) => r.targetId === e.id) as Reform | undefined
  const children = e.children.map((id) => entityById[id]!).filter((c) => c.kind === 'programme')
  return (
    <div className="mt-4 grid gap-4 border-t border-line pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <div className="space-y-4 text-sm">
        <div>
          <h4 className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Hlavní agendy <KindBadge k="assumption" />
          </h4>
          <p className="text-slate-300">{e.agendas}</p>
          <p className="mt-1 text-[11px] text-slate-500">Redakční shrnutí, ověřte proti statutu.</p>
        </div>
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Priorita a její zdůvodnění</h4>
          <p className="text-slate-300">{a?.categoryReason}</p>
        </div>
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Právní a provozní omezení</h4>
          <p className="text-slate-300">{e.legalConstraints}</p>
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Hodnocení kritérií (0–5) <KindBadge k="political" />
          </h4>
          <CriteriaEditor entityId={e.id} />
        </div>
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Zdroje</h4>
          <ul className="space-y-1 text-xs">
            {e.sources.map((s) => (
              <li key={s.url}>
                <SourceLink href={s.url}>{s.label}</SourceLink>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">
            Rozdíl mezi výdaji kapitoly a platy nejsou „provozní výdaje úřadu“ — zahrnuje transfery, investice, dotace a další kategorie.
          </p>
        </div>
      </div>
      <div className="space-y-4">
        {reform ? (
          <div>
            <h4 className="mb-2 text-sm font-semibold">Reformní návrh: {ACTION_LABEL[reform.action]}</h4>
            <ReformEditor reform={reform} />
          </div>
        ) : (
          <Callout tone="info" title="Položka je ponechána">
            Zvolte akci (Automatizovat, Sloučit, Zrušit). Volba sama nevytváří úsporu — úspora vznikne až zadáním konkrétních předpokladů. Zrušení instituce
            neznamená automaticky ukončení jejích programů.
          </Callout>
        )}
        {children.length > 0 && (
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              Dotační programy kapitoly <Badge>modelují se samostatně</Badge>
            </h4>
            <div className="space-y-2">
              {children.map((c) => (
                <ProgrammeRow key={c.id} e={c} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Karta kapitoly: čísla, skóre a volba akce. Rozbalená zabere celou šířku mřížky. */
export function InstitutionCard({ e, expanded, onToggle }: { e: Entity; expanded: boolean; onToggle: () => void }) {
  const { scenario, setAction } = useStore()
  const { a } = useAssessment(e.id)
  const reform = scenario.reforms.find((r) => r.targetId === e.id) as Reform | undefined
  const cat = CATEGORY[a?.category ?? 'nehodnoceno']
  const childReforms = scenario.reforms.filter((r) => e.children.includes(r.targetId)).length

  return (
    <Card className={cx('flex flex-col p-4 transition-shadow', expanded && 'md:col-span-2 xl:col-span-3 ring-1 ring-info/30')} data-testid={`card-${e.code}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge className="font-mono">kap. {e.code}</Badge>
            <span className={cx('rounded-full border px-2 py-0.5 text-[11px] font-medium', cat.cls)} title={a?.categoryReason}>
              {cat.label}
            </span>
            {e.protectedFunction && <Badge className="border-danger/30 text-danger">chráněno</Badge>}
          </div>
          <h3 className="mt-1.5 text-base font-semibold leading-snug">{e.name}</h3>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={expanded ? `Sbalit detail: ${e.name}` : `Rozbalit detail: ${e.name}`}
          className="rounded-lg border border-line p-1.5 text-muted hover:text-ink"
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      <InstitutionNumbers e={e} />

      <div className="mt-3">
        <ScoreBar entityId={e.id} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Segmented
          label={`Reformní akce: ${e.name}`}
          value={(reform?.action ?? 'keep') as ReformAction | 'keep'}
          onChange={(v) => {
            setAction(e.id, v)
            // Po volbě akce je potřeba zadat předpoklady, proto se karta rovnou rozbalí.
            if (v !== 'keep' && !expanded) onToggle()
          }}
          options={INSTITUTION_ACTIONS.map((x) => ({
            value: x,
            label: ACTION_LABEL[x],
            tone: x === 'abolish' ? 'text-danger' : x === 'keep' ? undefined : 'text-primary',
          }))}
        />
        {childReforms > 0 && <Badge>{childReforms} program(y) upraveny</Badge>}
      </div>
      {reform && (
        <div className="mt-2">
          <ReformResultLine reform={reform} />
        </div>
      )}

      {expanded && (
        <InstitutionDetail e={e} />
      )}
    </Card>
  )
}
