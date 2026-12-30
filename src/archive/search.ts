// Demonstrační lokální vyhledávání (MiniSearch + deterministická pravidla). Nejde o generativní AI.
// Rozhraní ArchiveSearchProvider umožní později nahradit tuto implementaci RAG systémem
// s dohledatelnými citacemi (vrací stejné struktury: dokument, odstavec, zvýrazněné úseky).
import MiniSearch from 'minisearch'
import { fold } from '../lib/text.ts'

/** Dokument spisu. `facts` jsou údaje vytažené z textu (např. parcela, vlastník) pro kontrolu úplnosti. */
export interface ArchiveDocument {
  id: string
  type: string
  title: string
  date: string
  issuer: string
  facts: Record<string, string>
  paragraphs: string[]
}

/** Úsek textu; `match` = má se zvýraznit. */
export interface Highlight {
  text: string
  match: boolean
}

/** Pravidlo záměru: když dotaz odpovídá vzoru, dokumenty vybraných typů dostanou přednost. */
export interface IntentRule {
  id: string
  pattern: string
  alsoRequires: string
  boostTypes: string[]
  explanation: string
}

/** Vysvětlení pro uživatele, proč vyhledávání vrátilo právě tyto výsledky. */
export interface SearchResponseMeta {
  appliedRules: IntentRule[]
  expandedTerms: string[]
}

/** Nalezený odstavec. */
export interface SearchHit {
  docId: string
  docType: string
  docTitle: string
  paragraphIndex: number
  score: number
  highlights: Highlight[]
  matchedTerms: string[]
}

export interface ArchiveSearchProvider {
  search(query: string, limit?: number): SearchHit[]
  explain(query: string): SearchResponseMeta
}

/** Slova, která o obsahu dotazu nic neříkají („kde“, „najdi“, „prosím“), a proto se nehledají. */
const STOPWORDS = new Set(
  'a i k o s u v z na je jsou se si to ten ta te ze do od po pro pri při za kde kdo co jak jaky jaká jaký jake které ktery který ktera která ma má mi mne mně najdi najit najít ukaz ukaž zobraz chci potrebuji potřebuji prosim prosím nebo ani jen tak ve ke by byl byla bylo jsem jsme'
    .split(' ')
    .map((w) => fold(w)),
)

/** Jednoduchá česká „stemmatizace“ zkrácením na prvních 5 znaků (dostatečné pro demonstrační fulltext). */
export function stem(word: string): string {
  const f = fold(word)
  return f.length > 5 ? f.slice(0, 5) : f
}

/** Rozdělí text na slova bez diakritiky. Lomítko patří ke slovu kvůli parcelním číslům (1287/4). */
export function tokenize(text: string): string[] {
  return fold(text)
    .split(/[^\p{L}\p{N}/]+/u)
    .filter(Boolean)
}

/** Jeden odstavec dokumentu — nejmenší jednotka, kterou vyhledávání vrací. */
interface Paragraph {
  id: string
  docId: string
  docType: string
  docTitle: string
  paragraphIndex: number
  text: string
  /** Název dokumentu podruhé: podle něj se hledá, zatímco docTitle se jen vrací ve výsledku. */
  title: string
}

/** Přímá shoda dotazu má přednost před shodou přes synonymum. */
const DIRECT_MATCH_BONUS = 1.2
/** Dokument, na který míří pravidlo záměru (např. dotaz na elektřinu), má přednost před ostatními. */
const RULE_BONUS = 2

/** Založí fulltextový index nad odstavci všech dokumentů. */
function buildIndex(docs: ArchiveDocument[]): MiniSearch<Paragraph> {
  const index = new MiniSearch<Paragraph>({
    fields: ['text', 'title'],
    storeFields: ['docId', 'docType', 'docTitle', 'paragraphIndex', 'text'],
    tokenize,
    processTerm: (term) => (STOPWORDS.has(term) ? null : stem(term)),
    // Hledá se i podle začátku slova a s drobným překlepem; stačí shoda jednoho slova.
    searchOptions: { boost: { title: 1.5 }, prefix: true, fuzzy: 0.15, combineWith: 'OR' },
  })
  index.addAll(
    docs.flatMap((d) =>
      d.paragraphs.map((text, i) => ({
        id: `${d.id}#${i}`,
        docId: d.id,
        docType: d.type,
        docTitle: d.title,
        paragraphIndex: i,
        text,
        title: d.title,
      })),
    ),
  )
  return index
}

/**
 * Rozdělí odstavec na úseky, které odpovídají hledaným kmenům, a na zbytek.
 * Spojením úseků vznikne přesně původní text. `matched` jsou nalezená slova tak, jak jsou v textu.
 */
function highlightMatches(text: string, terms: string[]): { highlights: Highlight[]; matched: string[] } {
  const isMatch = (part: string): boolean => {
    if (!/[\p{L}\p{N}]/u.test(part) || STOPWORDS.has(fold(part))) return false
    const word = stem(part)
    // Slovo smí být i začátkem hledaného kmene, ale až od 4 znaků; jinak by se zvýrazňovala krátká slova.
    return terms.some((term) => word.startsWith(term) || (term.startsWith(word) && word.length >= 4))
  }

  const highlights: Highlight[] = []
  const matched = new Set<string>()
  // Závorky ve výrazu způsobí, že split vrátí i samotná slova, nejen mezery mezi nimi.
  for (const part of text.split(/([\p{L}\p{N}/]+)/u)) {
    if (!part) continue
    const match = isMatch(part)
    if (match) matched.add(part)
    const last = highlights.at(-1)
    if (last?.match === match) last.text += part
    else highlights.push({ text: part, match })
  }
  return { highlights, matched: [...matched] }
}

/**
 * Připraví vyhledávání nad dokumenty spisu.
 * `synonyms` jsou skupiny slov se stejným významem, `rules` pravidla, která podle dotazu
 * upřednostní určité typy dokumentů.
 */
export function makeSearchProvider(
  docs: ArchiveDocument[],
  synonyms: string[][],
  rules: IntentRule[] = [],
): ArchiveSearchProvider {
  const index = buildIndex(docs)
  const synonymGroups = synonyms.map((group) => new Set(group.flatMap((phrase) => tokenize(phrase).map(stem))))

  /** Kmeny slov z dotazu bez vycpávkových slov, doplněné o synonyma. */
  const expandQuery = (query: string): string[] => {
    const terms = tokenize(query)
      .filter((word) => !STOPWORDS.has(word))
      .map(stem)
    const expanded = new Set(terms)
    for (const term of terms) {
      for (const group of synonymGroups) {
        if (group.has(term)) group.forEach((synonym) => expanded.add(synonym))
      }
    }
    return [...expanded]
  }

  /** Pravidla, jejichž vzory v dotazu najdeme. Vzory jsou v datech zapsané bez diakritiky. */
  const matchingRules = (query: string): IntentRule[] => {
    const folded = fold(query)
    return rules.filter(
      (r) => new RegExp(r.pattern).test(folded) && (!r.alsoRequires || new RegExp(r.alsoRequires).test(folded)),
    )
  }

  return {
    explain(query) {
      return { appliedRules: matchingRules(query), expandedTerms: expandQuery(query) }
    },

    search(query, limit = 8) {
      const terms = expandQuery(query)
      if (terms.length === 0) return []
      const queryStems = new Set(tokenize(query).map(stem))
      const preferredTypes = new Set(matchingRules(query).flatMap((r) => r.boostTypes))

      const hits = index.search(terms.join(' ')).map((result): SearchHit => {
        // MiniSearch vrací uložená pole bez typu; jejich tvar určuje storeFields v buildIndex.
        const paragraph = result as unknown as Omit<Paragraph, 'id' | 'title'>
        const { highlights, matched } = highlightMatches(paragraph.text, terms)
        const directBonus = matched.some((word) => queryStems.has(stem(word))) ? DIRECT_MATCH_BONUS : 1
        const ruleBonus = preferredTypes.has(paragraph.docType) ? RULE_BONUS : 1
        return {
          docId: paragraph.docId,
          docType: paragraph.docType,
          docTitle: paragraph.docTitle,
          paragraphIndex: paragraph.paragraphIndex,
          score: Math.round(result.score * directBonus * ruleBonus * 100) / 100,
          highlights,
          matchedTerms: matched,
        }
      })
      // Bonusy mění pořadí, proto se řadí a omezuje až po jejich započtení.
      return hits.sort((a, b) => b.score - a.score).slice(0, limit)
    },
  }
}
