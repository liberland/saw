// Deterministická kontrola úplnosti podkladů pro modelový případ (nikoliv univerzální seznam).
// Pravidla jsou v data/synthetic/construction-case.json; tady je jen způsob jejich vyhodnocení.
// Rozhodnutí zůstává na úředníkovi: program pouze ukáže, co chybí a co si odporuje.
import { fold } from '../lib/text.ts'
import type { ArchiveDocument } from './search.ts'

export type CheckStatus = 'splneno' | 'chybi' | 'nesoulad' | 'nevyzaduje-se' | 'k-overeni'

/** Jedno pravidlo kontrolního seznamu. `kind` určuje, jak se vyhodnotí (viz runCheck). */
export interface ChecklistRule {
  id: string
  label: string
  basis: string
  docType: string | null
  kind: 'document' | 'not-required' | 'infrastructure' | 'human' | 'consistency' | 'owner-match'
  reason?: string
  fact?: string
}

/** Výsledek jednoho pravidla: stav, vysvětlení a dokumenty, o které se opírá. */
export interface CheckResult {
  ruleId: string
  label: string
  basis: string
  status: CheckStatus
  detail: string
  evidenceDocIds: string[]
  missingItems: string[]
}

export const STATUS_LABEL: Record<CheckStatus, string> = {
  splneno: 'Splněno',
  chybi: 'Chybí',
  nesoulad: 'Nesoulad',
  'nevyzaduje-se': 'Nevyžaduje se (předpoklad modelu)',
  'k-overeni': 'K ověření úředníkem',
}

/** Vlastníci sítí uvedení ve výpisu z DTM (odstavce ve tvaru „… — vlastník X (fiktivní).“). */
export function infrastructureOwners(docs: ArchiveDocument[]): string[] {
  const dtm = docs.find((d) => d.type === 'vypis-dtm')
  if (!dtm) return []
  return dtm.paragraphs
    .map((p) => /vlastník\s+(.+?)(?:\s+\(fiktivní\))?\.?$/.exec(p)?.[1]?.trim())
    .filter((x): x is string => Boolean(x))
}

// --- Jednotlivé druhy kontrol. Každá vrací jen to, čím se její výsledek liší od výchozího. ---

/** Výsledek kontroly bez údajů, které se opisují z pravidla. */
type Finding = Pick<CheckResult, 'status' | 'detail'> & Partial<CheckResult>

const idsOf = (docs: ArchiveDocument[]) => docs.map((d) => d.id)

/** Je ve spisu dokument požadovaného typu? */
function checkDocument(rule: ChecklistRule, docs: ArchiveDocument[]): Finding {
  const found = docs.filter((d) => rule.docType && d.type === rule.docType)
  if (found.length === 0) return { status: 'chybi', detail: 'Podklad ve spisu chybí.', missingItems: [rule.label] }
  return {
    status: 'splneno',
    detail: `Nalezeno: ${found.map((d) => d.title).join(', ')}.`,
    evidenceDocIds: idsOf(found),
  }
}

/** Vyjádřili se všichni vlastníci sítí, které uvádí digitální technická mapa (DTM)? */
function checkInfrastructure(docs: ArchiveDocument[]): Finding {
  const owners = infrastructureOwners(docs)
  // Bez výpisu z DTM nevíme, čí vyjádření jsou potřeba.
  if (owners.length === 0) {
    return { status: 'chybi', detail: 'Ve spisu chybí výpis z digitální technické mapy.', missingItems: ['Výpis z DTM'] }
  }

  const statements = docs.filter((d) => d.type.startsWith('vyjadreni-'))
  const statedOwners = new Set(statements.map((s) => fold(s.facts.vlastnik_site ?? '')))
  const missing = owners.filter((owner) => !statedOwners.has(fold(owner)))
  if (missing.length === 0) {
    return {
      status: 'splneno',
      detail: `Vyjádření všech ${owners.length} vlastníků sítí z DTM jsou ve spisu.`,
      evidenceDocIds: idsOf(statements),
    }
  }
  return {
    status: 'chybi',
    detail: `DTM uvádí ${owners.length} vlastníky sítí; chybí vyjádření: ${missing.join(', ')}.`,
    missingItems: missing.map((owner) => `Vyjádření vlastníka sítě: ${owner}`),
    evidenceDocIds: idsOf(statements),
  }
}

/** Uvádějí všechny podklady stejnou hodnotu údaje, např. parcelního čísla? */
function checkConsistency(rule: ChecklistRule, docs: ArchiveDocument[]): Finding {
  const fact = rule.fact ?? 'parcela'
  const withFact = docs.filter((d) => d.facts[fact])
  const values = [...new Set(withFact.map((d) => d.facts[fact]))]
  const evidenceDocIds = idsOf(withFact)
  if (values.length > 1) {
    return { status: 'nesoulad', detail: `Podklady uvádějí různé hodnoty: ${values.join(' × ')}.`, evidenceDocIds }
  }
  return { status: 'splneno', detail: `Ve ${withFact.length} podkladech shodně: ${values[0] ?? '—'}.`, evidenceDocIds }
}

/** Je stavebník zároveň vlastníkem pozemku? Pokud ne, potřebuje vlastníkův souhlas. */
function checkOwnerMatch(docs: ArchiveDocument[]): Finding {
  const applicant = docs.find((d) => d.type === 'zadost')?.facts.stavebnik
  const owners = docs.flatMap((d) => (d.facts.vlastnik ? [d.facts.vlastnik] : []))
  if (!applicant || owners.length === 0) return { status: 'k-overeni', detail: 'Nedostatek údajů pro porovnání.' }
  if (owners.some((owner) => fold(owner) !== fold(applicant))) {
    return { status: 'nesoulad', detail: 'Stavebník není uveden jako vlastník — je potřeba souhlas vlastníka.' }
  }
  return { status: 'splneno', detail: `Stavebník je uveden jako vlastník pozemku (${applicant}).` }
}

/** Vybere kontrolu podle druhu pravidla. */
function runCheck(rule: ChecklistRule, docs: ArchiveDocument[]): Finding {
  switch (rule.kind) {
    case 'document':
      return checkDocument(rule, docs)
    case 'infrastructure':
      return checkInfrastructure(docs)
    case 'consistency':
      return checkConsistency(rule, docs)
    case 'owner-match':
      return checkOwnerMatch(docs)
    // Zbylé dva druhy program neposuzuje, jen k nim uvede důvod z pravidla.
    case 'not-required':
      return { status: 'nevyzaduje-se', detail: rule.reason ?? '' }
    case 'human':
      return { status: 'k-overeni', detail: rule.reason ?? '' }
  }
}

/** Projde kontrolní seznam nad dokumenty spisu. Vrací jeden výsledek na pravidlo, ve stejném pořadí. */
export function checkCompleteness(rules: ChecklistRule[], docs: ArchiveDocument[]): CheckResult[] {
  return rules.map((rule) => ({
    ruleId: rule.id,
    label: rule.label,
    basis: rule.basis,
    evidenceDocIds: [],
    missingItems: [],
    ...runCheck(rule, docs),
  }))
}

/** Souhrn pro štítek nad spisem. Nesoulad brání úplnosti stejně jako chybějící podklad. */
export function summarize(results: CheckResult[]) {
  const countOf = (...statuses: CheckStatus[]) => results.filter((r) => statuses.includes(r.status)).length
  const missingCount = countOf('chybi', 'nesoulad')
  return {
    complete: missingCount === 0,
    missingCount,
    humanCount: countOf('k-overeni'),
    okCount: countOf('splneno'),
  }
}
