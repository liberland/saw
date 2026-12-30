// Porovnávání českých textů. Používá ho vyhledávání v archivu i hledání institucí.

/** Malá písmena bez diakritiky: „Úřad“ → „urad“, takže dotaz funguje i bez háčků a čárek. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}
