'use client'

import React, { useId, useState } from 'react'

import { tickAge } from '../postal.js'

export type BirthPickerText = { legend: string; month: string; year: string; chooseMonth: string; chooseYear: string; why: string; months: string[] }

export const defaultText: BirthPickerText = {
  legend: 'When were you born?',
  month: 'Month',
  year: 'Year',
  chooseMonth: 'Choose a month',
  chooseYear: 'Choose a year',
  why: 'We only use this to check you’re old enough. We don’t keep your answer.',
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
}

/**
 * A neutral birth month and year picker: nothing chosen at first (no year suggests an answer), plain labels, and a
 * line saying the answer isn't kept. Posts `birthMonth` and `birthYear` with the form.
 */
export function BirthMonthYear({ text = defaultText, now = new Date(), required = true }: { text?: Partial<BirthPickerText>; now?: Date; required?: boolean }) {
  const t = { ...defaultText, ...text }
  const id = useId()
  const thisYear = now.getUTCFullYear()
  const years = Array.from({ length: 101 }, (_, i) => thisYear - i)
  const box: React.CSSProperties = { minHeight: 40, padding: '0 8px', border: '1px solid currentColor', borderRadius: 6, background: 'transparent', color: 'inherit', font: 'inherit' }
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }} aria-describedby={`${id}-why`}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t.legend}</legend>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span>{t.month}</span>
          <select name="birthMonth" required={required} defaultValue="" style={box}>
            <option value="" disabled>
              {t.chooseMonth}
            </option>
            {t.months.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span>{t.year}</span>
          <select name="birthYear" required={required} defaultValue="" style={box}>
            <option value="" disabled>
              {t.chooseYear}
            </option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p id={`${id}-why`} style={{ marginTop: 6, fontSize: '0.875em', opacity: 0.8 }}>
        {t.why}
      </p>
    </fieldset>
  )
}

export type AgeTickText = { country: string; chooseCountry: string; postal: string; tick: (age: number) => string }

export const defaultTickText: AgeTickText = {
  country: 'Country',
  chooseCountry: 'Choose a country',
  postal: 'Postal code',
  tick: (age) => `I’m ${age} or older`,
}

/**
 * The recommended sign-up question: country and postal code, then one box that starts ticked and names the local age
 * of majority ("I'm 19 or older" in Alabama). Unticking it shows the birth month and year picker. Posts `country`,
 * `postalCode` and, while ticked, `ofAge` (the string "true"; your handler passes the boolean `true` to
 * `ageGateCheck`). No birth fields are posted while the box is ticked.
 */
export function AgeTickSignup({ countries, text, pickerText, now, ages }: { countries?: { code: string; name: string }[]; text?: Partial<AgeTickText>; pickerText?: Partial<BirthPickerText>; now?: Date; ages?: Parameters<typeof tickAge>[2] }) {
  const t = { ...defaultTickText, ...text }
  const id = useId()
  const [country, setCountry] = useState('')
  const [postal, setPostal] = useState('')
  const [ticked, setTicked] = useState(true)
  // Until a country is chosen the highest age shows, so nobody is told a lower age than applies.
  const age = tickAge(country || 'US', country ? postal : '', ages)
  const box: React.CSSProperties = { minHeight: 40, padding: '0 8px', border: '1px solid currentColor', borderRadius: 6, background: 'transparent', color: 'inherit', font: 'inherit' }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span>{t.country}</span>
          {countries ? (
            <select name="country" required value={country} onChange={(e) => setCountry(e.target.value)} style={box} autoComplete="country">
              <option value="" disabled>
                {t.chooseCountry}
              </option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <input name="country" required maxLength={2} pattern="[A-Za-z]{2}" value={country} onChange={(e) => setCountry(e.target.value.toUpperCase())} style={box} autoComplete="country" />
          )}
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span>{t.postal}</span>
          <input name="postalCode" required value={postal} onChange={(e) => setPostal(e.target.value)} style={box} autoComplete="postal-code" />
        </label>
      </div>
      <label htmlFor={`${id}-tick`} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 40 }}>
        <input id={`${id}-tick`} type="checkbox" name="ofAge" value="true" checked={ticked} onChange={(e) => setTicked(e.target.checked)} style={{ width: 20, height: 20 }} />
        <span>{t.tick(age)}</span>
      </label>
      {ticked ? null : <BirthMonthYear text={pickerText} now={now} />}
    </div>
  )
}
