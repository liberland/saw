// Vstupní pole: částka v mil. Kč, procenta a obecné číslo.
import { useState } from 'react'
import { formatKcExact, kcToMilInput, milInputToKc } from '../lib/format.ts'
import { Help, cx } from './ui.tsx'

/**
 * Částka v mil. Kč. Prázdné pole = neznámá hodnota (null).
 *
 * Během psaní se drží jen rozepsaný text; scénář se změní až po Enteru nebo opuštění pole.
 * Jinak by se výsledky přepočítávaly po každé číslici. Neplatný text se při opuštění zahodí
 * a vrátí se původní hodnota, Escape ruší úpravu hned.
 */
export function MilInput({
  value,
  onCommit,
  label,
  className,
}: {
  value: number | null
  onCommit: (v: number | null) => void
  label: string
  className?: string
}) {
  // null = uživatel pole právě neupravuje, zobrazuje se uložená hodnota
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? kcToMilInput(value)
  const parsed = milInputToKc(shown)
  const invalid = parsed === undefined
  const commit = () => {
    if (text === null) return
    const p = milInputToKc(text)
    if (p !== undefined) onCommit(p)
    setText(null)
  }
  return (
    <input
      aria-label={label}
      aria-invalid={invalid}
      title={invalid ? 'Zadejte číslo v milionech Kč, např. 1,5. Prázdné pole = neznámá hodnota.' : value === null ? 'Neznámá hodnota' : formatKcExact(value)}
      inputMode="decimal"
      placeholder="neznámé"
      value={shown}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') setText(null)
      }}
      className={cx(
        'num w-full rounded-md border bg-bg/70 px-2 py-1 text-right text-sm text-ink outline-none transition-colors placeholder:italic placeholder:text-muted focus:border-info',
        invalid ? 'border-danger' : value === null ? 'border-dashed border-line-strong' : 'border-line',
        className,
      )}
    />
  )
}

/** Podíl 0–1 zadávaný v procentech. Hodnota mimo 0–100 se ořízne. */
export function PctInput({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <input
      type="number"
      min={0}
      max={100}
      step={5}
      aria-label={label}
      value={Math.round(value * 100)}
      onChange={(e) => {
        const n = Number(e.target.value)
        if (Number.isFinite(n)) onChange(Math.min(100, Math.max(0, n)) / 100)
      }}
      className="num w-full rounded-md border border-line bg-bg/70 px-2 py-1 text-right text-sm outline-none focus:border-info"
    />
  )
}

/** Číselné pole s popiskem, nápovědou a jednotkou. Hodnota mimo rozsah se ořízne. */
export function NumField({ label, value, onChange, min = 0, max, step = 1, help, suffix }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; help?: string; suffix?: string }) {
  return (
    <label className="block text-xs text-muted">
      <span className="flex items-center gap-1">
        {label} {help && <Help text={help} />}
      </span>
      <div className="mt-1 flex items-center gap-2">
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const n = Number(e.target.value)
            if (Number.isFinite(n)) onChange(Math.max(min, max !== undefined ? Math.min(max, n) : n))
          }}
          className="num w-full rounded-md border border-line bg-bg/70 px-2 py-1.5 text-right text-sm text-ink outline-none focus:border-info"
        />
        {suffix && <span className="w-14 shrink-0 text-xs">{suffix}</span>}
      </div>
    </label>
  )
}
