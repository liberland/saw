// Zápis a čtení čísel, porovnávání textů (src/lib/format.ts, src/lib/text.ts).
// Spuštění: npx vitest run tests/format.test.ts
import { describe, expect, it } from 'vitest'
import { formatInt, formatKc, formatKcExact, formatPct, kcToMilInput, milInputToKc, tone } from '../src/lib/format.ts'
import { fold } from '../src/lib/text.ts'

/** Intl odděluje tisíce pevnou mezerou; v testech se kvůli čitelnosti nahrazuje obyčejnou. */
const plain = (s: string) => s.replace(/\u00a0/g, ' ')

describe('Zobrazení částek', () => {
  it('volí jednotku podle velikosti, včetně hranic', () => {
    expect(plain(formatKc(9_999))).toBe('9 999 Kč')
    expect(plain(formatKc(10_000))).toBe('10 tis. Kč')
    expect(plain(formatKc(1_000_000))).toBe('1,0 mil. Kč')
    expect(plain(formatKc(100_000_000))).toBe('100 mil. Kč')
    expect(plain(formatKc(7_950_000_000))).toBe('7,95 mld. Kč')
  })

  it('neznámou hodnotu nikdy neukáže jako nulu', () => {
    expect([formatKc(null), formatKcExact(null), formatInt(undefined)]).toEqual(['neznámé', 'neznámé', 'neznámé'])
  })

  it('plus přidá jen na požádání a u nuly nikdy', () => {
    expect(plain(formatKc(5, { sign: true }))).toBe('+5 Kč')
    expect(plain(formatKc(0, { sign: true }))).toBe('0 Kč')
    expect(plain(formatKc(-5))).toBe('−5 Kč')
  })

  it('přesná částka, procenta a znaménko', () => {
    expect(plain(formatKcExact(-74_593_317))).toBe('−74 593 317 Kč')
    expect(plain(formatPct(0.3125))).toBe('31,3 %')
    expect([tone(1), tone(-1), tone(0)]).toEqual(['pos', 'neg', 'zero'])
  })
})

describe('Vstup v milionech', () => {
  it('čte desetinnou čárku i tečku a mezery mezi tisíci', () => {
    expect([milInputToKc('1,5'), milInputToKc('1.5'), milInputToKc('1 000')]).toEqual([1_500_000, 1_500_000, 1_000_000_000])
  })

  it('prázdné pole je neznámá hodnota, nesmysl je chyba', () => {
    // Záměna by uživateli tiše změnila neznámou hodnotu na nulu nebo naopak.
    expect([milInputToKc(''), milInputToKc('?')]).toEqual([null, null])
    expect([milInputToKc('abc'), milInputToKc('1e5'), milInputToKc('9999999999999')]).toEqual([undefined, undefined, undefined])
  })

  it('zobrazená hodnota se přečte zpět na stejnou částku', () => {
    for (const kc of [0, 1, 19_872_170, -3_000_000]) expect(milInputToKc(kcToMilInput(kc))).toBe(kc)
  })
})

describe('Porovnávání textů', () => {
  it('odstraní diakritiku a velikost písmen', () => {
    expect(fold('Žluťoučký KŮŇ')).toBe('zlutoucky kun')
  })
})
