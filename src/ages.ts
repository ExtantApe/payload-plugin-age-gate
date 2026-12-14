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
  MT: EU(13), NL: EU(16), PL: EU(16), PT: EU(13), RO: EU(16), SK: EU(16), SI: { ...EU(15), note: 'ZVOP-2 article 8(1), read on pisrs.si 2026-12-11' }, ES: EU(14), SE: EU(13),
  // European Economic Area and nearby
  NO: { consent: 13, majority: 18, note: 'Personal Data Act section 5, read on lovdata.no 2026-12-11' }, IS: { consent: 13, majority: 18 }, LI: { consent: 16, majority: 18 }, CH: { consent: 16, majority: 18, note: 'our own default: the FADP sets no age' },
  GB: { consent: 13, majority: 18, note: 'UK GDPR' },
  // Americas
  US: { consent: 13, majority: 18, note: 'COPPA; majority varies by state' },
  'US-AL': { consent: 13, majority: 19 }, 'US-NE': { consent: 13, majority: 19 }, 'US-MS': { consent: 13, majority: 21 },
  CA: { consent: 13, majority: 18, note: 'majority 19 in some provinces' },
  'CA-BC': { consent: 13, majority: 19 }, 'CA-NB': { consent: 13, majority: 19 }, 'CA-NL': { consent: 13, majority: 19 }, 'CA-NS': { consent: 13, majority: 19 }, 'CA-NT': { consent: 13, majority: 19 }, 'CA-NU': { consent: 13, majority: 19 }, 'CA-YT': { consent: 13, majority: 19 },
  MX: { consent: 13, majority: 18 }, BR: { consent: 17, majority: 18, note: 'Law 15.211/2025 art. 24 links accounts up to 16 to a guardian, so 17 is the first age without that link; our reading, not a consent age in the law' },
  'CA-QC': { consent: 14, majority: 18, note: 'Quebec private-sector privacy act, parental consent under 14' },
  AR: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  // Asia and Pacific
  JP: { consent: 13, majority: 18 }, KR: { consent: 14, majority: 19 }, TW: { consent: 13, majority: 18 }, CN: { consent: 14, majority: 18 },
  IN: { consent: 18, majority: 18, note: 'DPDP Act 2023: a child is under 18, parental consent' },
  PH: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  MY: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  HK: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  TH: { consent: 13, majority: 20 }, ID: { consent: 18, majority: 21, note: 'PP 17/2025 art. 21: every tier under 18 needs a parent' }, SG: { consent: 13, majority: 21, note: 'consent from PDPC guidance, not statute; 21 is unsourced' }, VN: { consent: 16, majority: 18, note: 'no statutory consent age; 16 is the Law on Children definition' },
  AU: { consent: 13, majority: 18 }, NZ: { consent: 13, majority: 20, note: 'Age of Majority Act 1970 may set 20; the higher is used' },
  // Middle East and Africa
  AE: { consent: 13, majority: 18, note: 'majority 18 from 1 June 2026; no consent age found, 13 is the plugin minimum' },
  IL: { consent: 13, majority: 18, note: 'no digital-consent statute; 13 is the plugin minimum' },
  ZA: { consent: 18, majority: 18, note: 'POPIA: a child is under 18, consent of a competent person' },
  // Others
  RU: { consent: 14, majority: 18 }, UA: { consent: 14, majority: 18, note: 'our own default: the data law sets no age' },
}

/**
 * The rule for a place: the region's if given and listed, else the country's. Protective by default (kids first):
 * when a country has regional rules and no region is given, the highest consent and majority among them is used.
 */
export function ruleFor(country: string, region?: string | null, ages: Record<string, AgeRule> = AGES): AgeRule {
  ages = readAges(ages)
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

/** The youngest anyone may sign up anywhere (owner, 2026-11-10: 13 and up). No consent age or minimum goes below it. */
export const YOUNGEST = 13

const isWhole = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi

/** Refuses a `minimumAge` that isn't a whole number from 13 to 130. `undefined` means 13. */
export function assertMinimumAge(minimumAge: unknown): void {
  if (minimumAge === undefined || isWhole(minimumAge, YOUNGEST, 130)) return
  throw new Error(`age-gate: minimumAge must be a whole number from ${YOUNGEST} to 130, not ${typeof minimumAge === 'number' ? String(minimumAge) : typeof minimumAge}. Leave it out for ${YOUNGEST}.`)
}

// Tables this module made, already checked and frozen: the built-in one and every copy `readAges` returns.
const ours = new WeakSet<object>()

/** An own property read without running any code of the table's: a plain, enumerable value, or undefined. */
const dataOf = (o: object, key: string | symbol): { ok: true; value: unknown } | { ok: false } => {
  const d = Object.getOwnPropertyDescriptor(o, key)
  return d && 'value' in d && d.enumerable ? { ok: true, value: d.value } : { ok: false }
}

/**
 * Reads an ages table once into a checked, frozen copy, listing every problem in one message. The lookups and the
 * plugin use the copy, never the object they were given, so what was checked is what is used.
 *
 * - The table must be a plain object with at least one entry. `null`, a number, a boolean, an array, a function or an
 *   empty object would otherwise send every place to the 13 and 18 default, or make every sign-up throw.
 * - Every key must be upper-case and shaped like `CC` or `CC-REGION`. Lookups upper-case the country and region, so a
 *   key such as "au-xx" or " US " is never matched, and its place falls back to the country's rule, which can give
 *   lower ages. A symbol key, a hidden (non-enumerable) key or a getter is refused too.
 * - Every entry must be a plain object of data (no getters) giving `consent` as a whole number from 13 to 130 and
 *   `majority` as a whole number from `consent` to 130. `note`, if given, must be a string.
 *
 * `undefined` gives the built-in table.
 */
export function readAges(ages: unknown): Record<string, AgeRule> {
  if (ages === undefined) return AGES
  if (typeof ages === 'object' && ages !== null && ours.has(ages)) return ages as Record<string, AgeRule>
  if (!isPlainObject(ages)) {
    const what = ages === null ? 'null' : Array.isArray(ages) ? 'an array' : `a ${typeof ages}`
    throw new Error(`age-gate: the ages table must be an object of places and their ages, not ${what}. Leave it out to use the built-in table.`)
  }
  const keys = Reflect.ownKeys(ages)
  if (!keys.length) throw new Error('age-gate: the ages table is empty, so every place would get the 13 and 18 default. Leave it out to use the built-in table.')
  const bad: string[] = []
  const copy: Record<string, AgeRule> = Object.create(null)
  for (const key of keys) {
    if (typeof key === 'symbol') {
      bad.push(`age-gate: the ages table has a symbol key (${String(key)}); keys must be "CC" or "CC-REGION".`)
      continue
    }
    const name = JSON.stringify(key)
    if (!KEY_SHAPE.test(key)) {
      const fixed = key.trim().toUpperCase()
      bad.push(
        KEY_SHAPE.test(fixed)
          ? `age-gate: the ages table key ${name} must be upper-case with no spaces (${JSON.stringify(fixed)}); other keys are never matched.`
          : `age-gate: the ages table key ${name} must look like "CC" or "CC-REGION", upper-case, with no spaces; other keys are never matched.`,
      )
    }
    const entry = dataOf(ages, key)
    if (!entry.ok) {
      bad.push(`age-gate: the ages table entry ${name} must be a plain, visible value, not a getter or a hidden property.`)
      continue
    }
    const rule = entry.value
    const fields = isPlainObject(rule) ? Reflect.ownKeys(rule).map((k) => [k, dataOf(rule, k)] as const) : null
    const get = (k: string) => fields?.find(([f]) => f === k)?.[1]
    const consent = get('consent')
    const majority = get('majority')
    const note = get('note')
    if (
      !fields ||
      fields.some(([, d]) => !d.ok) ||
      !consent?.ok ||
      !majority?.ok ||
      !isWhole(consent.value, YOUNGEST, 130) ||
      !isWhole(majority.value, consent.value, 130) ||
      (note !== undefined && (!note.ok || (note.value !== undefined && typeof note.value !== 'string')))
    ) {
      bad.push(`age-gate: the ages table entry ${name} must be a plain object with consent as a whole number from ${YOUNGEST} to 130 and majority from consent to 130, with no getters.`)
      continue
    }
    const value: AgeRule = { consent: consent.value, majority: majority.value as number }
    if (note?.ok && typeof note.value === 'string') value.note = note.value
    copy[key] = Object.freeze(value)
  }
  if (bad.length) throw new Error(bad.join('\n'))
  Object.freeze(copy)
  ours.add(copy)
  return copy
}

/** Refuses an ages table `readAges` would refuse. */
export function assertAgesKeys(ages: unknown): void {
  readAges(ages)
}

/** The checked, frozen copy the plugin keeps from start-up. The same as `readAges`. */
export const freezeAges = readAges

// The built-in table is frozen too, so nothing can change it at run time.
for (const rule of Object.values(AGES)) Object.freeze(rule)
Object.freeze(AGES)
ours.add(AGES)

/** The highest age of majority anywhere in the table: the cap on how long anyone stays a minor. */
export const maxMajority = (ages: Record<string, AgeRule> = AGES) => {
  return Math.max(DEFAULT_RULE.majority, ...Object.values(readAges(ages)).map((a) => a.majority))
}
