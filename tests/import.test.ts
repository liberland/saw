// Import ze závěrečného účtu (scripts/import-szu.ts).
// Spuštění: npx vitest run tests/import.test.ts
//
// Skutečné PDF ani pdftotext nejsou potřeba. Skript běží v dočasné složce a místo pdftotext
// dostane tests/fake-pdftotext.mjs, který vytiskne tabulky složené z uložených dat.
// Import tedy musí vrátit přesně ta data, ze kterých tabulky vznikly.
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const FILES = ['budget-2025.json', 'payroll-2025.json', 'programmes-2025.json']
let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'saw-import-'))
  cpSync('scripts', join(dir, 'scripts'), { recursive: true })
  mkdirSync(join(dir, 'data/official'), { recursive: true })
  mkdirSync(join(dir, 'bin'))
  copyFileSync('tests/fake-pdftotext.mjs', join(dir, 'bin/pdftotext'))
  chmodSync(join(dir, 'bin/pdftotext'), 0o755)
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}')
  writeFileSync(join(dir, 'ucet.pdf'), 'náhrada')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Spustí import; `fault` vybere závadu, kterou náhrada do tabulek vloží. */
const runImport = (fault = '') =>
  spawnSync(process.execPath, [join(dir, 'scripts/import-szu.ts'), join(dir, 'ucet.pdf')], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`, FAULT: fault, OFFICIAL_DATA: join(process.cwd(), 'data/official') },
  })

describe('Import závěrečného účtu', () => {
  it('z tabulek přečte přesně uložená data', () => {
    const result = runImport()

    expect(result.stderr).toBe('')
    for (const file of FILES) {
      expect(readFileSync(join(dir, 'data/official', file), 'utf8')).toBe(readFileSync(join('data/official', file), 'utf8'))
    }
    const manifest = JSON.parse(readFileSync(join(dir, 'data/import-manifest.json'), 'utf8'))
    expect(manifest.recordCounts).toMatchObject({ chapters: 27, programmes: 6, orgUnits: 1 })
  })

  // Tichá chyba by se dostala do veřejných čísel, proto import musí skončit a nic nezapsat.
  it.each([
    ['chybějící kapitola', 'missing-chapter', 'Kapitola 328 nenalezena'],
    ['nesouhlasící součet', 'wrong-sum', 'běžné + kapitálové ≠ celkem'],
    ['procenta neodpovídají číslům', 'wrong-percent', 'Nejednoznačné rozdělení čísel'],
    ['chybějící program', 'missing-programme', 'Program Z1509'],
  ])('%s: skončí chybou a nic nezapíše', (_name, fault, message) => {
    const result = runImport(fault)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain(message)
    expect(existsSync(join(dir, 'data/official', FILES[0]!))).toBe(false)
  })
})
