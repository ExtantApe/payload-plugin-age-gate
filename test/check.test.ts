import { createHmac } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { ageCheck, ageGateCheck, askAgainUntil, blockCookie, blockedUntil, capFor, coarsen, isMinor, maxMajority, ruleFor } from '../src/index.js'

const at = (iso: string) => new Date(`${iso}T12:00:00Z`)

describe('ageCheck: from only a country and a birth month and year', () => {
  it('blocks under 13 anywhere, until the January after they are certainly 13', () => {
    expect(ageCheck({ country: 'US', birthYear: 2014, birthMonth: 3, now: at('2026-11-10') })).toEqual({ result: 'too-young', allowedFrom: '2028-01' })
  })

  it('never takes someone to be older than they are: a birthday this month doesn’t count yet', () => {
    // Born November 2013: some days this month they're 12, so not yet allowed.
    expect(ageCheck({ country: 'US', birthYear: 2013, birthMonth: 11, now: at('2026-11-30') })).toEqual({ result: 'too-young', allowedFrom: '2027-01' })
    expect(ageCheck({ country: 'US', birthYear: 2013, birthMonth: 11, now: at('2026-12-01') }).result).toBe('minor')
  })

  it('uses each country’s age of digital consent: 16 in Germany and Ireland, 14 in Spain and Italy', () => {
    const born = { birthYear: 2011, birthMonth: 1, now: at('2026-11-10') } // 15
    expect(ageCheck({ country: 'DE', ...born }).result).toBe('too-young')
    expect(ageCheck({ country: 'IE', ...born }).result).toBe('too-young')
    expect(ageCheck({ country: 'ES', ...born }).result).toBe('minor')
    expect(ageCheck({ country: 'IT', ...born }).result).toBe('minor')
  })

  it('marks a minor until the month they are certainly of age, by the place’s majority', () => {
    // No state given: the highest of the US's rules (Mississippi, 21), protectively.
    expect(ageCheck({ country: 'US', birthYear: 2010, birthMonth: 6, now: at('2026-11-10') })).toEqual({ result: 'minor', minorUntil: '2032-01' })
    expect(ageCheck({ country: 'US', region: 'AZ', birthYear: 2010, birthMonth: 6, now: at('2026-11-10') })).toEqual({ result: 'minor', minorUntil: '2029-01' })
    expect(ageCheck({ country: 'US', region: 'AL', birthYear: 2010, birthMonth: 6, now: at('2026-11-10') })).toEqual({ result: 'minor', minorUntil: '2030-01' })
    expect(ageCheck({ country: 'US', region: 'MS', birthYear: 2010, birthMonth: 6, now: at('2026-11-10') })).toEqual({ result: 'minor', minorUntil: '2032-01' })
    expect(ageCheck({ country: 'KR', birthYear: 2010, birthMonth: 6, now: at('2026-11-10') })).toEqual({ result: 'minor', minorUntil: '2030-01' })
  })

  it('passes adults, and treats unknown places as consent 13, majority 18', () => {
    expect(ageCheck({ country: 'US', birthYear: 1990, birthMonth: 1, now: at('2026-11-10') })).toEqual({ result: 'adult' })
    expect(ruleFor('ZZ')).toEqual({ consent: 13, majority: 18 })
  })

  it('refuses nonsense rather than guessing', () => {
    expect(ageCheck({ country: 'US', birthYear: 2010, birthMonth: 13 }).result).toBe('invalid')
    expect(ageCheck({ country: 'US', birthYear: 3000, birthMonth: 1 }).result).toBe('invalid')
    expect(ageCheck({ country: 'United States', birthYear: 2000, birthMonth: 1 }).result).toBe('invalid')
    expect(ageCheck({ country: 'US', birthYear: Number.NaN, birthMonth: 1 }).result).toBe('invalid')
  })

  it('a site can raise the minimum, and override any place', () => {
    expect(ageCheck({ country: 'US', birthYear: 2012, birthMonth: 1, now: at('2026-11-10'), minimumAge: 16 }).result).toBe('too-young')
    expect(ageCheck({ country: 'US', birthYear: 2012, birthMonth: 1, now: at('2026-11-10'), ages: { US: { consent: 13, majority: 20 } } })).toEqual({ result: 'minor', minorUntil: '2033-01' })
  })
})

describe('being a minor over time', () => {
  it('isMinor until the stored month, then not', () => {
    expect(isMinor('2028-07', at('2028-06-30'))).toBe(true)
    expect(isMinor('2028-07', at('2028-07-01'))).toBe(false)
    expect(isMinor(null)).toBe(false)
  })

  it('"not yet" moves a year on but never past the cap, which is the highest majority anywhere', () => {
    expect(maxMajority()).toBe(21)
    const cap = capFor(2010, 6, maxMajority())
    expect(cap).toBe('2032-01')
    expect(askAgainUntil('2029-01', cap)).toBe('2030-01')
    expect(askAgainUntil('2031-01', cap)).toBe('2032-01')
    expect(askAgainUntil('2032-01', cap)).toBe('2032-01')
    // An older account that still holds a month: the next value is year-only, and never earlier than a year on.
    expect(askAgainUntil('2028-07', cap)).toBe('2030-01')
  })
})

describe('minorUntil is coarse and never early', () => {
  const trueMajority = (by: number, bm: number, age: number) => by * 12 + (bm - 1) + age * 12 + 1 // months since year 0: the month after the birth month
  const ymIndex = (v: string) => Number(v.slice(0, 4)) * 12 + Number(v.slice(5, 7)) - 1
  const majorities = [...new Set([18, 19, 20, 21])]

  it('is always a January, so no birth month can be worked back from it', () => {
    for (const majority of majorities) for (let bm = 1; bm <= 12; bm++) {
      const r = ageCheck({ country: 'US', birthYear: 2012, birthMonth: bm, now: at('2026-11-10'), ages: { US: { consent: 13, majority } } })
      expect(r.result).toBe('minor')
      const v = (r as { minorUntil: string }).minorUntil
      expect(v).toMatch(/^\d{4}-01$/)
      expect(v).toBe(`${2012 + majority + 1}-01`) // the same for every birth month
    }
  })

  it('is never before the true majority date, in every month, for every age the table supports', () => {
    for (const majority of majorities) for (let bm = 1; bm <= 12; bm++) {
      const r = ageCheck({ country: 'US', birthYear: 2012, birthMonth: bm, now: at('2026-11-10'), ages: { US: { consent: 13, majority } } }) as { minorUntil: string }
      expect(ymIndex(r.minorUntil)).toBeGreaterThanOrEqual(trueMajority(2012, bm, majority))
      expect(ymIndex(r.minorUntil) - trueMajority(2012, bm, majority)).toBeLessThan(12) // at most a year late
    }
  })

  it('treats December and January births correctly at the boundary: a minor to the last day, never an adult early', () => {
    // Born December 2008, majority 18: of age from January 2027. The stored value is that January: the same instant.
    expect(ageCheck({ country: 'US', region: 'AZ', birthYear: 2008, birthMonth: 12, now: at('2026-12-31') })).toEqual({ result: 'minor', minorUntil: '2027-01' })
    expect(ageCheck({ country: 'US', region: 'AZ', birthYear: 2008, birthMonth: 12, now: at('2027-01-01') })).toEqual({ result: 'adult' })
    // Born January 2009: of age from February 2027 by the plugin's own rule; stored as January 2028, so a minor until then.
    expect(ageCheck({ country: 'US', region: 'AZ', birthYear: 2009, birthMonth: 1, now: at('2027-01-15') })).toEqual({ result: 'minor', minorUntil: '2028-01' })
    expect(isMinor('2028-01', at('2027-12-31'))).toBe(true)
    expect(isMinor('2028-01', at('2028-01-01'))).toBe(false)
  })

  it('the consent block is a January too, and never before the true month', () => {
    for (let bm = 1; bm <= 12; bm++) {
      const r = ageCheck({ country: 'DE', birthYear: 2012, birthMonth: bm, now: at('2026-11-10') }) as { result: string; allowedFrom: string }
      expect(r.result).toBe('too-young')
      expect(r.allowedFrom).toBe('2029-01')
      expect(ymIndex(r.allowedFrom)).toBeGreaterThanOrEqual(trueMajority(2012, bm, 16))
    }
  })

  it('coarsen rounds up to a January and leaves a January alone', () => {
    expect(coarsen('2028-01')).toBe('2028-01')
    expect(coarsen('2028-02')).toBe('2029-01')
    expect(coarsen('2028-12')).toBe('2029-01')
  })

  it('coarsen is safe on anything: null, junk and a bare year, and running it twice changes nothing', () => {
    expect(coarsen(null)).toBeNull()
    expect(coarsen(undefined)).toBeNull()
    expect(coarsen('')).toBeNull()
    expect(coarsen('soon')).toBeNull()
    expect(coarsen('2028-13')).toBeNull()
    expect(coarsen('2028-00')).toBeNull()
    expect(coarsen('2028')).toBe('2028-01')
    for (const v of ['2028', '2028-01', '2028-05', '2028-12']) expect(coarsen(coarsen(v))).toBe(coarsen(v))
  })

  it('"not yet" from an account that still holds a month never writes a month back, however often it is asked', () => {
    // An account from before 0.2.0: a month in both values (age-gate#2 review, blocker 1).
    let until = '2032-05'
    const cap = '2033-05'
    for (let i = 0; i < 3; i++) {
      until = askAgainUntil(until, cap)
      expect(until).toMatch(/^\d{4}-01$/)
    }
    expect(until).toBe('2034-01') // the cap, rounded up, never down
  })

  it('an older stored month still reads correctly', () => {
    expect(isMinor('2028-07', at('2028-06-30'))).toBe(true)
    expect(isMinor('2028-07', at('2028-07-01'))).toBe(false)
  })
})

describe('the stay-blocked cookie', () => {
  const secret = 'x'.repeat(40)
  const legacy = (month: string) => `age-gate=${month}.${createHmac('sha256', `age-gate:${secret}`).update(month).digest('base64url')}`

  it('keeps a too-young visitor blocked until the January, and is signed, HttpOnly and Secure', () => {
    const set = blockCookie(secret, '2028-01')
    expect(set).toMatch(/HttpOnly/)
    expect(set).toMatch(/Secure/)
    expect(set).toMatch(/SameSite=Lax/)
    const header = set.split(';')[0]!
    expect(blockedUntil(secret, header, at('2026-11-10'))).toBe('2028-01')
    expect(blockedUntil(secret, header, at('2027-12-31'))).toBe('2028-01')
    expect(blockedUntil(secret, header, at('2028-01-01'))).toBeNull()
  })

  it('holds only a year: no birth month can be recovered from the value', () => {
    for (let m = 1; m <= 12; m++) {
      // Whatever month is given, the value is a year and a signature, and a month is only ever rounded up.
      const header = blockCookie(secret, `2028-${String(m).padStart(2, '0')}`).split(';')[0]!
      const value = header.slice('age-gate='.length)
      expect(value).toMatch(/^\d{4}\.[\w-]+$/)
      expect(value).not.toMatch(/\d{4}-\d{2}/)
      expect(blockedUntil(secret, header, at('2026-11-10'))).toBe(m === 1 ? '2028-01' : '2029-01')
    }
    // Two different birth months in one year make the same cookie.
    expect(blockCookie(secret, '2028-01')).toBe(blockCookie(secret, '2028-01'))
    expect(ageCheck({ country: 'DE', birthYear: 2012, birthMonth: 3, now: at('2026-11-10') })).toEqual(ageCheck({ country: 'DE', birthYear: 2012, birthMonth: 9, now: at('2026-11-10') }))
  })

  it('ignores a cookie someone edited, or one signed with another secret', () => {
    const header = blockCookie(secret, '2028-01').split(';')[0]!
    expect(blockedUntil(secret, header.replace('2028', '2020'), at('2019-11-10'))).toBeNull()
    expect(blockedUntil('y'.repeat(40), header, at('2026-11-10'))).toBeNull()
    expect(blockedUntil(secret, 'age-gate=garbage', at('2026-11-10'))).toBeNull()
    expect(blockedUntil(secret, header + '.x', at('2026-11-10'))).toBeNull()
    expect(blockedUntil(secret, 'age-gate=2028.', at('2026-11-10'))).toBeNull()
    expect(blockedUntil(secret, 'age-gate=.abc', at('2026-11-10'))).toBeNull()
  })

  it('an old-format cookie (a month) with a valid signature still blocks, rounded up to a January, never read as a month', () => {
    expect(blockedUntil(secret, legacy('2027-04'), at('2026-11-10'))).toBe('2028-01')
    expect(blockedUntil(secret, legacy('2027-04'), at('2028-01-01'))).toBeNull()
    expect(blockedUntil(secret, legacy('2027-01'), at('2026-12-31'))).toBe('2027-01')
  })

  it('an old-format cookie that was edited or unsigned is refused, so it never blocks or unblocks by forgery', () => {
    expect(blockedUntil(secret, legacy('2027-04').replace('2027-04', '2027-05'), at('2026-11-10'))).toBeNull()
    expect(blockedUntil(secret, 'age-gate=2027-04', at('2026-11-10'))).toBeNull()
    expect(blockedUntil(secret, 'age-gate=2027-13.abc', at('2026-11-10'))).toBeNull()
  })

  it('with two cookies, the latest valid block wins, whichever comes first', () => {
    const early = blockCookie(secret, '2025-01').split(';')[0]!
    const late = blockCookie(secret, '2031-01').split(';')[0]!
    expect(blockedUntil(secret, `${early}; ${late}`, at('2026-11-10'))).toBe('2031-01')
    expect(blockedUntil(secret, `${late}; ${early}`, at('2026-11-10'))).toBe('2031-01')
    expect(blockedUntil(secret, `age-gate=2040.forged; ${late}`, at('2026-11-10'))).toBe('2031-01')
  })

  it('refuses a missing or short secret wherever a cookie is signed or checked', () => {
    for (const bad of [undefined, '', 'short']) {
      expect(() => blockCookie(bad as never, '2028-01')).toThrow(/secret/)
      expect(() => blockedUntil(bad as never, 'age-gate=2028.x')).toThrow(/secret/)
      expect(() => ageGateCheck({ secret: bad as never })).toThrow(/secret/)
    }
  })

  it('an old month cookie is swapped for a year cookie when it is seen', () => {
    const now = new Date()
    const month = `${now.getUTCFullYear() + 2}-04`
    const result = ageGateCheck({ secret })({ answers: {}, req: { headers: new Headers({ cookie: legacy(month) }) } })
    expect(result?.refuse).toMatch(/You can sign up from/)
    const set = result?.setCookies?.[0] ?? ''
    expect(set).toMatch(new RegExp(`^age-gate=${now.getUTCFullYear() + 3}\\.`))
    expect(set).not.toMatch(/\d{4}-\d{2}/)
    // A year cookie isn't reissued.
    expect(ageGateCheck({ secret })({ answers: {}, req: { headers: new Headers({ cookie: set.split(';')[0]! }) } })?.setCookies).toBeUndefined()
  })
  describe('the tick-only path and the refusal code', () => {
    const noCookie = { headers: new Headers() }
    const y = new Date().getUTCFullYear()
    const check = ageGateCheck({ secret })

    it('passes a ticked box with no birth information, and stores nothing', () => {
      expect(check({ answers: { country: 'US', postalCode: '77001', ofAge: true }, req: noCookie })).toBeUndefined()
    })

    it('a tick that comes with birth information is checked against it', () => {
      const r = check({ answers: { country: 'US', postalCode: '77001', ofAge: true, birthYear: y - 8, birthMonth: 6 }, req: noCookie })
      expect(r?.code).toBe('too-young')
      expect(r?.setCookies?.[0]).toMatch(/^age-gate=/)
      expect(check({ answers: { country: 'US', postalCode: '77001', ofAge: true, birthYear: y - 40, birthMonth: 6 }, req: noCookie })).toBeUndefined()
      expect(check({ answers: { country: 'US', postalCode: '77001', ofAge: true, birthYear: y - 8 }, req: noCookie })?.code).toBe('invalid')
    })

    it('only the boolean true counts as a tick', () => {
      for (const ofAge of ['true', 'on', 1, 'false', false, null, undefined]) {
        const r = check({ answers: { country: 'US', postalCode: '77001', ofAge }, req: noCookie })
        expect(r?.refuse, String(ofAge)).toBeTruthy()
        expect(r?.code).toBe('invalid')
      }
    })

    it('a tick inherited from the prototype chain does not count', () => {
      ;(Object.prototype as Record<string, unknown>).ofAge = true
      try {
        const r = check({ answers: { country: 'US' }, req: noCookie })
        expect(r?.code).toBe('invalid')
      } finally {
        delete (Object.prototype as Record<string, unknown>).ofAge
      }
    })

    it('a ticked box does not get past a block cookie', () => {
      const refused = check({ answers: { country: 'US', postalCode: '77001', birthYear: y - 8, birthMonth: 6 }, req: noCookie })
      expect(refused?.code).toBe('too-young')
      const cookie = refused!.setCookies![0]!.split(';')[0]!
      const r = check({ answers: { country: 'US', postalCode: '77001', ofAge: true }, req: { headers: new Headers({ cookie }) } })
      expect(r?.code).toBe('blocked')
      expect(r?.refuse).toMatch(/You can sign up from/)
    })

    it('a refusal for someone under 13 carries code too-young and sets the cookie', () => {
      const r = check({ answers: { country: 'US', postalCode: '77001', birthYear: y - 10, birthMonth: 3 }, req: noCookie })
      expect(r?.code).toBe('too-young')
      expect(r?.setCookies?.[0]).toMatch(/^age-gate=/)
    })

    it('unreadable answers carry code invalid and set no cookie', () => {
      const r = check({ answers: { country: 'US', postalCode: '77001', birthYear: 'x', birthMonth: 'y' }, req: noCookie })
      expect(r?.code).toBe('invalid')
      expect(r?.setCookies).toBeUndefined()
    })

    it('minors and adults carry no code', () => {
      const minor = check({ answers: { country: 'US', postalCode: '77001', birthYear: y - 16, birthMonth: 1 }, req: noCookie })
      expect(minor?.flag).toBe('minor')
      expect(minor?.code).toBeUndefined()
      expect(check({ answers: { country: 'US', postalCode: '77001', birthYear: y - 40, birthMonth: 1 }, req: noCookie })).toBeUndefined()
    })
  })
})
