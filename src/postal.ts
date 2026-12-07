import { AGES, ruleFor, type AgeRule } from './ages.js'

// Postal codes to regions, for the places where the age of majority differs inside a country (US states, Canadian
// provinces). Only what the ages table needs: a US ZIP code is matched on its first three digits against Alabama,
// Nebraska and Mississippi, and a Canadian code on its first letter. Everything else is the country's own rule.
const US_REGIONS: [string, number, number][] = [
  ['AL', 350, 352], ['AL', 354, 369],
  ['NE', 680, 681], ['NE', 683, 693],
  ['MS', 386, 397],
]
const CA_LETTERS: Record<string, string> = { A: 'NL', B: 'NS', C: 'PE', E: 'NB', G: 'QC', H: 'QC', J: 'QC', K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON', R: 'MB', S: 'SK', T: 'AB', V: 'BC', X: 'NT', Y: 'YT' }

export type PostalResult = { valid: true; region: string | null } | { valid: false }

/**
 * Reads a postal code. For `US` and `CA` the format is checked (ZIP or ZIP+4; the Canadian letter and digit pattern),
 * and a code that doesn't fit is `valid: false`. A valid code gives the region whose rule differs, or `null` when the
 * country's own rule applies. `X` (the territories) gives `NT`, or `NU` where the table gives it the higher age.
 * Other countries have no format check or mapping: a code of 2 to 12 characters is valid and gives no region. The
 * lookup is never stored.
 */
export function regionFromPostal(country: string, postal: unknown, ages: Record<string, AgeRule> = AGES): PostalResult {
  const c = country.trim().toUpperCase()
  const p = typeof postal === 'string' ? postal.trim().toUpperCase() : ''
  if (c === 'US') {
    if (!/^\d{5}(-\d{4})?$/.test(p)) return { valid: false }
    const zip3 = Number(p.slice(0, 3))
    return { valid: true, region: US_REGIONS.find(([, lo, hi]) => zip3 >= lo && zip3 <= hi)?.[0] ?? null }
  }
  if (c === 'CA') {
    if (!/^[A-Z]\d[A-Z][ -]?\d[A-Z]\d$/.test(p)) return { valid: false }
    let region = CA_LETTERS[p[0]!]
    if (!region) return { valid: false }
    if (region === 'NT' && (ages['CA-NU']?.majority ?? 0) > (ages['CA-NT']?.majority ?? 0)) region = 'NU'
    return { valid: true, region }
  }
  return p.length >= 2 && p.length <= 12 ? { valid: true, region: null } : { valid: false }
}

/** Whether a country is in the ages table. A country that isn't gets the default 13 and 18. */
export const isListed = (country: string, ages: Record<string, AgeRule> = AGES) => Object.hasOwn(ages, country.trim().toUpperCase())

/** Whether the table has region rules for this country, so a region or postal code is needed to pick one. */
export const hasRegions = (country: string, ages: Record<string, AgeRule> = AGES) => {
  const c = country.trim().toUpperCase()
  return Object.keys(ages).some((k) => k.startsWith(`${c}-`))
}

/**
 * The rule for a country and postal code. A valid code in a listed region gives that region's rule. A valid code
 * elsewhere gives the country's own rule (18 in Texas, not the 21 that `ruleFor('US')` gives with no region). A
 * missing or invalid code gives the protective answer, the highest of the country's regions, with `valid: false`.
 * `listed` is false for a country the table doesn't know, which gets 13 and 18.
 */
export function ruleForPostal(country: string, postal: unknown, ages: Record<string, AgeRule> = AGES): { rule: AgeRule; region: string | null; valid: boolean; listed: boolean } {
  const listed = isListed(country, ages)
  const p = regionFromPostal(country, postal, ages)
  if (!p.valid) return { rule: ruleFor(country, null, ages), region: null, valid: false, listed }
  // A region with no rule of its own follows its country, so an unlisted region name picks the country's base rule.
  return { rule: ruleFor(country, p.region ?? 'OTHER', ages), region: p.region, valid: true, listed }
}

/** The age for the tick box label: the local age of majority from country and postal code. */
export const tickAge = (country: string, postal: unknown, ages: Record<string, AgeRule> = AGES): number => ruleForPostal(country, postal, ages).rule.majority
