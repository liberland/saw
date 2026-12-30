// Základní prvky vzhledu, ze kterých se skládají všechny stránky.
import { ExternalLink as ExtIcon, Info } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { formatKc, tone } from '../lib/format.ts'

/** Spojí třídy CSS a vynechá prázdné: cx('a', podmínka && 'b'). */
export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

/** Ohraničená plocha s obsahem. */
export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-2xl border border-line bg-surface', className)} {...rest}>
      {children}
    </div>
  )
}

/** Druh údaje. Každé číslo má mít štítek, aby bylo jasné, co je fakt a co předpoklad. */
export type Kind = 'fact' | 'calc' | 'assumption' | 'unknown' | 'synthetic' | 'political'
/** `dot` je barva tečky; text zůstává neutrální, aby štítky nepřehlušily čísla. */
const KIND: Record<Kind, { label: string; dot: string; help: string }> = {
  fact: { label: 'Fakt', dot: 'bg-info', help: 'Oficiální historický údaj ověřený proti zdroji.' },
  calc: { label: 'Výpočet', dot: 'bg-good', help: 'Odvozeno výpočtem z faktů a předpokladů.' },
  assumption: { label: 'Předpoklad', dot: 'bg-warn', help: 'Ekonomický scénářový předpoklad — editovatelný, neověřený.' },
  political: { label: 'Politické hodnocení', dot: 'bg-danger', help: 'Politická preference, nikoliv empirický závěr.' },
  unknown: { label: 'Neznámé', dot: 'border border-muted', help: 'Hodnota není známa; nenahrazuje se nulou.' },
  synthetic: { label: 'Syntetické', dot: 'bg-ink', help: 'Fiktivní demonstrační data.' },
}

/** Štítek druhu údaje s vysvětlením po najetí myší. */
export function KindBadge({ k, className }: { k: Kind; className?: string }) {
  const d = KIND[k]
  return (
    <span title={d.help} className={cx('inline-flex items-center gap-1.5 whitespace-nowrap border border-line px-1.5 py-0.5 font-mono text-[10px] font-normal uppercase tracking-[0.08em] text-soft', className)}>
      <span aria-hidden className={cx('h-1.5 w-1.5 shrink-0 rounded-full', d.dot)} />
      {d.label}
    </span>
  )
}

/** Obecný štítek. */
export function Badge({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 border border-line bg-elevated px-2 py-0.5 text-xs text-soft', className)}>
      {children}
    </span>
  )
}

/** Tlačítko. primary = hlavní akce (na stránce smí být jen jedna), danger = odebrání, subtle = bez rámečku. */
export function Button({
  children,
  variant = 'ghost',
  className,
  ...rest
}: { variant?: 'primary' | 'ghost' | 'danger' | 'subtle' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const v = {
    primary: 'border-primary bg-primary font-semibold text-bg hover:border-primary-hover hover:bg-primary-hover',
    ghost: 'border-line-strong text-ink hover:border-ink hover:bg-ink hover:text-bg',
    subtle: 'border-transparent text-soft hover:text-primary',
    danger: 'border-danger/50 text-danger hover:bg-danger hover:text-bg',
  }[variant]
  return (
    <button
      type="button"
      className={cx('inline-flex items-center justify-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed', v, className)}
      {...rest}
    >
      {children}
    </button>
  )
}

/** Přepínač, ve kterém je vždy zvolená právě jedna možnost. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
}: {
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (v: T) => void
  label: string
  size?: 'sm' | 'md'
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-[18px] border border-line-strong p-0.5">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cx(
              'rounded-full font-medium transition-colors',
              size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
              active ? 'bg-elevated text-primary' : 'text-muted hover:text-ink',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Ikona s vysvětlivkou. Otevře se myší, klávesnicí i klepnutím. */
export function Help({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label="Vysvětlivka"
        aria-describedby={open ? id : undefined}
        className="text-muted hover:text-info"
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <Info size={14} />
      </button>
      {open && (
        <span id={id} role="tooltip" className="absolute left-1/2 top-6 z-50 w-64 -translate-x-1/2 rounded-lg border border-line bg-elevated p-2.5 text-xs font-normal normal-case leading-relaxed tracking-normal text-ink">
          {text}
        </span>
      )}
    </span>
  )
}

/** Odkaz na zdroj v novém okně. `relative` drží skrytý text pro čtečky u odkazu; jinak rozšiřuje stránku na mobilu. */
export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="relative inline-flex items-center gap-1 text-primary underline decoration-line-strong underline-offset-4 hover:text-primary-hover hover:decoration-current">
      {children}
      <ExtIcon size={12} aria-hidden />
      <span className="sr-only">(otevře se v novém okně)</span>
    </a>
  )
}

/** Částka v Kč; záporná červeně, neznámá kurzívou. `sign` přidá + před kladnou. */
export function Money({ v, sign, className }: { v: number | null; sign?: boolean; className?: string }) {
  const t = v === null ? 'zero' : tone(v)
  return (
    <span className={cx('num whitespace-nowrap', v === null && 'italic text-muted', t === 'neg' && 'text-danger', className)}>{formatKc(v, { sign })}</span>
  )
}

/** Nadpis stránky nebo oddílu s vysvětlením. */
export function SectionTitle({ children, sub, icon }: { children: ReactNode; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="flex items-center gap-2 font-display text-[26px] font-medium leading-tight tracking-[-0.005em] text-ink">
        {icon}
        {children}
      </h2>
      {sub && <p className="mt-1 max-w-3xl text-sm text-muted">{sub}</p>}
    </div>
  )
}

/** Zvýrazněné sdělení. Varianta danger se ohlásí i čtečce obrazovky. */
export function Callout({ tone: t = 'info', children, title }: { tone?: 'info' | 'warn' | 'danger' | 'ok'; children: ReactNode; title?: string }) {
  const cls = {
    info: 'border-info/30 bg-info/5',
    warn: 'border-warn/30 bg-warn/5',
    danger: 'border-danger/40 bg-danger/5',
    ok: 'border-good/40 bg-good/5',
  }[t]
  return (
    <div className={cx('rounded-xl border p-3 text-sm', cls)} role={t === 'danger' ? 'alert' : undefined}>
      {title && <div className="mb-1 font-semibold text-ink">{title}</div>}
      <div className="text-soft">{children}</div>
    </div>
  )
}
