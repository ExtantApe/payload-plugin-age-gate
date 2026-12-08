/**
 * Ages by place: the age of digital consent (the youngest age someone may sign up without a parent's consent) and the
 * age of majority (legal adult). Keys are ISO 3166-1 alpha-2 country codes, or "CC-RR" for a region whose age differs
 * from its country's (US states, for example).
 *
 * NOT LEGAL ADVICE, AND NOT YET CHECKED BY COUNSEL. See docs/ages-sources.md for the law behind each entry. These values come from public summaries of GDPR Article 8 national
 * choices, COPPA (US) and national civil codes, as at 2026-11. Each site using this plugin must have its own lawyer
 * check them for the places it serves before relying on them. Pass your own `ages` option to override any entry.
 */
export type AgeRule = {
  /** Youngest age to sign up without a parent's consent. */
  consent: number
  /** Age of majority: an adult from this age. */
  majority: number
  note?: string
}

/** Used for any place not in the table. */
export const DEFAULT_RULE: AgeRule = { consent: 13, majority: 18 }

const EU = (consent: number): AgeRule => ({ consent, majority: 18, note: 'GDPR Art. 8 national age' })

export const AGES: Record<string, AgeRule> = {
  // European Union (GDPR Art. 8: 13 to 16, chosen by each member state)
  AT: EU(14), BE: EU(13), BG: EU(14), HR: EU(16), CY: EU(14), CZ: EU(15), DK: EU(13), EE: EU(13), FI: EU(13),
  FR: EU(15), DE: EU(16), GR: EU(15), HU: EU(16), IE: EU(16), IT: EU(14), LV: EU(13), LT: EU(14), LU: EU(16),
  MT: EU(13), NL: EU(16), PL: EU(16), PT: EU(13), RO: EU(16), SK: EU(16), SI: { ...EU(16), note: 'sources split between 15 and 16; the higher is used' }, ES: EU(14), SE: EU(13),
  // European Economic Area and nearby
  NO: { consent: 15, majority: 18, note: 'a rise from 13 to 15 was in consultation in 2025; the higher is used' }, IS: { consent: 13, majority: 18 }, LI: { consent: 16, majority: 18 }, CH: { consent: 16, majority: 18 },
  GB: { consent: 13, majority: 18, note: 'UK GDPR' },
  // Americas
  US: { consent: 13, majority: 18, note: 'COPPA; majority varies by state' },
  'US-AL': { consent: 13, majority: 19 }, 'US-NE': { consent: 13, majority: 19 }, 'US-MS': { consent: 13, majority: 21 },
  CA: { consent: 13, majority: 18, note: 'majority 19 in some provinces' },
  'CA-BC': { consent: 13, majority: 19 }, 'CA-NB': { consent: 13, majority: 19 }, 'CA-NL': { consent: 13, majority: 19 }, 'CA-NS': { consent: 13, majority: 19 }, 'CA-NT': { consent: 13, majority: 19 }, 'CA-NU': { consent: 13, majority: 19 }, 'CA-YT': { consent: 13, majority: 19 },
  MX: { consent: 13, majority: 18 }, BR: { consent: 16, majority: 18, note: 'Law 15.211/2025 art. 24: accounts up to 16 linked to a guardian' },
  'CA-QC': { consent: 14, majority: 18, note: 'Quebec private-sector privacy act, parental consent under 14' },
  AR: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  // Asia and Pacific
  JP: { consent: 13, majority: 18 }, KR: { consent: 14, majority: 19 }, TW: { consent: 13, majority: 18 }, CN: { consent: 14, majority: 18 },
  IN: { consent: 18, majority: 18, note: 'DPDP Act 2023: a child is under 18, parental consent' },
  PH: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  MY: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  HK: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  TH: { consent: 13, majority: 20 }, ID: { consent: 16, majority: 21, note: 'PP 17/2025: 16 for high-risk platforms; the higher is used' }, SG: { consent: 13, majority: 21 },
  AU: { consent: 13, majority: 18 }, NZ: { consent: 13, majority: 20, note: 'Age of Majority Act 1970 may set 20; the higher is used' },
  // Middle East and Africa
  AE: { consent: 13, majority: 18, note: 'majority 18 from 1 June 2026; no consent age found, 13 is the plugin minimum' },
  IL: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  ZA: { consent: 18, majority: 18, note: 'POPIA: a child is under 18, consent of a competent person' },
  // Others
  RU: { consent: 14, majority: 18 }, UA: { consent: 14, majority: 18 },
}

/**
 * The rule for a place: the region's if given and listed, else the country's. Protective by default (kids first):
 * when a country has regional rules and no region is given, the highest consent and majority among them is used.
 */
export function ruleFor(country: string, region?: string | null, ages: Record<string, AgeRule> = AGES): AgeRule {
  assertAgesKeys(ages)
  const c = country.trim().toUpperCase()
  const r = region?.trim().toUpperCase()
  if (r && ages[`${c}-${r}`]) return ages[`${c}-${r}`]!
  const base = ages[c] ?? DEFAULT_RULE
  if (r) return base // a region with no rule of its own follows its country
  const regional = Object.entries(ages).filter(([k]) => k.startsWith(`${c}-`)).map(([, v]) => v)
  if (!regional.length) return base
  return { consent: Math.max(base.consent, ...regional.map((x) => x.consent)), majority: Math.max(base.majority, ...regional.map((x) => x.majority)), note: 'highest of its regions (no region given)' }
}

/**
 * The stricter of two rules: the higher consent age and the higher age of majority, each taken on its own. One place
 * can have the higher consent age and the other the higher majority (Quebec 14 and 18, British Columbia 13 and 19).
 */
export const stricter = (a: AgeRule, b: AgeRule): AgeRule => ({ consent: Math.max(a.consent, b.consent), majority: Math.max(a.majority, b.majority) })

const KEY_SHAPE = /^[A-Z]{2}(-[A-Z0-9]+)?$/

const isPlainObject = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

const isAge = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 130

// Tables already checked and frozen, so a lookup doesn't check them again. A table that isn't frozen is checked on every
// call, since its owner can still change it.
const checked = new WeakSet<object>()

/**
 * Refuses an ages table the lookups can't read safely, listing every problem in one message.
 *
 * - The table must be a plain object with at least one entry. `null`, a number, a boolean, an array, a function or an
 *   empty object would otherwise send every place to the 13 and 18 default, or make every sign-up throw.
 * - Every key must be upper-case and shaped like `CC` or `CC-REGION`. Lookups upper-case the country and region, so a
 *   key such as "au-xx" or " US " is never matched, and its place falls back to the country's rule, which can give
 *   lower ages.
 * - Every entry must give `consent` and `majority` as whole numbers from 0 to 130, with `majority` no lower than
 *   `consent`.
 *
 * `undefined` means the built-in table and passes. The plugin runs this at start-up, and every exported lookup runs it
 * on the table it is given.
 */
export function assertAgesKeys(ages: unknown): void {
  if (ages === undefined) return
  if (typeof ages === 'object' && ages !== null && checked.has(ages)) return
  if (!isPlainObject(ages)) {
    const what = ages === null ? 'null' : Array.isArray(ages) ? 'an array' : `a ${typeof ages}`
    throw new Error(`age-gate: the ages table must be an object of places and their ages, not ${what}. Leave it out to use the built-in table.`)
  }
  const keys = Object.keys(ages)
  if (!keys.length) throw new Error('age-gate: the ages table is empty, so every place would get the 13 and 18 default. Leave it out to use the built-in table.')
  const bad: string[] = []
  for (const key of keys) {
    if (!KEY_SHAPE.test(key)) {
      const fixed = key.trim().toUpperCase()
      bad.push(
        KEY_SHAPE.test(fixed)
          ? `age-gate: the ages table key ${JSON.stringify(key)} must be upper-case with no spaces (${JSON.stringify(fixed)}); other keys are never matched.`
          : `age-gate: the ages table key ${JSON.stringify(key)} must look like "CC" or "CC-REGION", upper-case, with no spaces; other keys are never matched.`,
      )
    }
    const rule = ages[key]
    if (!isPlainObject(rule) || !isAge(rule.consent) || !isAge(rule.majority) || rule.majority < rule.consent) {
      bad.push(`age-gate: the ages table entry ${JSON.stringify(key)} must give consent and majority as whole numbers from 0 to 130, with majority no lower than consent.`)
    }
  }
  if (bad.length) throw new Error(bad.join('\n'))
  if (Object.isFrozen(ages) && Object.values(ages).every((r) => Object.isFrozen(r))) checked.add(ages)
}

/**
 * A checked, frozen copy of an ages table, made once at start-up, so later changes to the host's own object can't
 * change the ages the plugin uses. `undefined` gives the built-in table.
 */
export function freezeAges(ages: unknown): Record<string, AgeRule> {
  if (ages === undefined) return AGES
  assertAgesKeys(ages)
  const copy: Record<string, AgeRule> = {}
  for (const [key, rule] of Object.entries(ages as Record<string, AgeRule>)) copy[key] = Object.freeze({ ...rule })
  Object.freeze(copy)
  checked.add(copy)
  return copy
}

// The built-in table is frozen too, so nothing can change it at run time.
for (const rule of Object.values(AGES)) Object.freeze(rule)
Object.freeze(AGES)
checked.add(AGES)

/** The highest age of majority anywhere in the table: the cap on how long anyone stays a minor. */
export const maxMajority = (ages: Record<string, AgeRule> = AGES) => {
  assertAgesKeys(ages)
  return Math.max(DEFAULT_RULE.majority, ...Object.values(ages).map((a) => a.majority))
}
