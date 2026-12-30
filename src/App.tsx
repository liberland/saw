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

/** Lišta s odkazy na stránky; při posouvání zůstává nahoře. Číslo u odkazu je klávesa, která na stránku přepne. */
function Navigation({ page }: { page: PageId }) {
  return (
    <div className="sticky top-0 z-40 border-b border-line bg-bg/93 backdrop-blur-[10px]">
      <nav aria-label="Hlavní navigace" className="mx-auto flex max-w-[1240px] items-center gap-6 overflow-x-auto px-4 sm:px-10">
        <Axe size={20} className="shrink-0 text-primary" aria-hidden />
        {PAGES.map((p, i) => {
          const Icon = p.icon
          const active = p.id === page
          return (
            <a
              key={p.id}
              href={`#/${p.id}`}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'flex h-14 shrink-0 items-center gap-2 border-b-2 text-[13px] font-medium transition-colors',
                active ? 'border-primary text-primary' : 'border-transparent text-soft hover:text-primary',
              )}
            >
              <Icon size={16} aria-hidden />
              {p.label}
              <kbd className="pres-hide hidden font-mono text-[10px] text-muted lg:inline">{i + 1}</kbd>
            </a>
          )
        })}
      </nav>
    </div>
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
            }))}
          />
        </div>
        <span className="truncate text-xs text-muted">Aktivní scénář: {scenario.name}</span>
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
    <>
      <Navigation page={page} />
      <div className="mx-auto max-w-[1240px] px-4 pb-16 sm:px-10">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pb-4 pt-8 sm:pt-12">
          <div>
            <p className="pres-hide mb-4 flex items-center gap-4 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-primary">
              <span aria-hidden className="h-[3px] w-12 shrink-0 bg-primary" /> Neoficiální simulátor reformy státu
            </p>
            <h1 className="font-display text-[clamp(36px,5.4vw,56px)] font-medium leading-none tracking-[-0.01em]">Česká motorová pila</h1>
            <p className="mt-3 text-lg text-soft">Méně byrokracie. Lepší služby. Každá koruna dohledatelná.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ScenarioTools onMessage={setMessage} />
            <Button onClick={() => setPresentation((p) => !p)} aria-pressed={presentation} title="Prezentační režim (klávesa P)">
              {presentation ? <Minimize2 size={15} /> : <Maximize2 size={15} />} {presentation ? 'Ukončit prezentaci' : 'Prezentace'}
            </Button>
          </div>
        </header>
        <p className="pres-hide max-w-[80ch] text-xs text-muted">
          Neoficiální analytický nástroj podle konceptu Víta Jedličky. Není aplikací vlády ČR ani Ministerstva financí. Historická data: státní závěrečný účet 2025.
        </p>

        {message && <MessageBar message={message} onClose={() => setMessage(null)} />}

        <ScenarioResults />

        <main className="mt-6">
          <Page />
        </main>
        <footer className="mt-16 border-t-[3px] border-primary pt-4 text-xs text-muted">
          Česká motorová pila — neoficiální nástroj. Politicky odvážný, účetně konzervativní. Výpočty běží lokálně v prohlížeči. Klávesy: 1–5 sekce, P
          prezentace.
        </footer>
      </div>
    </>
  )
}
