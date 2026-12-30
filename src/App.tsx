// Rám aplikace: hlavička, navigace, souhrnné výsledky a zvolená stránka (schéma v README, krok 4).
import {
  Archive as ArchiveIcon,
  Axe,
  Bot,
  Building2,
  Database,
  Download,
  FileJson,
  Landmark,
  Maximize2,
  Minimize2,
  RotateCcw,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Callout, Segmented, cx } from './components/ui.tsx'
import { KpiBar } from './components/KpiBar.tsx'
import { exportScenarioCsv, exportScenarioJson, importScenarioJson } from './engine/io.ts'
import { defaultScenario } from './engine/scenarios.ts'
import { VARIANTS, VARIANT_LABEL, type Variant } from './engine/types.ts'
import { useStore } from './state/store.tsx'
import Budget from './pages/Budget.tsx'
import Automation from './pages/Automation.tsx'
import Properties from './pages/Properties.tsx'
import Archive from './pages/Archive.tsx'
import Methodology from './pages/Methodology.tsx'

/** Stránky v pořadí kláves 1–5. `id` je část adresy za #/. */
const PAGES = [
  { id: 'vydaje', label: 'Úřady a výdaje', icon: Landmark, C: Budget },
  { id: 'automatizace', label: 'AI a automatizace', icon: Bot, C: Automation },
  { id: 'nemovitosti', label: 'Nemovitosti státu', icon: Building2, C: Properties },
  { id: 'archiv', label: 'Stavební archiv', icon: ArchiveIcon, C: Archive },
  { id: 'metodika', label: 'Data a metodika', icon: Database, C: Methodology },
] as const
type PageId = (typeof PAGES)[number]['id']

/** Stránka podle adresy; neznámá adresa = první stránka. */
const pageFromHash = (): PageId => {
  const h = location.hash.replace(/^#\/?/, '')
  return (PAGES.find((p) => p.id === h)?.id ?? 'vydaje') as PageId
}

/** Nabídne text ke stažení jako soubor. */
function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Uvolnit až po chvíli, aby prohlížeč stihl stahování zahájit.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Oznámení po importu nebo obnovení scénáře. */
interface Message {
  tone: 'ok' | 'danger' | 'warn'
  text: string
}

/** Aktuální stránka. Řídí se adresou (#/…), takže funguje tlačítko Zpět i přímý odkaz. */
function usePage(): PageId {
  const [page, setPage] = useState<PageId>(pageFromHash)
  useEffect(() => {
    const onChange = () => {
      setPage(pageFromHash())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return page
}

/** Prezentační režim (větší písmo, skryté ovládání) a klávesy: 1–5 stránky, P zapnout/vypnout, Esc ukončit. */
function usePresentationMode() {
  const [presentation, setPresentation] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('presentation', presentation)
  }, [presentation])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Při psaní do pole ani u zkratek prohlížeče (Ctrl+P…) klávesy nic nepřepínají.
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      const n = Number(e.key)
      if (n >= 1 && n <= PAGES.length) location.hash = `#/${PAGES[n - 1]!.id}`
      if (e.key === 'p' || e.key === 'P') setPresentation((p) => !p)
      if (e.key === 'Escape') setPresentation(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return [presentation, setPresentation] as const
}

/** Tlačítka pro export do CSV a JSON, import a návrat k výchozímu scénáři. */
function ScenarioTools({ onMessage }: { onMessage: (message: Message) => void }) {
  const { scenario, setScenario } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const today = new Date().toISOString().slice(0, 10)

  const onImport = async (f: File) => {
    const res = importScenarioJson(await f.text())
    if (res.ok) {
      setScenario(res.scenario)
      onMessage({ tone: res.warnings.length ? 'warn' : 'ok', text: ['Scénář byl načten.', ...res.warnings].join(' ') })
    } else {
      onMessage({ tone: 'danger', text: `Import odmítnut: ${res.errors.join(' ')}` })
    }
  }

  return (
    <div className="pres-hide flex flex-wrap items-center gap-2">
      <Button onClick={() => download(`ceska-motorova-pila-${today}.csv`, exportScenarioCsv(scenario), 'text/csv;charset=utf-8')} title="Export scénáře do CSV (Excel)">
        <Download size={15} /> CSV
      </Button>
      <Button onClick={() => download(`ceska-motorova-pila-${today}.json`, exportScenarioJson(scenario), 'application/json')} title="Export kompletního scénáře do JSON">
        <FileJson size={15} /> JSON
      </Button>
      <Button onClick={() => fileRef.current?.click()} title="Import scénáře z JSON">
        <Upload size={15} /> Import
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Soubor scénáře JSON"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void onImport(f)
          // Bez vymazání by opakovaný výběr stejného souboru nevyvolal událost.
          e.target.value = ''
        }}
      />
      <Button
        onClick={() => {
          if (confirm('Obnovit výchozí scénář? Vaše úpravy budou ztraceny (doporučujeme nejprve export).')) {
            setScenario(defaultScenario())
            onMessage({ tone: 'ok', text: 'Obnoven výchozí scénář: všechny výdaje ponechány, nulová změna.' })
          }
        }}
      >
        <RotateCcw size={15} /> Výchozí
      </Button>
    </div>
  )
}

/** Odkazy na stránky. Číslo u odkazu je klávesa, která na stránku přepne. */
function Navigation({ page }: { page: PageId }) {
  return (
    <nav aria-label="Hlavní navigace" className="mt-4 flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface/70 p-1">
      {PAGES.map((p, i) => {
        const Icon = p.icon
        const active = p.id === page
        return (
          <a
            key={p.id}
            href={`#/${p.id}`}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors',
              active ? 'bg-elevated text-ink ring-1 ring-line' : 'text-muted hover:bg-elevated/50 hover:text-ink',
            )}
          >
            <Icon size={16} className={active ? 'text-primary' : ''} aria-hidden />
            {p.label}
            <kbd className="pres-hide hidden rounded border border-line px-1 text-[10px] text-slate-500 lg:inline">{i + 1}</kbd>
          </a>
        )
      })}
    </nav>
  )
}

/** Pruh s oznámením, který lze zavřít. */
function MessageBar({ message, onClose }: { message: Message; onClose: () => void }) {
  return (
    <div className="mt-3" aria-live="polite">
      <Callout tone={message.tone}>
        <div className="flex items-start justify-between gap-3">
          <span>{message.text}</span>
          <button type="button" className="text-muted hover:text-ink" onClick={onClose} aria-label="Zavřít zprávu">
            ×
          </button>
        </div>
      </Callout>
    </div>
  )
}

/** Volba scénáře předpokladů a souhrnné výsledky; stejné na všech stránkách. */
function ScenarioResults() {
  const { scenario, update } = useStore()
  return (
    <section aria-label="Souhrnné výsledky scénáře" className="mt-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-muted">
          <span>Scénář předpokladů:</span>
          <Segmented<Variant>
            label="Scénář předpokladů"
            value={scenario.variant}
            onChange={(v) => update((s) => ({ ...s, variant: v }))}
            options={VARIANTS.map((v) => ({
              value: v,
              label: VARIANT_LABEL[v],
              title: 'Alternativní modelové předpoklady, nikoliv statistický interval',
              tone: v === 'low' ? 'text-warn' : v === 'high' ? 'text-primary' : 'text-info',
            }))}
          />
        </div>
        <span className="truncate text-xs text-slate-500">Aktivní scénář: {scenario.name}</span>
      </div>
      <KpiBar />
    </section>
  )
}

export default function App() {
  const page = usePage()
  const [presentation, setPresentation] = usePresentationMode()
  const [message, setMessage] = useState<Message | null>(null)

  const Page = PAGES.find((p) => p.id === page)!.C

  return (
    <div className="mx-auto max-w-[1440px] px-3 pb-16 sm:px-6">
      <header className="pt-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-info text-[#04130d] shadow-lg shadow-primary/20">
              <Axe size={24} strokeWidth={2.4} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Česká motorová pila</h1>
              <p className="text-sm text-muted">Méně byrokracie. Lepší služby. Každá koruna dohledatelná.</p>
            </div>
          </div>
          <ScenarioTools onMessage={setMessage} />
          <Button variant={presentation ? 'primary' : 'ghost'} onClick={() => setPresentation((p) => !p)} title="Prezentační režim (klávesa P)">
            {presentation ? <Minimize2 size={15} /> : <Maximize2 size={15} />} {presentation ? 'Ukončit prezentaci' : 'Prezentace'}
          </Button>
        </div>
        <p className="pres-hide mt-2 text-xs text-slate-500">
          Neoficiální analytický nástroj podle konceptu Víta Jedličky. Není aplikací vlády ČR ani Ministerstva financí. Historická data: státní závěrečný účet 2025.
        </p>

        <Navigation page={page} />
      </header>

      {message && <MessageBar message={message} onClose={() => setMessage(null)} />}

      <ScenarioResults />

      <main className="mt-6">
        <Page />
      </main>
      <footer className="mt-12 border-t border-line pt-4 text-xs text-slate-500">
        Česká motorová pila — neoficiální nástroj. Politicky odvážný, účetně konzervativní. Výpočty běží lokálně v prohlížeči. Klávesy: 1–5 sekce, P
        prezentace.
      </footer>
    </div>
  )
}
