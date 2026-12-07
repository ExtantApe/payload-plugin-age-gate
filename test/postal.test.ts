import { describe, expect, it } from 'vitest'

import { AGES, ageGateCheck, blockCookie, blockedUntil, hasRegions, isListed, regionFromPostal, ruleFor, ruleForPostal, tickAge, tickBlockUntil } from '../src/index.js'

const secret = 's'.repeat(40)
const req = { headers: new Headers() }
const y = new Date().getUTCFullYear()
const check = ageGateCheck({ secret })

describe('postal codes to regions', () => {
  it('maps US ZIP codes to the three states whose majority differs, at the edges of each range', () => {
    const region = (zip: string) => (regionFromPostal('US', zip) as { region: string | null }).region
    for (const z of ['35004', '35299', '35401', '36999']) expect(region(z), z).toBe('AL')
    for (const z of ['68001', '68199', '68301', '69399']) expect(region(z), z).toBe('NE')
    for (const z of ['38601', '39201', '39776', '39701-1234']) expect(region(z), z).toBe('MS')
    // Next to the ranges: Tennessee, Georgia, Kansas, Iowa, Texas, an unused prefix.
    for (const z of ['38501', '37201', '39800', '35300', '34999', '37000', '67999', '68200', '69400', '77001', '10001', '99950']) expect(region(z), z).toBeNull()
  })

  it('refuses a US code that is not a ZIP or ZIP+4', () => {
    for (const z of ['', '1234', '123456', 'ABCDE', '77001-12', '77 001', ' ', null, undefined, 77001, {}, ['77001']]) expect(regionFromPostal('US', z).valid, String(z)).toBe(false)
  })

  it('maps Canadian codes by first letter, with or without the space', () => {
    const expected: Record<string, string> = { A: 'NL', B: 'NS', C: 'PE', E: 'NB', G: 'QC', H: 'QC', J: 'QC', K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON', R: 'MB', S: 'SK', T: 'AB', V: 'BC', X: 'NT', Y: 'YT' }
    for (const [letter, region] of Object.entries(expected)) {
      expect(regionFromPostal('CA', `${letter}1A 1A1`)).toEqual({ valid: true, region })
      expect(regionFromPostal('ca', `${letter.toLowerCase()}1a1a1`)).toEqual({ valid: true, region })
    }
    for (const z of ['D1A 1A1', 'F1A 1A1', 'I1A 1A1', 'O1A 1A1', 'Q1A 1A1', 'U1A 1A1', 'W1A 1A1', 'Z1A 1A1', '1A1 A1A', 'K1A', '', 'K1A 1A12']) expect(regionFromPostal('CA', z).valid, z).toBe(false)
  })

  it('gives X the higher age where the table separates the two territories', () => {
    expect(regionFromPostal('CA', 'X0A 0A0', { ...AGES, 'CA-NU': { consent: 13, majority: 21 } })).toEqual({ valid: true, region: 'NU' })
    expect(regionFromPostal('CA', 'X0A 0A0')).toEqual({ valid: true, region: 'NT' })
  })

  it('accepts a short code for other countries and gives no region', () => {
    expect(regionFromPostal('GB', 'SW1A 1AA')).toEqual({ valid: true, region: null })
    for (const z of ['', 'A', 'x'.repeat(13), null, 5]) expect(regionFromPostal('GB', z).valid, String(z)).toBe(false)
  })
})

describe('the rule for a postal code', () => {
  it('gives a US visitor their own state, not the highest', () => {
    expect(ruleFor('US').majority).toBe(21)
    expect(ruleForPostal('US', '77001').rule.majority).toBe(18)
    expect(ruleForPostal('US', '35004').rule.majority).toBe(19)
    expect(ruleForPostal('US', '68001').rule.majority).toBe(19)
    expect(ruleForPostal('US', '39201').rule.majority).toBe(21)
    expect(ruleForPostal('CA', 'V6B 1A1').rule.majority).toBe(19)
    expect(ruleForPostal('CA', 'M5V 1A1').rule.majority).toBe(18)
  })

  it('falls back to the highest age when the code is missing or unreadable, and says so', () => {
    for (const z of [undefined, '', 'nonsense']) {
      const r = ruleForPostal('US', z)
      expect(r.rule.majority, String(z)).toBe(21)
      expect(r.valid).toBe(false)
    }
  })

  it('labels a country the table does not know, which gets 13 and 18', () => {
    expect(isListed('US')).toBe(true)
    expect(isListed('xx')).toBe(false)
    const r = ruleForPostal('XX', '12345')
    expect(r).toMatchObject({ listed: false, valid: true, rule: { consent: 13, majority: 18 } })
    expect(hasRegions('US')).toBe(true)
    expect(hasRegions('GB')).toBe(false)
  })

  it('names the tick box age', () => {
    expect(tickAge('GB', 'SW1A 1AA')).toBe(18)
    expect(tickAge('US', '36104')).toBe(19)
    expect(tickAge('US', '39201')).toBe(21)
    expect(tickAge('US', undefined)).toBe(21)
  })
})

describe('the check with country and postal code', () => {
  it('requires a country on the tick path, before anything passes', () => {
    for (const country of [undefined, '', 'USA', '1', null, {}]) {
      const r = check({ answers: { country, postalCode: '77001', ofAge: true }, req })
      expect(r?.code, String(country)).toBe('invalid')
      expect(r?.setCookies).toBeUndefined()
    }
  })

  it('requires a postal code where the table has regions, and refuses an unreadable one', () => {
    expect(check({ answers: { country: 'US', ofAge: true }, req })?.code).toBe('invalid')
    expect(check({ answers: { country: 'CA', ofAge: true }, req })?.code).toBe('invalid')
    for (const postalCode of ['1234', 'abcde', 12345, {}]) expect(check({ answers: { country: 'US', postalCode, ofAge: true }, req })?.code, String(postalCode)).toBe('invalid')
    expect(check({ answers: { country: 'US', postalCode: '99999999', ofAge: true }, req })?.refuse).toBe('Check your postal code.')
  })

  it('does not need a postal code in a country with no regional rules, and a bad one is still refused', () => {
    expect(check({ answers: { country: 'GB', ofAge: true }, req })).toBeUndefined()
    expect(check({ answers: { country: 'GB', postalCode: 'SW1A 1AA', ofAge: true }, req })).toBeUndefined()
    expect(check({ answers: { country: 'GB', postalCode: 'x', ofAge: true }, req })?.code).toBe('invalid')
  })

  it('accepts a region the host worked out in place of a postal code', () => {
    expect(check({ answers: { country: 'US', region: 'TX', ofAge: true }, req })).toBeUndefined()
  })

  it('applies the state of the postal code to birth answers: 20 is an adult in Texas and Alabama, a minor in Mississippi', () => {
    const born = { birthYear: y - 20, birthMonth: 1 }
    expect(check({ answers: { country: 'US', postalCode: '77001', ...born }, req })).toBeUndefined()
    expect(check({ answers: { country: 'US', postalCode: '35004', ...born }, req })).toBeUndefined()
    const ms = check({ answers: { country: 'US', postalCode: '39201', ...born }, req })
    expect(ms?.flag).toBe('minor')
    expect(ms?.userData?.minorUntil).toBe(`${y + 2}-01`)
    // 18 is a minor in Alabama and an adult in Texas.
    const eighteen = { birthYear: y - 18, birthMonth: 1 }
    expect(check({ answers: { country: 'US', postalCode: '35004', ...eighteen }, req })?.flag).toBe('minor')
    expect(check({ answers: { country: 'US', postalCode: '77001', ...eighteen }, req })).toBeUndefined()
  })

  it('takes the higher age when a region and a postal code disagree', () => {
    const born = { birthYear: y - 20, birthMonth: 1 }
    expect(check({ answers: { country: 'US', region: 'MS', postalCode: '77001', ...born }, req })?.flag).toBe('minor')
    expect(check({ answers: { country: 'US', region: 'TX', postalCode: '39201', ...born }, req })?.flag).toBe('minor')
  })

  it('treats an unlisted country as 13 and 18, and still blocks under 13', () => {
    expect(check({ answers: { country: 'XX', ofAge: true }, req })).toBeUndefined()
    expect(check({ answers: { country: 'XX', birthYear: y - 15, birthMonth: 1 }, req })?.flag).toBe('minor')
    const young = check({ answers: { country: 'XX', birthYear: y - 10, birthMonth: 1 }, req })
    expect(young?.code).toBe('too-young')
    expect(young?.setCookies).toHaveLength(1)
  })

  it('a refused under-13 who then ticks is blocked, with the postal code and all', () => {
    const young = check({ answers: { country: 'US', postalCode: '77001', birthYear: y - 10, birthMonth: 1 }, req })
    expect(young?.code).toBe('too-young')
    const cookie = young!.setCookies![0]!.split(';')[0]!
    const again = check({ answers: { country: 'US', postalCode: '39201', ofAge: true }, req: { headers: new Headers({ cookie }) } })
    expect(again?.code).toBe('blocked')
    // The same child with no postal code and the cookie is still refused, not passed.
    expect(check({ answers: { country: 'GB', ofAge: true }, req: { headers: new Headers({ cookie }) } })?.code).toBe('blocked')
  })

  it('a tick-only adult gets no cookie, no flag and no stored data', () => {
    expect(check({ answers: { country: 'US', postalCode: '77001', ofAge: true }, req })).toBeUndefined()
  })
})

describe('the date a tick-only refusal blocks until', () => {
  it('is January of next year, which the block cookie holds and reads back', () => {
    const now = new Date('2026-12-07T12:00:00Z')
    expect(tickBlockUntil(now)).toBe('2027-01')
    const cookie = blockCookie(secret, tickBlockUntil(now)).split(';')[0]!
    expect(blockedUntil(secret, cookie, now)).toBe('2027-01')
    expect(blockedUntil(secret, cookie, new Date('2027-01-02T00:00:00Z'))).toBeNull()
    expect(tickBlockUntil(new Date('2026-01-01T00:00:00Z'))).toBe('2027-01')
    expect(tickBlockUntil(new Date('2026-12-31T23:59:59Z'))).toBe('2027-01')
  })
})

describe('unlisted countries are logged by code only', () => {
  const logged = (): { req: { headers: Headers; payload: { logger: { warn: (m: string) => void } } }; messages: string[] } => {
    const messages: string[] = []
    return { req: { headers: new Headers(), payload: { logger: { warn: (m: string) => void messages.push(m) } } }, messages }
  }
  it('still applies 13 and 18, and warns once per country with nothing but the code', () => {
    const c = ageGateCheck({ secret })
    const { req, messages } = logged()
    expect(c({ answers: { country: 'xx', ofAge: true }, req })).toBeUndefined()
    expect(c({ answers: { country: 'XX', birthYear: y - 15, birthMonth: 1, postalCode: 'secret-code' }, req })?.flag).toBe('minor')
    expect(c({ answers: { country: 'QQ', ofAge: true }, req })).toBeUndefined()
    expect(messages).toHaveLength(2)
    expect(messages[0]).toContain('XX')
    expect(messages.join(' ')).not.toMatch(/secret-code|birth|20\d\d/)
  })
  it('does not warn for a listed country, and a throwing logger changes nothing', () => {
    const c = ageGateCheck({ secret })
    const { req, messages } = logged()
    c({ answers: { country: 'GB', ofAge: true }, req })
    c({ answers: { country: 'VN', ofAge: true }, req })
    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain('VN')
    const bad = { headers: new Headers(), payload: { logger: { warn: () => { throw new Error('log down') } } } }
    expect(ageGateCheck({ secret })({ answers: { country: 'VN', ofAge: true }, req: bad })).toBeUndefined()
    expect(ageGateCheck({ secret })({ answers: { country: 'VN', birthYear: y - 10, birthMonth: 1 }, req: bad })?.code).toBe('too-young')
  })
  it('uses the host table: a country the host adds is not logged', () => {
    const { req, messages } = logged()
    ageGateCheck({ secret, ages: { ...AGES, VN: { consent: 13, majority: 18 } } })({ answers: { country: 'VN', ofAge: true }, req })
    expect(messages).toHaveLength(0)
  })
})

describe('the ages table', () => {
  const EU_CONSENT: Record<string, number> = { AT: 14, BE: 13, BG: 14, HR: 16, CY: 14, CZ: 15, DK: 13, EE: 13, FI: 13, FR: 15, DE: 16, GR: 15, HU: 16, IE: 16, IT: 14, LV: 13, LT: 14, LU: 16, MT: 13, NL: 16, PL: 16, PT: 13, RO: 16, SK: 16, SI: 16, ES: 14, SE: 13 }
  it('covers every EU member with its Article 8 age, and the EEA and the UK', () => {
    expect(Object.keys(EU_CONSENT)).toHaveLength(27)
    for (const [c, age] of Object.entries(EU_CONSENT)) expect(AGES[c], c).toMatchObject({ consent: age, majority: 18 })
    for (const c of ['IS', 'LI', 'GB']) expect(isListed(c), c).toBe(true)
    expect(AGES.NO).toMatchObject({ consent: 15 })
  })
  it('covers the named markets, every consent age between 13 and 18', () => {
    for (const c of ['AE', 'JP', 'KR', 'CN', 'IN', 'SG', 'ID', 'PH', 'TH', 'MY', 'TW', 'HK', 'AU', 'NZ', 'BR', 'MX', 'AR', 'ZA', 'IL', 'US', 'CA']) {
      expect(isListed(c), c).toBe(true)
      expect(AGES[c]!.consent, c).toBeGreaterThanOrEqual(13)
      expect(AGES[c]!.consent, c).toBeLessThanOrEqual(AGES[c]!.majority)
    }
    expect(AGES.IN).toMatchObject({ consent: 18 })
    // Where sources split or point higher, the higher age is used.
    expect(AGES.NZ).toMatchObject({ majority: 20 })
    expect(AGES.BR).toMatchObject({ consent: 16 })
    expect(AGES.ID).toMatchObject({ consent: 16 })
    expect(AGES.AE).toMatchObject({ consent: 13, majority: 18 })
    expect(isListed('AE')).toBe(true)
    expect(AGES.ZA).toMatchObject({ consent: 18 })
  })
  it('leaves the places with no confident source unlisted, so they get the defaults', () => {
    for (const c of ['VN', 'SA']) {
      expect(isListed(c), c).toBe(false)
      expect(ruleFor(c)).toEqual({ consent: 13, majority: 18 })
    }
  })
  it('gives Quebec 14, and a Quebec postal code finds it', () => {
    expect(ruleForPostal('CA', 'H2Y 1A1').rule).toMatchObject({ consent: 14, majority: 18 })
    expect(ruleForPostal('CA', 'M5V 1A1').rule).toMatchObject({ consent: 13 })
    expect(check({ answers: { country: 'CA', postalCode: 'H2Y 1A1', birthYear: y - 13, birthMonth: 1 }, req })?.code).toBe('too-young')
    expect(check({ answers: { country: 'CA', postalCode: 'M5V 1A1', birthYear: y - 14, birthMonth: 1 }, req })?.flag).toBe('minor')
  })
  it('blocks a 16-year-old in India and South Africa, and passes a 20-year-old', () => {
    for (const country of ['IN', 'ZA']) {
      expect(check({ answers: { country, birthYear: y - 16, birthMonth: 1 }, req })?.code, country).toBe('too-young')
      expect(check({ answers: { country, birthYear: y - 20, birthMonth: 1 }, req }), country).toBeUndefined()
    }
  })
  it('uses the higher age where the evidence split: Brazil 15 is refused, New Zealand 19 is a minor, Norway 14 is refused', () => {
    expect(check({ answers: { country: 'BR', birthYear: y - 15, birthMonth: 1 }, req })?.code).toBe('too-young')
    expect(check({ answers: { country: 'NZ', birthYear: y - 19, birthMonth: 1 }, req })?.flag).toBe('minor')
    expect(check({ answers: { country: 'NO', birthYear: y - 14, birthMonth: 1 }, req })?.code).toBe('too-young')
    expect(check({ answers: { country: 'SI', birthYear: y - 15, birthMonth: 1 }, req })?.code).toBe('too-young')
  })
  it('needs no postal code where a country has no regions', () => {
    for (const country of ['IN', 'JP', 'DE', 'BR', 'VN', 'AE']) expect(check({ answers: { country, ofAge: true }, req }), country).toBeUndefined()
  })
})
