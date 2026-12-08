import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { AgeTickSignup, BirthMonthYear } from '../src/client/index.js'

describe('the tick sign-up form', () => {
  const html = renderToStaticMarkup(<AgeTickSignup />)
  it('starts with the box ticked, no birth fields and the highest age until a country is chosen', () => {
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*name="ofAge"[^>]*checked/)
    expect(html).toContain('I’m 21 or older')
    expect(html).not.toContain('birthMonth')
    expect(html).not.toContain('birthYear')
  })
  it('asks for country and postal code, both required', () => {
    for (const name of ['country', 'postalCode']) {
      const tag = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0]
      expect(tag, name).toContain('required')
    }
  })
  it('the picker alone still posts birth month and year', () => {
    const picker = renderToStaticMarkup(<BirthMonthYear />)
    expect(picker).toContain('name="birthMonth"')
    expect(picker).toContain('name="birthYear"')
  })
  it('uses a country list when given one', () => {
    expect(renderToStaticMarkup(<AgeTickSignup countries={[{ code: 'GB', name: 'United Kingdom' }]} />)).toContain('<option value="GB">United Kingdom</option>')
  })
})
