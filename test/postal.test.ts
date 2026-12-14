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
    const eighteen = { birthYear: y - 19, birthMonth: 12 }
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

describe('a region and a postal code that disagree', () => {
  // Born in December of y - age - 1 is exactly `age` for the whole of year y, whatever month the suite runs in (a birthMonth of 1 broke every January).
  const at = (age: number) => ({ birthYear: y - age - 1, birthMonth: 12 })
  const ca = (region: string, postalCode: string, age: number) => check({ answers: { country: 'CA', region, postalCode, ...at(age) }, req })
  const us = (region: string, postalCode: string, age: number) => check({ answers: { country: 'US', region, postalCode, ...at(age) }, req })
  // Made-up codes: H Quebec (consent 14, majority 18), M Ontario (13 and 18), V British Columbia (13 and 19).
  const QC = 'H2Y 1A1'
  const ON = 'M5V 1A1'
  const BC = 'V6B 1A1'

  it('refuses a 13-year-old when either one says Quebec, whichever way round', () => {
    for (const [region, code] of [['QC', ON], ['ON', QC], ['BC', QC], ['QC', BC]] as const) {
      const r = ca(region, code, 13)
      expect(r?.code, `${region} ${code}`).toBe('too-young')
      expect(r?.setCookies, `${region} ${code}`).toHaveLength(1)
      expect(ca(region, code, 14)?.flag, `${region} ${code}`).toBe('minor')
    }
    // Where neither says Quebec, 13 is still old enough to consent.
    expect(ca('ON', BC, 13)?.flag).toBe('minor')
    expect(ca('BC', ON, 13)?.flag).toBe('minor')
  })

  it('keeps an 18-year-old a minor when either one says a province with majority 19', () => {
    for (const [region, code] of [['BC', ON], ['ON', BC], ['BC', QC], ['QC', BC]] as const) {
      const r = ca(region, code, 18)
      expect(r?.flag, `${region} ${code}`).toBe('minor')
      expect(r?.userData?.minorUntil, `${region} ${code}`).toBe(`${y + 1}-01`)
      expect(ca(region, code, 19), `${region} ${code}`).toBeUndefined()
    }
    expect(ca('ON', QC, 18)).toBeUndefined()
  })

  it('takes each age from the stricter place: Quebec and British Columbia together give 14 and 19', () => {
    for (const [region, code] of [['QC', BC], ['BC', QC]] as const) {
      expect(ca(region, code, 13)?.code).toBe('too-young')
      expect(ca(region, code, 14)?.flag).toBe('minor')
      expect(ca(region, code, 18)?.flag).toBe('minor')
      expect(ca(region, code, 19)).toBeUndefined()
    }
  })

  it('takes the higher US age of majority whichever answer carries it', () => {
    // Alabama (19) against Texas (18), both ways round.
    expect(us('TX', '35004', 18)?.flag).toBe('minor')
    expect(us('AL', '77001', 18)?.flag).toBe('minor')
    expect(us('TX', '77001', 18)).toBeUndefined()
    // Mississippi (21) against Alabama (19) and Nebraska (19), both ways round.
    for (const [region, zip] of [['AL', '39201'], ['MS', '35004'], ['NE', '39201'], ['MS', '68001']] as const) {
      expect(us(region, zip, 20)?.flag, `${region} ${zip}`).toBe('minor')
      expect(us(region, zip, 21), `${region} ${zip}`).toBeUndefined()
    }
    expect(us('AL', '68001', 19)).toBeUndefined()
  })

  it('applies a host table the same way, each age from the stricter place', () => {
    // A host raises consent in Alabama and keeps Mississippi at 13 and 21.
    const c = ageGateCheck({ secret, ages: { ...AGES, 'US-AL': { consent: 16, majority: 19 } } })
    const run = (region: string, postalCode: string, age: number) => c({ answers: { country: 'US', region, postalCode, ...at(age) }, req })
    for (const [region, zip] of [['AL', '39201'], ['MS', '35004']] as const) {
      expect(run(region, zip, 15)?.code, `${region} ${zip}`).toBe('too-young')
      expect(run(region, zip, 20)?.flag, `${region} ${zip}`).toBe('minor')
    }
  })
})

describe('a region the postal code lookup does not know', () => {
  const at = (age: number) => ({ birthYear: y - age - 1, birthMonth: 12 })
  // A host adds two Australian regions and a US state. The lookup maps none of them. All codes are made up.
  const ages = { ...AGES, 'AU-XX': { consent: 16, majority: 18 }, 'AU-YY': { consent: 13, majority: 21 }, 'US-CA': { consent: 16, majority: 18 } }
  const c = ageGateCheck({ secret, ages })

  it('gives a valid code it cannot place the highest consent age and the highest majority of the regions', () => {
    expect(ruleForPostal('AU', '2000', ages)).toMatchObject({ valid: true, mapped: false, region: null, rule: { consent: 16, majority: 21 } })
    expect(tickAge('AU', '2000', ages)).toBe(21)
    expect(c({ answers: { country: 'AU', postalCode: '2000', ...at(15) }, req })?.code).toBe('too-young')
    expect(c({ answers: { country: 'AU', postalCode: '2000', ...at(16) }, req })?.flag).toBe('minor')
    expect(c({ answers: { country: 'AU', postalCode: '2000', ...at(20) }, req })?.flag).toBe('minor')
    expect(c({ answers: { country: 'AU', postalCode: '2000', ...at(21) }, req })).toBeUndefined()
    // Without the host's regions the same code gets Australia's own 13 and 18.
    expect(ruleForPostal('AU', '2000')).toMatchObject({ valid: true, mapped: true, rule: { consent: 13, majority: 18 } })
    expect(check({ answers: { country: 'AU', postalCode: '2000', ...at(15) }, req })?.flag).toBe('minor')
  })

  it('does the same for a US ZIP outside the three states it maps, and still places those three', () => {
    // 90210 could be in the host's state, so it takes 16 from it and 21 from Mississippi.
    expect(ruleForPostal('US', '90210', ages)).toMatchObject({ valid: true, mapped: false, rule: { consent: 16, majority: 21 } })
    expect(c({ answers: { country: 'US', postalCode: '90210', ...at(15) }, req })?.code).toBe('too-young')
    expect(c({ answers: { country: 'US', postalCode: '77001', ...at(15) }, req })?.code).toBe('too-young')
    expect(c({ answers: { country: 'US', postalCode: '90210', ...at(20) }, req })?.flag).toBe('minor')
    expect(tickAge('US', '90210', ages)).toBe(21)
    // An Alabama ZIP is certainly Alabama: 13 and 19.
    expect(ruleForPostal('US', '35004', ages)).toMatchObject({ mapped: true, region: 'AL', rule: { consent: 13, majority: 19 } })
    expect(c({ answers: { country: 'US', postalCode: '35004', ...at(15) }, req })?.flag).toBe('minor')
    expect(c({ answers: { country: 'US', postalCode: '35004', ...at(19) }, req })).toBeUndefined()
    // With the default table every US region is one the lookup knows, so Texas keeps 18.
    expect(ruleForPostal('US', '90210')).toMatchObject({ mapped: true, rule: { consent: 13, majority: 18 } })
  })

  it('still requires a postal code or a region for that country, and refuses a code it cannot read', () => {
    expect(c({ answers: { country: 'AU', ofAge: true }, req })?.code).toBe('invalid')
    expect(c({ answers: { country: 'AU', postalCode: 'x', ...at(30) }, req })?.code).toBe('invalid')
    expect(ruleForPostal('AU', '', ages)).toMatchObject({ valid: false, mapped: false, rule: { consent: 16, majority: 21 } })
  })

  it('never lets a region lower the ages of a code it cannot place, and takes a region given alone as the host\'s answer', () => {
    const run = (country: string, region: string, postalCode: string, age: number) => c({ answers: { country, region, postalCode, ...at(age) }, req })
    const alone = (country: string, region: string, age: number) => c({ answers: { country, region, ...at(age) }, req })
    // AU-YY has consent 13 and AU-XX majority 18, but a code that can't be placed gives 16 and 21 whatever region comes with it.
    expect(run('AU', 'YY', '2000', 15)?.code).toBe('too-young')
    expect(run('AU', 'XX', '2000', 18)?.flag).toBe('minor')
    expect(run('AU', 'XX', '2000', 21)).toBeUndefined()
    expect(run('US', 'CA', '90210', 15)?.code).toBe('too-young')
    expect(run('US', 'CA', '90210', 18)?.flag).toBe('minor')
    // A region the host worked out and passed with no postal code keeps its exact ages.
    expect(alone('AU', 'YY', 15)?.flag).toBe('minor')
    expect(alone('AU', 'XX', 18)).toBeUndefined()
    expect(alone('US', 'CA', 18)).toBeUndefined()
    // A code that is placed still counts against the region: the host's state with a Mississippi ZIP gives 16 and 21.
    expect(run('US', 'CA', '39201', 15)?.code).toBe('too-young')
    expect(run('US', 'CA', '39201', 20)?.flag).toBe('minor')
  })

  it('gives a territory code the higher of each age where a host separates the two territories', () => {
    const split = { ...AGES, 'CA-NT': { consent: 13, majority: 19 }, 'CA-NU': { consent: 16, majority: 19 } }
    expect(ruleForPostal('CA', 'X0A 0A0', split).rule).toEqual({ consent: 16, majority: 19 })
    expect(ageGateCheck({ secret, ages: split })({ answers: { country: 'CA', postalCode: 'X0A 0A0', ...at(15) }, req })?.code).toBe('too-young')
    expect(ruleForPostal('CA', 'X0A 0A0').rule).toMatchObject({ consent: 13, majority: 19 })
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
    c({ answers: { country: 'SA', ofAge: true }, req })
    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain('SA')
    const bad = { headers: new Headers(), payload: { logger: { warn: () => { throw new Error('log down') } } } }
    expect(ageGateCheck({ secret })({ answers: { country: 'SA', ofAge: true }, req: bad })).toBeUndefined()
    expect(ageGateCheck({ secret })({ answers: { country: 'SA', birthYear: y - 10, birthMonth: 1 }, req: bad })?.code).toBe('too-young')
  })
  it('uses the host table: a country the host adds is not logged', () => {
    const { req, messages } = logged()
    ageGateCheck({ secret, ages: { ...AGES, SA: { consent: 13, majority: 18 } } })({ answers: { country: 'SA', ofAge: true }, req })
    expect(messages).toHaveLength(0)
  })
})

describe('the ages table', () => {
  const EU_CONSENT: Record<string, number> = { AT: 14, BE: 13, BG: 14, HR: 16, CY: 14, CZ: 15, DK: 13, EE: 13, FI: 13, FR: 15, DE: 16, GR: 15, HU: 16, IE: 16, IT: 14, LV: 13, LT: 14, LU: 16, MT: 13, NL: 16, PL: 16, PT: 13, RO: 16, SK: 16, SI: 15, ES: 14, SE: 13 }
  it('covers every EU member with its Article 8 age, and the EEA and the UK', () => {
    expect(Object.keys(EU_CONSENT)).toHaveLength(27)
    for (const [c, age] of Object.entries(EU_CONSENT)) expect(AGES[c], c).toMatchObject({ consent: age, majority: 18 })
    for (const c of ['IS', 'LI', 'GB']) expect(isListed(c), c).toBe(true)
    expect(AGES.NO).toMatchObject({ consent: 13 })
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
    expect(AGES.BR).toMatchObject({ consent: 17, majority: 18 })
    expect(AGES.ID).toMatchObject({ consent: 18, majority: 21 })
    expect(AGES.VN).toMatchObject({ consent: 16, majority: 18 })
    expect(AGES.SG).toMatchObject({ consent: 13, majority: 21 })
    expect(AGES.AE).toMatchObject({ consent: 13, majority: 18 })
    expect(isListed('AE')).toBe(true)
    expect(AGES.ZA).toMatchObject({ consent: 18 })
  })
  it('leaves the places with no confident source unlisted, so they get the defaults', () => {
    for (const c of ['SA']) {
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
  it('uses the higher age where the evidence split: Brazil 15 is refused, New Zealand 19 is a minor, and Slovenia 14 is refused under its statute age', () => {
    expect(check({ answers: { country: 'BR', birthYear: y - 15, birthMonth: 1 }, req })?.code).toBe('too-young')
    // A December birth is the same age all year: y - 17 is 16 (the guardian-link age, refused), y - 18 is 17 (passes).
    expect(check({ answers: { country: 'BR', birthYear: y - 17, birthMonth: 12 }, req })?.code).toBe('too-young')
    expect(check({ answers: { country: 'BR', birthYear: y - 18, birthMonth: 12 }, req })).toMatchObject({ flag: 'minor' })
    expect(check({ answers: { country: 'BR', birthYear: y - 18, birthMonth: 12 }, req })?.code).toBeUndefined()
    expect(check({ answers: { country: 'NZ', birthYear: y - 19, birthMonth: 12 }, req })?.flag).toBe('minor')
    expect(check({ answers: { country: 'SI', birthYear: y - 14, birthMonth: 1 }, req })?.code).toBe('too-young')
  })
  it('takes the statute ages for Slovenia (15) and Norway (13), read from the official laws', () => {
    // y - 16 is at least 15 all year, y - 14 at least 13 all year, so these hold in any month the suite runs.
    expect(check({ answers: { country: 'SI', birthYear: y - 16, birthMonth: 1 }, req })).toMatchObject({ flag: 'minor' })
    expect(check({ answers: { country: 'NO', birthYear: y - 14, birthMonth: 1 }, req })).toMatchObject({ flag: 'minor' })
    expect(check({ answers: { country: 'NO', birthYear: y - 12, birthMonth: 1 }, req })?.code).toBe('too-young')
  })
  it('lists Vietnam, so it is not logged as unlisted', () => {
    expect(isListed('VN')).toBe(true)
  })
  it('takes the owner-approved K1197 ages: Indonesia consent 18, Vietnam 16', () => {
    // y - 17 is under 18 in any month, y - 15 under 16, y - 19 at least 18, y - 17 at least 16.
    expect(check({ answers: { country: 'ID', birthYear: y - 17, birthMonth: 1 }, req })?.code).toBe('too-young')
    expect(check({ answers: { country: 'ID', birthYear: y - 19, birthMonth: 12 }, req })).toMatchObject({ flag: 'minor' })
    expect(check({ answers: { country: 'VN', birthYear: y - 15, birthMonth: 1 }, req })?.code).toBe('too-young')
    expect(check({ answers: { country: 'VN', birthYear: y - 17, birthMonth: 1 }, req })).toMatchObject({ flag: 'minor' })
  })
  it('needs no postal code where a country has no regions', () => {
    for (const country of ['IN', 'JP', 'DE', 'BR', 'VN', 'AE']) expect(check({ answers: { country, ofAge: true }, req }), country).toBeUndefined()
  })
})
