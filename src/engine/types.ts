// Společný slovník výpočetního jádra: typy, seznam vyplňovaných položek a jejich české názvy.
// Všechny finanční hodnoty jsou celé Kč; null = neznámá hodnota (nikdy se nenahrazuje nulou).
//
// Klíče položek, akcí a scénářů jsou součástí exportovaných souborů JSON. Jejich přejmenování
// by znemožnilo import dříve uložených scénářů (viz SCENARIO_SCHEMA_VERSION).

// --- Scénáře předpokladů ---

/** Tři alternativní sady předpokladů. Nejde o statistický interval. */
export type Variant = 'low' | 'mid' | 'high'
export const VARIANTS: readonly Variant[] = ['low', 'mid', 'high']
export const VARIANT_LABEL: Record<Variant, string> = { low: 'Nízký', mid: 'Střední', high: 'Vysoký' }

/** Vytvoří hodnotu pro každý ze tří scénářů. */
export function forEachVariant<T>(make: (variant: Variant) => T): Record<Variant, T> {
  return { low: make('low'), mid: make('mid'), high: make('high') }
}

// --- Vyplňované položky reformy ---

export type ParamGroup = 'removed' | 'added' | 'revenue' | 'oneOff'
/** Fond výdajů, ve kterém se hlídá dvojí započtení (viz deduplicate.ts). */
export type Pool = 'personnel' | 'nonPersonnel'

export interface ParamDef {
  key: ParamKey
  group: ParamGroup
  label: string
  help: string
  pool?: Pool
}

/**
 * Všechny částky, které lze u reformy zadat. Pořadí určuje pořadí řádků v editoru i sloupců v CSV.
 * `group` říká, do kterého součtu položka patří (viz calculateReform).
 */
export const PARAM_DEFS = [
  // Roční výdaje, které skutečně zaniknou (hrubě, v původní instituci)
  { key: 'payroll', group: 'removed', pool: 'personnel', label: 'Platy', help: 'Platy a OPPP, které v původní instituci zaniknou.' },
  { key: 'otherPersonnel', group: 'removed', pool: 'personnel', label: 'Ostatní personální výdaje', help: 'Např. náhrady, benefity, FKSP.' },
  { key: 'employerContributions', group: 'removed', pool: 'personnel', label: 'Odvody zaměstnavatele', help: 'Pouze pokud jsou doložené nebo výslovně modelované.' },
  { key: 'operations', group: 'removed', pool: 'nonPersonnel', label: 'Provozní výdaje', help: 'Nájem, energie, IT, služby, které zaniknou.' },
  { key: 'subsidies', group: 'removed', pool: 'nonPersonnel', label: 'Opakované dotační výdaje', help: 'Dotace a transfery, které se přestanou vyplácet.' },
  { key: 'otherRecurring', group: 'removed', pool: 'nonPersonnel', label: 'Další odstranitelné opakované výdaje', help: 'Jen prokazatelně odstranitelné.' },
  // Nové a zachované roční výdaje
  { key: 'successorAgenda', group: 'added', label: 'Výkon agendy nástupcem', help: 'Náklady instituce, která agendu převezme.' },
  { key: 'newStaff', group: 'added', label: 'Noví zaměstnanci', help: 'Nově přijatí zaměstnanci včetně odvodů.' },
  { key: 'retainedStaff', group: 'added', label: 'Zachovaní či převedení zaměstnanci', help: 'Personální výdaje, které pokračují jinde. Snižují personální nárok na úsporu.' },
  { key: 'newInfrastructure', group: 'added', label: 'Provoz nové infrastruktury', help: '' },
  { key: 'aiOperations', group: 'added', label: 'Provoz AI', help: 'Výpočetní a provozní náklady AI. Nezapočítávat znovu v hostingu.' },
  { key: 'hostingLicences', group: 'added', label: 'Hosting, údržba a licence', help: '' },
  { key: 'cyberSecurity', group: 'added', label: 'Kybernetická bezpečnost', help: '' },
  { key: 'humanOversight', group: 'added', label: 'Lidská kontrola výstupů', help: 'Kontrola automatizovaných výstupů lidmi.' },
  // Další fiskální důsledky (opakované)
  { key: 'relatedRevenueLoss', group: 'revenue', label: 'Výpadek souvisejících příjmů', help: 'Např. poplatky, které instituce vybírala.' },
  { key: 'externalFundingLoss', group: 'revenue', label: 'Ztráta evropského či externího financování', help: '' },
  // Jednorázové náklady
  { key: 'severance', group: 'oneOff', label: 'Odstupné', help: '' },
  { key: 'systemDevelopment', group: 'oneOff', label: 'Vývoj systému', help: '' },
  { key: 'dataMigration', group: 'oneOff', label: 'Migrace dat', help: '' },
  { key: 'integration', group: 'oneOff', label: 'Integrace', help: '' },
  { key: 'training', group: 'oneOff', label: 'Školení', help: '' },
  { key: 'reorganization', group: 'oneOff', label: 'Reorganizace', help: '' },
  { key: 'relocation', group: 'oneOff', label: 'Stěhování', help: '' },
  { key: 'legalAdmin', group: 'oneOff', label: 'Právní a administrativní náklady', help: '' },
  { key: 'contractTermination', group: 'oneOff', label: 'Sankce a ukončení smluv', help: '' },
  { key: 'existingObligations', group: 'oneOff', label: 'Existující závazky', help: 'Např. víceleté dotační závazky.' },
] as const satisfies readonly { key: string; group: ParamGroup; pool?: Pool; label: string; help: string }[]

export type ParamKey = (typeof PARAM_DEFS)[number]['key']
export const PARAM_KEYS = PARAM_DEFS.map((d) => d.key) as ParamKey[]

/** Český název položky podle jejího klíče. */
export function paramLabel(key: ParamKey): string {
  return PARAM_DEFS.find((d) => d.key === key)!.label
}

export const GROUP_LABEL: Record<ParamGroup, string> = {
  removed: 'Roční výdaje, které zaniknou',
  added: 'Nové a zachované roční výdaje',
  revenue: 'Výpadky souvisejících příjmů (ročně)',
  oneOff: 'Jednorázové náklady',
}

/** Předpoklady reformy v jednom scénáři. */
export interface ReformParams {
  values: Record<ParamKey, number | null>
  /** Podíl ustálené roční úspory realizovaný v prvním roce (0–1). */
  firstYearRecurringShare: number
  /** Podíl jednorázových nákladů vzniklý v prvním roce (0–1). */
  firstYearOneOffShare: number
}

// --- Reformy ---

export type ReformAction =
  | 'automate'
  | 'merge'
  | 'abolish'
  | 'transfer'
  | 'reduce-programme'
  | 'end-programme'
  | 'synthetic'

export const ACTION_LABEL: Record<ReformAction | 'keep', string> = {
  keep: 'Ponechat',
  automate: 'Automatizovat',
  merge: 'Sloučit',
  abolish: 'Zrušit',
  transfer: 'Převést agendu',
  'reduce-programme': 'Snížit program',
  'end-programme': 'Ukončit program',
  synthetic: 'Syntetický model',
}

/** Odkud reforma přišla: od uživatele, z předpřipraveného scénáře, nebo z modulu automatizace či DESÚ. */
export type ReformOrigin = 'user' | 'demo' | 'automation' | 'desu' | 'synthetic-test'

/** Návrh změny jedné položky rozpočtu se samostatnými předpoklady pro každý scénář. */
export interface Reform {
  id: string
  targetId: string
  action: ReformAction
  origin: ReformOrigin
  label: string
  /** Způsob zachování, převodu agendy nebo potřebná legislativní změna. */
  legalPlan: string
  note: string
  params: Record<Variant, ReformParams>
}

// --- Nemovitosti ---

/** Ceny a náklady spojené s prodejem jedné budovy. */
export interface PropertyValues {
  marketValue: number | null
  saleCosts: number | null
  relocationCosts: number | null
  newRentAnnual: number | null
  avoidedOperatingAnnual: number | null
}

/** Návrh na prodej. Stejnou nemovitost může obsahovat více návrhů; započte se jen první. */
export interface PropertyDisposal {
  id: string
  propertyId: string
  proposal: string
  realizedFirstYear: boolean
}

// --- Rozpočet a výsledky výpočtu ---

/** Uzel hierarchie výdajů pro deduplikaci. */
export interface BudgetNode {
  id: string
  chapterCode: number | null
  /** Agregace (kapitola) vs. atomická nepřekrývající se podřízená jednotka. */
  isAggregate: boolean
  parentId: string | null
  totalAmount: number | null
  payroll: number | null
  pools: Pool[]
  synthetic: boolean
  protectedFunction: boolean
  legallyMandatory: boolean
  name: string
}

export type WarningLevel = 'info' | 'warning' | 'danger'
/** Upozornění pro uživatele. `code` je stálý identifikátor, `message` hotová česká věta. */
export interface EngineWarning {
  level: WarningLevel
  code: string
  message: string
  reformIds: string[]
}

/** Výsledek jedné reformy v jednom scénáři. */
export interface ReformResult {
  reformId: string
  variant: Variant
  removedRecurring: number
  addedRecurring: number
  revenueLoss: number
  netAnnual: number
  oneOffCosts: number
  firstYear: number
  unknownFields: ParamKey[]
  complete: boolean
  /** Nárok na úsporu v jednotlivých fondech; vstupuje do kontroly dvojího započtení. */
  claims: Record<Pool, number>
  /** O kolik byly zadané částky sníženy, protože převyšovaly doložené výdaje. */
  capped: Record<Pool, number>
}

/** Jedno vyloučení překryvu: kolik návrhy nárokovaly, kolik se započetlo a kolik ne. */
export interface DedupAdjustment {
  chapterCode: number
  pool: Pool
  reformIds: string[]
  claimed: number
  counted: number
  excluded: number
  explanation: string
}

/** Výsledek jednoho prodeje. `counted: false` = prodej se nezapočítal (duplicita, neznámá budova). */
export interface PropertyResult {
  disposalId: string
  propertyId: string
  counted: boolean
  oneOffNet: number
  recurringNet: number
  firstYear: number
  unknownFields: (keyof PropertyValues)[]
}

/** Souhrn celého scénáře — čísla v horní liště aplikace. */
export interface ScenarioTotals {
  removedRecurring: number
  addedRecurring: number
  revenueLoss: number
  dedupExcluded: number
  propertyRecurring: number
  netAnnual: number
  oneOffCosts: number
  oneOffIncome: number
  firstYear: number
  complete: boolean
  unknownCount: number
  reformCount: number
}

export interface ScenarioResult {
  variant: Variant
  reforms: ReformResult[]
  dedup: DedupAdjustment[]
  properties: PropertyResult[]
  totals: ScenarioTotals
  warnings: EngineWarning[]
}
