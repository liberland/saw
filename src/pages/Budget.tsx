// Stránka „Úřady a výdaje“: vzorek rozpočtu, rychlý start, karty kapitol a přehled scénáře.
import { ArrowRightLeft, FlaskConical, Info, Play, Search, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DesuCard } from '../components/DesuCard.tsx'
import { InstitutionCard } from '../components/InstitutionCard.tsx'
import { CATEGORY, WeightsPanel } from '../components/Priority.tsx'
import { ScenarioSummary } from '../components/ScenarioSummary.tsx'
import { Button, Card, KindBadge, Segmented, SectionTitle, SourceLink } from '../components/ui.tsx'
import { contextValue, political, sampleTotals } from '../data/index.ts'
import { demoScenario, syntheticScenario } from '../engine/scenarios.ts'
import { listChapters, profileOf, savingsByChapter, type SortKey } from '../lib/chapterList.ts'
import { formatInt, formatKc, formatPct } from '../lib/format.ts'
import type { PriorityCategory } from '../schemas/data.ts'
import { useStore } from '../state/store.tsx'

/** Tři dlaždice se skutečnými čísly: jak velký vzorek je a do jakého celku patří. */
function SampleFacts() {
  const saldo = contextValue('ctx-saldo-2025')
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Card className="p-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
          Ověřený vzorek <KindBadge k="fact" />
        </div>
        <div className="num mt-1 text-xl font-medium">{sampleTotals.chapters} kapitol</div>
        <div className="text-sm text-muted">
          {formatKc(sampleTotals.expenditure)} = {formatPct(sampleTotals.expenditure / sampleTotals.stateExpenditure)} výdajů státního rozpočtu 2025 (
          {formatKc(sampleTotals.stateExpenditure)}). Nejde o úplný rozpočet ČR.
        </div>
      </Card>
      <Card className="p-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
          Platy a OPPP ve vzorku <KindBadge k="fact" />
        </div>
        <div className="num mt-1 text-xl font-medium text-info">{formatKc(sampleTotals.payroll)}</div>
        <div className="text-sm text-muted">{formatInt(sampleTotals.employees)} zaměstnanců organizačních složek státu (tab. 10, 11).</div>
      </Card>
      <Card className="p-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
          Saldo státního rozpočtu 2025 — kontext <KindBadge k="fact" />
        </div>
        <div className="num mt-1 text-xl font-medium text-danger">{formatKc(saldo.amount)}</div>
        <div className="text-sm text-muted">
          Historický údaj (tab. 1). Výsledky vzorku nejsou prognózou budoucího salda. <SourceLink href={saldo.source.url}>zdroj</SourceLink>
        </div>
      </Card>
    </div>
  )
}

/** Tlačítka, která načtou předpřipravený scénář. Zvolený scénář předpokladů (nízký až vysoký) zůstane. */
function QuickStart() {
  const { scenario, setScenario } = useStore()
  return (
    <Card className="pres-hide flex flex-wrap items-center gap-3 p-3">
      <span className="flex items-center gap-2 text-sm font-medium">
        <Play size={16} className="text-muted" /> Rychlý start:
      </span>
      <Button variant="primary" data-testid="load-demo" onClick={() => setScenario({ ...demoScenario(), variant: scenario.variant })}>
        Načíst demonstrační scénář (NSA + festivaly + budova)
      </Button>
      <Button onClick={() => setScenario({ ...syntheticScenario(), variant: scenario.variant })}>
        <FlaskConical size={15} /> Syntetický testovací model
      </Button>
      <span className="text-xs text-muted">
        Demonstrační scénář = skutečné položky 2025 + <strong className="text-warn">hypotetické</strong> reformní parametry.
      </span>
    </Card>
  )
}

export default function Budget() {
  const { scenario, update, current } = useStore()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<'all' | PriorityCategory>('all')
  const [sort, setSort] = useState<SortKey>('expenditure')
  // Rozbalená může být jen jedna karta.
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showWeights, setShowWeights] = useState(false)

  const list = useMemo(
    () => listChapters({ query: q, category: cat, sort }, scenario, savingsByChapter(scenario.reforms, current.reforms)),
    [q, cat, sort, scenario, current.reforms],
  )

  return (
    <div className="space-y-6">
      <SampleFacts />
      <QuickStart />
      <DesuCard />

      <section aria-label="Instituce a kapitoly">
        <SectionTitle
          icon={<ArrowRightLeft size={18} className="text-muted" />}
          sub="Karty zobrazují skutečné výdaje kapitol a platy za rok 2025. Volba akce nevytváří úsporu automaticky — vyčíslí se teprve zadanými předpoklady."
        >
          Úřady a výdaje
        </SectionTitle>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1">
            <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Hledat instituci, kód nebo agendu…"
              aria-label="Hledat instituci"
              className="w-full rounded-lg border border-line bg-surface py-2 pl-8 pr-3 text-sm outline-none focus:border-info"
            />
          </label>
          <select aria-label="Filtrovat podle priority" value={cat} onChange={(e) => setCat(e.target.value as typeof cat)} className="rounded-lg border border-line bg-surface px-2 py-2 text-sm">
            <option value="all">Všechny priority</option>
            {(Object.keys(CATEGORY) as PriorityCategory[]).map((k) => (
              <option key={k} value={k}>
                {CATEGORY[k].label}
              </option>
            ))}
          </select>
          <select aria-label="Řadit" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="rounded-lg border border-line bg-surface px-2 py-2 text-sm">
            <option value="expenditure">Řadit: výdaje</option>
            <option value="priority">Řadit: priorita</option>
            <option value="savings">Řadit: vyčíslená úspora</option>
            <option value="code">Řadit: kód kapitoly</option>
          </select>
          <Segmented
            label="Politický profil"
            value={scenario.profileId}
            onChange={(v) => update((s) => ({ ...s, profileId: v, scoreOverrides: {} }))}
            options={political.profiles.map((p) => ({ value: p.id as 'stihly-stat' | 'neutralni', label: p.name, title: p.description }))}
          />
          <Button variant="subtle" onClick={() => setShowWeights((x) => !x)} aria-expanded={showWeights}>
            <SlidersHorizontal size={15} /> Váhy
          </Button>
        </div>
        <p className="mb-3 flex items-start gap-1.5 text-xs text-muted">
          <Info size={14} className="mt-0.5 shrink-0" /> {profileOf(scenario).description}
        </p>
        {showWeights && (
          <div className="mb-4">
            <WeightsPanel />
          </div>
        )}
        <div className="grid gap-3 *:min-w-0 md:grid-cols-2 xl:grid-cols-3">
          {list.map((e) => (
            <InstitutionCard key={e.id} e={e} expanded={expanded === e.id} onToggle={() => setExpanded((x) => (x === e.id ? null : e.id))} />
          ))}
        </div>
        {list.length === 0 && <p className="text-sm text-muted">Žádná instituce neodpovídá filtru.</p>}
      </section>

      <ScenarioSummary />
    </div>
  )
}
