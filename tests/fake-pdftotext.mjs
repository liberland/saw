#!/usr/bin/env node
// Náhrada za pdftotext pro import.test.ts. Podle parametru -f vytiskne stránku závěrečného účtu
// složenou z uložených oficiálních dat. Proměnná FAULT do ní vloží závadu.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const page = Number(process.argv[process.argv.indexOf('-f') + 1])
const fault = process.env.FAULT
const load = (name) => JSON.parse(readFileSync(join(process.env.OFFICIAL_DATA, name), 'utf8'))
const { chapters, context, stateTotalExpenditure } = load('budget-2025.json')
const payroll = load('payroll-2025.json')
const { programmes } = load('programmes-2025.json')

/** 1234567 → „1 234 567“ */
const spaced = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ')
/** Kč → tis. Kč se dvěma desetinnými místy */
const thousands = (kc) => `${kc < 0 ? '-' : ''}${spaced(Math.floor(Math.abs(kc) / 1000))},${String((Math.abs(kc) % 1000) / 10).padStart(2, '0')}`
const percent = (x) => (x * 100).toFixed(2).replace('.', ',')

/** Řádek tabulky 10/11. Každý třetí má mezi čísly jen jednu mezeru, aby se zkoušelo i nejednoznačné dělení. */
function planRow(actual, i) {
  const previous = Math.round(actual * 0.94) + 3
  const amended = Math.round(actual * 1.03) + 7
  const numbers = [previous, Math.round(actual * 1.01), amended, actual].map(spaced).join(i % 3 === 0 ? ' ' : '   ')
  const index = fault === 'wrong-percent' && i === 0 ? '1,23' : percent(actual / previous)
  return `${numbers}   ${percent(actual / amended)}   ${spaced(amended - actual)}   ${index}`
}

const lines = []
if (page === 3) {
  for (const c of context) lines.push(`  ${c.name}   ${[1, 2, 3].map((k) => thousands(c.amount - k * 1230)).join('  ')}  ${thousands(c.amount)}`)
}
if (page === 32) {
  chapters.forEach((c, i) => {
    if (fault === 'missing-chapter' && c.chapterCode === 328) return
    const capital = c.capitalExpenditure + (fault === 'wrong-sum' && i === 0 ? 5000 : 0)
    lines.push(`  ${c.chapterCode} ${c.name}    ${[c.currentExpenditure, capital, c.amount].map(thousands).join('   ')}`)
  })
  lines.push(`      Celkem    1,00   1,00   ${thousands(stateTotalExpenditure)}`)
}
if (page === 48) payroll.chapters.forEach((c, i) => lines.push(`  ${c.chapterCode} ${chapters[i].name}    ${planRow(c.amount, i)}`))
if (page === 44) payroll.orgUnits.forEach((o) => lines.push(`     ${o.name}    ${planRow(o.amount, 1)}`))
if (page === 40) payroll.employees.forEach((c, i) => lines.push(`  ${c.chapterCode} ${chapters[i].name}    ${planRow(c.amount, 1)}`))
for (const p of programmes.filter((p) => p.source.page === page)) {
  if (fault === 'missing-programme' && p.programmeCode === 'Z1509') continue
  const actual = p.amount / 1000
  const approved = actual + 900
  lines.push(`  ${p.chapterCode}  ${p.programmeCode}  ${p.officialName}    ${[actual + 11, approved, actual + 1000, actual].map(spaced).join('  ')}   ${((actual / approved) * 100).toFixed(1).replace('.', ',')} %`)
}
process.stdout.write(lines.join('\n') + '\n')
