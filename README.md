# payload-plugin-age-gate

Age gate for Payload: a birth month and year check at sign-up, or a self-declared tick box at the local age of majority, that stores only how long an account is a minor, from a table of ages by country.

**Status:** early, 0.x. 45 tests pass: the age arithmetic, the cookie, the fields, the adult question and the transactions, against a real Payload 3.92 with an in-memory MongoDB. The picker hasn't been tried in a browser yet, and it isn't in use on any site yet. **The table of ages hasn't been checked by a lawyer.** Have yours check it for the places you serve before you rely on it.

## What it does

- **Asks for birth month and year only, never the day,** and never keeps the answer. A neutral picker starts with nothing chosen and says the answer isn't kept.
- **Answers one of three things**, from the person's country (and region where the age differs, like US states):
  - **Too young:** under the place's age of digital consent, and never under 13. A signed, HttpOnly cookie keeps them blocked until a January, so choosing an older year doesn't get round it. The cookie holds only a year (the earliest year they may come back, read as January), never a birth month.
  - **A minor:** the account stores only `minorUntil` (written YYYY-MM, always a January): the January after they're of age where they live, plus a hidden cap. Nobody can work a birth month back from it. The cost is that an account counts as a minor for up to about 12 months longer than it strictly has to, never shorter.
  - **An adult:** nothing is stored.
- **Never guesses a birthday.** Without the day, someone counts as a year older only once their birth month is over, so the answer is never older than they are. What is stored or put in the cookie is rounded up to the next January, so it is never early.
- **"Are you a legal adult now?"** Once `minorUntil` has passed, the person answers. Yes clears it. No moves it a year on, but never past the highest age of majority anywhere (21), so nobody stays a minor indefinitely.
- **Always a January, whoever writes it.** A month written to `minorUntil` or `minorCap`, by staff, a host or the plugin, is stored as the next January. Anything that isn't a month or a year is refused.
- **Older values keep working.** An account that holds a month from 0.1.2 or earlier still reads as a minor until that month's next January, and its month never goes back out in a response or an audit entry. Saving the account rounds both values. To round them all at once, run `coarsenStoredAges(payload)` once after upgrading: it covers `minorUntil` and `minorCap`, runs in one transaction and is safe to run again. It lists any account whose value can't be read, for staff to fix by hand. An old block cookie with a valid signature still blocks (read as a January), and is replaced with a year cookie when it's next seen.
- **Nobody sets their own status.** Only who you allow with `canSetMinor` (staff) can change `minorUntil`. Every change goes to `onEvent`, for your audit log.
- **Fails closed.** Missing or nonsense answers are refused, not guessed. Where a country's ages differ by region (US states, Canadian provinces) and no region is given, the highest applies.
- **Private.** Only the person and `canSetMinor` can read `minorUntil`. Only an exact `true` from `canSetMinor` counts: see [Access](#access).

**It's self-declared, not verified.** A child can choose a false year or clear their cookies. This checks what people tell you, protectively; it doesn't prove anyone's age.

What a minor may do on your site is up to your access rules: `isMinor(user.minorUntil)`.

## Recommended sign-up

For a site that only needs an age check at sign-up. The form asks everyone for two things, **country** and **postal code**, and shows one tick box. Both fields are required whether or not the box is ticked.

**The recommended tick box starts ticked and names the local age of majority**, worked out from the country and postal code: "I'm 18 or older" by default, "I'm 19 or older" in Alabama, "I'm 21 or older" in Mississippi and so on. The age comes from `ruleFor(country, region).majority`. Unticking the box asks for birth month and year. Until the code pull request lands, the plugin doesn't build the label. Your form does:

```ts
import { ruleFor } from '@extantape/payload-plugin-age-gate'

// region: the state or province your form works out from the postal code, such as 'AL'.
const { majority } = ruleFor(country, region)
const label = `I'm ${majority} or older` // 18 for ('GB'), 19 for ('US', 'AL'), 21 for ('US', 'MS')
```

`ruleFor` takes a two-letter country and an optional region code. It doesn't read postal codes, so turning one into a region is your form's job for now. Where a country's ages differ by region and you pass no region, it gives the highest: 21 for `ruleFor('US')` and 19 for `ruleFor('CA')`. A country that isn't in the table gives 18. If you pass your own `ages` to the plugin, pass the same table as the third argument.

**A ticked box isn't checked.** Anyone who leaves it ticked becomes an adult account, with no minor defaults and no block cookie. `blockedUntil` still runs when the box is ticked, as below. If the box is ticked, the form asks for no birth information, and nothing is stored for an adult. Birth month and year are only for people who don't tick: if the box is left unticked, the form asks for them, never the day, and `ageGateCheck` answers from the ages table for the person's country:

- **Under the country's consent age:** `ageGateCheck` refuses and sets the stay-blocked cookie. The table's consent ages run from 13 to 16 by country, and with the default settings nobody under 13 gets through anywhere. Send them to your guardian sign-up, where an adult opens the account.
- **Old enough to consent, and under the country's age of majority:** the person gets their own account. `ageGateCheck` flags it as a minor and hands back `minorUntil`, and your access rules apply the minor defaults with `isMinor`. The age of majority is 18 in most places and 19 to 21 in some.
- **At or over the age of majority:** the check passes them as an adult and stores nothing.

Birth information is asked for nowhere else, and the signed-in adult question only asks yes or no.

**Read the block cookie even when the box is ticked.** `ageGateCheck` reads the cookie itself, but only when you call it. A child who was refused could come back, tick the box and skip the check. So on the ticked path, call `blockedUntil(secret, cookieHeader)`. It returns the January they may try again from (`"YYYY-01"`), or `null` when there is no valid block. **`blockedUntil` only reads the cookie. When it returns a value, your handler refuses the sign-up.**

**Until the code pull request lands, the plugin sets the block cookie only inside `ageGateCheck`.** If your handler turns away someone under age without calling it (a tick-only form with no birth fields, for example), set the cookie yourself. `blockCookie(secret, allowedFrom, secure = true)` returns a whole `Set-Cookie` value for your response. `allowedFrom` is the month they may come back, written `"YYYY-MM"`. A January date stays as it is, and any other month rounds up to the next January. Without a birth year the plugin can't work that month out, so on that path you choose it.

```ts
import { ageGateCheck, applyAgeGate, blockedUntil, tooYoungMessage } from '@extantape/payload-plugin-age-gate'

const secret = process.env.PAYLOAD_SECRET!
const check = ageGateCheck({ secret })

// In your sign-up handler. Your form has already required country and postal code.
if (body.ofAge) {
  // Ticked: no birth information is asked, but the block cookie is still read.
  const until = blockedUntil(secret, req.headers.get('cookie'))
  // A value means a block is in force. blockedUntil doesn't refuse anyone: this line does.
  if (until) return Response.json({ errors: [{ message: tooYoungMessage(until) }] }, { status: 403 })
  // No block: create the user. Nothing is stored for an adult.
} else {
  const result = check({ answers: { country, region, birthYear, birthMonth }, req })
  // result.refuse: too young, still blocked, or bad answers. Set each of result.setCookies on the response.
  // result.flag === 'minor': create the user, then applyAgeGate(payload, { userId, userData: result.userData, req })
  // undefined: an adult. Create the user.
}
```

What the plugin does and doesn't cover of this today:

- **Month and year only:** supported. The picker (`BirthMonthYear`) and the check never take a day.
- **Ages by country:** supported. The check looks up the consent age and the age of majority for the country, and for the region where one is given and listed. A country that isn't in the table gets 13 and 18. Where a country's ages differ by region and no region is given, the highest applies. The table hasn't been checked by a lawyer.
- **Tick box:** the plugin ships no checkbox and has no tick-only mode. Your form shows the box and builds its label, and your handler decides what a ticked box means. The plugin never sees the tick, so enforcing it is your form's job.
- **The block cookie on the ticked path:** yours to read, with `blockedUntil` as above, and yours to act on: when it returns a value, your handler refuses. The plugin only reads and sets the cookie inside `ageGateCheck`. To set it anywhere else, use `blockCookie`.
- **The tick names the local age:** a ticked box is a self-declaration at the age its label names, and the age check isn't run for it. The plugin doesn't build the label today, so your form does, from `ruleFor(country, region).majority`. With that label an 18-year-old in Alabama leaves the box unticked, gives birth month and year, and is flagged as a minor. If your form can't name the local age and shows a fixed "I'm 18 or older", ask everyone for birth month and year wherever `ruleFor(country, region).majority` is above 18. Otherwise an 18-year-old there who ticks the box is not flagged as a minor.
- **Country:** the check needs a two-letter country along with the birth month and year, and refuses without one. The picker has no country field, so your form asks for it. On the ticked path the plugin does nothing with the country beyond the `ruleFor` lookup your form makes for the label.
- **Postal code:** the plugin does nothing with it today. It is your form's own field for now: the check and `ruleFor` don't read it or work out a region from it. For a region's ages to apply, to the label and to the check, work out the region and pass `region` yourself.
- **Guardian hand-off:** the plugin has no guardian step, and `ageGateCheck`'s refusal is only a message. The too-young message ("Thanks for your interest! You can sign up from <month year>.") and the bad-answer message (for example "Choose your country.") are different, and each goes back only to the person who sent the answers. It carries no one else's details. The refusal has no code field, so to route too-young people, call `ageCheck(...)` yourself and look for `result === 'too-young'`.
- **Guardian and child accounts:** putting a guardian's own sign-up, and the account a guardian opens for a child, through the same check is your job. The plugin doesn't enforce it. It checks only the answers you hand it.
- **A guardian signs up from their own browser or device.** The block cookie stays on the browser the child used. `ageGateCheck` refuses anyone who sends it, whatever their age, and `blockedUntil` returns a value for them, which your handler turns into a refusal.

## On its own, and with others

**On its own:** it adds `minorUntil` and a hidden cap to your users collection, plus the signed-in adult question. Your own form calls `ageGateCheck` and `applyAgeGate`, and your access rules call `isMinor`. It doesn't depend on any other plugin.

**Needs:** Payload `^3.80.0` and React `>=19` as peer dependencies. No other EXTANT APE plugin is required.

**Works with:**
- **Sign-up:** put `ageGateCheck` in Sign-up's `checks`. It refuses anyone too young, flags a minor for staff, and hands `minorUntil` to the new account as `userData`. The birth month and year go in as `answers`, which Sign-up never stores. The stay-blocked cookie goes back as `setCookies`, which Sign-up sets on its response (Sign-up's next release; with 0.1.0 it's lost). Neither plugin imports the other: the check returns plain values.
- **Guardians:** Guardians' required `isMinor` can read this plugin's field: `(user) => isMinor(user.minorUntil)`.
- **Audit Trail:** pass `onEvent` through Audit Trail's `fromPluginEvent`, so every change to a minor status lands in the tamper-evident trail.

**Color Theory:** no direct link. Its client form brings no colors of its own and takes your site's CSS, so a site styled with Color Theory's `--palette-*` tokens styles it too.

**Family:** It's part of the **Identity** family (a working draft): plugins designed to sit together for accounts and access. The others are Sign-up, MFA, Hats, Guardians, User Controls, Roles and Masq.

## Use

```ts
import { ageGate, ageGateCheck } from '@extantape/payload-plugin-age-gate'

plugins: [
  ageGate({
    secret: process.env.PAYLOAD_SECRET!, // signs the stay-blocked cookie (32+ characters)
    canSetMinor: ({ req }) => isStaff(req.user),
    onEvent: (e) => audit(e), // minor-set, minor-cleared, asked-again
    // ages: { ...AGES, XX: { consent: 13, majority: 18 } }, // after your lawyer's review
  }),
]

// With @extantape/payload-plugin-signup, or your own form:
const check = ageGateCheck({ secret: process.env.PAYLOAD_SECRET! })
// check({ answers: { country, region, birthYear, birthMonth }, req }) → { refuse, setCookies? } | { flag: 'minor', userData } | undefined
// It reads the stay-blocked cookie from req.headers. Too young: set each of setCookies as a Set-Cookie header on your response.
// After creating the user, record a minor with applyAgeGate(payload, { userId, userData, req }).
// The update and your `onEvent` audit entry always commit together: the plugin opens a transaction unless your `req`
// already has one. If `onEvent` throws, the plugin writes the minor flag again on its own and the error reaches you,
// so the account is never left looking like an adult. If your `req` already has a transaction, the create and this
// call share it: when it throws, roll the whole transaction back, so the account isn't left without its flag.
// The fields can't be written through access-checked creates, so passing userData with overrideAccess: false would drop it.
```

The picker, for your form: `import { BirthMonthYear } from '@extantape/payload-plugin-age-gate/client'`. It posts `birthMonth` and `birthYear`, and every word can be replaced for translation.

The adult question: `POST /api/users/age-gate/adult` with `{ "adult": true | false }`, signed in.

## Access

`canSetMinor` decides who is staff, and only an answer of exactly `true` counts, for a signed-in user.
Anything else is a no: `false`, `1`, `'yes'`, an object, or an error thrown or rejected. An error
doesn't escape as a 500: the field is simply left out or left unchanged, as for anyone else who
isn't staff. Payload's field access has no queries, so `canSetMinor`'s answer is never passed to it.

| Field | Staff | The person | Anyone else, or signed out |
|---|---|---|---|
| `minorUntil` | Reads, sets, clears | Reads only | Never sees it |
| `minorCap` | Reads, sets, clears | Never sees it | Never sees it |

The person clears their own status only through the adult question above, and `applyAgeGate`
records a sign-up's result with full access.

A member can't find minors by filtering or sorting on `minorUntil`; a test covers it.

**Keep `createdAt` with staff.** `minorUntil` is a January, but together with when the account was made it narrows the
birth month: an account made in June 2030 that is a minor until January 2031 was born in June or later. Show the two
together only to staff.

**Transactions need MongoDB as a replica set** (Atlas is one). On a standalone server Payload runs without them, so
the update and the audit entry can't roll back together.

## Commands

```bash
npm test          # Vitest, in-memory MongoDB
npm run typecheck
npm run build
```

## License

MIT. See `LICENSE`.
