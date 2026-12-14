# payload-plugin-age-gate

Age gate for Payload: a birth month and year check at sign-up, or a self-declared tick box at the local age of majority, that stores only how long an account is a minor, from a table of ages by country.

**Status:** early, 0.x. 139 tests pass: the age arithmetic, the cookie, the tick path, postal codes, the fields, the adult question and the transactions, against a real Payload 3.92 with an in-memory MongoDB. The forms are checked only as server-rendered markup and haven't been tried in a browser yet, and it isn't in use on any site yet. **The table of ages hasn't been checked by a lawyer.** Have yours check it for the places you serve before you rely on it.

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
- **Nobody sets their own status.** Only who you allow with `canSetMinor` (staff) can change `minorUntil`. Changes go to `onEvent`, for your audit log. `by` describes the request the change was made on: `staff` (only when `canSetMinor` says so), `self` (the account's own request), `signup` or `system`. A host hook that writes to another account inside a staff request is logged as `staff`. **A host hook can't quietly rewrite the same account.** After each of its own writes, the plugin reads both fields back from the database in the same transaction. If a hook of yours changed `minorUntil` or `minorCap` inside that update, the plugin refuses with an error and the update rolls back. Limits: if your hook fires on every write, it also fires on `applyAgeGate`'s second try to store the flag (outside the transaction), so the call throws and the account can be left with the flag cleared and no event; and when you own the transaction, roll it back after this error and don't commit. Don't change those two fields from your own hooks on the users collection.
- **Fails closed.** Missing or nonsense answers are refused, not guessed. Where a country's ages differ by region (US states, Canadian provinces) and no region is given, the highest applies. Where a region and a postal code point to different places, the higher consent age and the higher age of majority each apply.
- **Private.** Only the person and `canSetMinor` can read `minorUntil`. Only an exact `true` from `canSetMinor` counts: see [Access](#access).

**It's self-declared, not verified.** A child can choose a false year or clear their cookies. This checks what people tell you, protectively; it doesn't prove anyone's age.

What a minor may do on your site is up to your access rules: `isMinor(user.minorUntil)`.

## Recommended sign-up

For a site that only needs an age check at sign-up. The form asks everyone for two things, **country** and **postal code**, and shows one tick box. Both fields are required whether or not the box is ticked.

**The recommended tick box starts ticked and names the local age of majority**, worked out from the country and postal code: "I'm 18 or older" by default, "I'm 19 or older" in Alabama, "I'm 21 or older" in Mississippi and so on. The age comes from `ruleFor(country, region).majority`. Unticking the box asks for birth month and year. The plugin builds the label for you. `AgeTickSignup` (from `/client`) is the whole form, and `tickAge(country, postalCode)` gives the age for your own:

```ts
import { tickAge } from '@extantape/payload-plugin-age-gate'

const label = `I'm ${tickAge(country, postalCode)} or older` // 18 for GB, 19 for a US ZIP in Alabama, 21 in Mississippi
```

`tickAge` reads the postal code with `regionFromPostal(country, postalCode)`. A US ZIP code is matched to the states whose age of majority differs (Alabama and Nebraska 19, Mississippi 21) and a Canadian code by its first letter (19 in British Columbia, New Brunswick, Newfoundland and Labrador, Nova Scotia and the territories). Any other valid code gets the country's own rule, 18 in Texas. A US ZIP must be five digits or ZIP+4 and a Canadian code must fit its letter and digit pattern, or the code isn't valid. A missing or invalid code gives the highest age of the country's regions, 21 for the US and 19 for Canada, so nobody is shown an age lower than applies. A code starting with X covers both Canadian territories and takes the higher of each of their ages.

**Regions you add yourself.** The lookup only knows the regions above. If your `ages` has a region it can't match a postal code to, such as `AU-NSW` or `US-CA`, a valid code that might be inside it takes the highest consent age and the highest age of majority among that country's regions, yours included. That is every code in a country other than the US and Canada, and every US ZIP outside Alabama, Nebraska and Mississippi. `ruleForPostal` returns `mapped: false` for those codes. A `region` passed beside such a code can't lower those ages, so nobody can pair a lenient region with any valid code. To give people in your own regions their exact ages, work the region out from the code on your server and pass `region` with no `postalCode`.

For other countries the code is checked only for length (2 to 12 characters) and doesn't change the age. A country that isn't in the table gets 18, and `isListed(country)` tells you when that happens. If you pass your own `ages` to the plugin, pass the same table as the last argument.

`ruleFor` takes a two-letter country and an optional region code, and doesn't read postal codes: use `ruleForPostal` for those. Where a country's ages differ by region and you pass no region, it gives the highest: 21 for `ruleFor('US')` and 19 for `ruleFor('CA')`. A country that isn't in the table gives 13 and 18. If you pass your own `ages` to the plugin, pass the same table as the third argument.

**A ticked box isn't checked.** Anyone who leaves it ticked becomes an adult account, with no minor defaults and no block cookie. `blockedUntil` still runs when the box is ticked, as below. If the box is ticked, the form asks for no birth information, and nothing is stored for an adult. Birth month and year are only for people who don't tick: if the box is left unticked, the form asks for them, never the day, and `ageGateCheck` answers from the ages table for the person's country:

- **Under the country's consent age:** `ageGateCheck` refuses and sets the stay-blocked cookie. The table's consent ages run from 13 to 16 in most countries, are 17 in Brazil and are 18 in India, Indonesia and South Africa, and with the default settings nobody under 13 gets through anywhere. Send them to your guardian sign-up, where an adult opens the account.
- **Old enough to consent, and under the country's age of majority:** the person gets their own account. `ageGateCheck` flags it as a minor and hands back `minorUntil`, and your access rules apply the minor defaults with `isMinor`. The age of majority is 18 in most places and 19 to 21 in some.
- **At or over the age of majority:** the check passes them as an adult and stores nothing.

Birth information is asked for nowhere else, and the signed-in adult question only asks yes or no.

**Read the block cookie even when the box is ticked.** `ageGateCheck` reads the cookie itself, but only when you call it. A child who was refused could come back, tick the box and skip the check. So on the ticked path, call `blockedUntil(secret, cookieHeader)`. It returns the January they may try again from (`"YYYY-01"`), or `null` when there is no valid block. **`blockedUntil` only reads the cookie. When it returns a value, your handler refuses the sign-up.**

**The tick-only path is in `ageGateCheck`.** Pass `country`, `postalCode` and `ofAge: true` in `answers` when the person ticked the box, with no birth month or year. A country is required on every path, and a postal code (or a `region` your form worked out) is required where the table has regional ages, which is the US and Canada. A missing or unreadable one is refused with code `invalid`, and no cookie is set. If a `region` and a postal code both arrive and disagree, the higher consent age and the higher age of majority each apply, taken separately: `QC` with a British Columbia code gives 14 and 19, so a 13-year-old is refused and an 18-year-old is a minor. A `region` is trusted as your form's own answer, so work it out on the server and never take it straight from the browser. The check reads the block cookie first, so someone who was refused can't tick their way in, and then passes them as an adult. Nothing is stored. If birth month or year arrives with the tick, the birth information is checked and the tick is ignored. Only the boolean `true` counts: the string `"true"`, `1`, `false` or a missing field is checked as birth information and refused with code `invalid` when none is given. `blockCookie(secret, allowedFrom, secure = true)` is still there if your own handler turns someone away without calling the check. A refusal from `ageGateCheck` also carries `code`: `too-young` (under the country's consent age, which is 13 or more, and the block cookie is set), `blocked` (a valid block cookie from an earlier refusal) or `invalid` (an answer that couldn't be read). Host code can use it to send a child to your guardian sign-up without reading the message text.

```ts
import { ageGateCheck, applyAgeGate } from '@extantape/payload-plugin-age-gate'

const secret = process.env.PAYLOAD_SECRET!
const check = ageGateCheck({ secret })

// In your sign-up handler. Your form has already required country and postal code.
// Ticked: pass ofAge: true and no birth information. Unticked: pass the birth month and year.
const result = check({ answers: { country, region, ofAge: body.ofAge === true, birthYear, birthMonth }, req })
// result.refuse: too young, still blocked, or bad answers. result.code says which. Set each of result.setCookies.
// result.flag === 'minor': create the user, then applyAgeGate(payload, { userId, userData: result.userData, req })
// undefined: an adult. Create the user. Nothing is stored for an adult.
```

What the plugin does and doesn't cover of this today:

- **Month and year only:** supported. The picker (`BirthMonthYear`) and the check never take a day.
- **Ages by country:** supported, for every EU and EEA country (each one's GDPR Article 8 age, 13 to 16), the UK, the US and Canada with their regions (Quebec is 14), and JP, KR, CN, IN, SG, ID, PH, TH, MY, TW, HK, AU, NZ, BR, MX, AR, ZA, IL, RU and UA. India and South Africa treat everyone under 18 as a child, so people under 18 there are refused and sent to your guardian sign-up. AE is listed with majority 18 and the plugin minimum for consent. VN is listed at 16 (no statutory age; the Law on Children defines a child as under 16) and SA isn't listed, so it gets 13 and 18 and a log line. ID is 18, since Indonesian rules need a parent for everyone under 18; CH and UA are our own defaults, not law. Where sources disagreed or pointed higher, the table takes the higher age (NZ majority 20, BR consent 16). `docs/ages-sources.md` says which rows were confirmed from a page that was opened and which weren't. The check looks up the consent age and the age of majority for the country, and for the region where one is given and listed. A country that isn't in the table gets 13 and 18 and is logged. Where a country's ages differ by region and no region is given, the highest applies. The table hasn't been checked by a lawyer.
- **Tick box:** `AgeTickSignup` shows the country, the postal code and the pre-ticked box, with its label, and shows the birth picker when the box is unticked. It posts `ofAge` as the string `"true"` while ticked: your handler passes the boolean `true` to `ageGateCheck`. Use your own form if you prefer, and pass `ofAge: true` the same way.
- **The block cookie on the ticked path:** `ageGateCheck` reads it for you and refuses with code `blocked`. If your handler skips the check, read it yourself with `blockedUntil`. The cookie slows a child down and doesn't stop one: clearing cookies or opening a private window gets past it, as it did before. The plugin can't enforce the local age either. A ticked box passes at whatever age its label names, so the label is your form's job.
- **The tick names the local age:** a ticked box is a self-declaration at the age its label names, and the age check isn't run for it. `AgeTickSignup` builds the label from `tickAge`. With that label an 18-year-old in Alabama leaves the box unticked, gives birth month and year, and is flagged as a minor. If your own form shows a fixed "I'm 18 or older", ask everyone for birth month and year wherever `tickAge(country, postalCode)` is above 18. Otherwise an 18-year-old there who ticks the box is not flagged as a minor.
- **Country and postal code:** both are required, as above. The postal code is used for the lookup and never stored or sent anywhere. A country that isn't in the table gets 13 and 18. `ageGateCheck` logs the country code (nothing else) through `req.payload.logger.warn`, once per country for each check function, and the answer is unchanged. Pass your own `ages` to add one.
- **A tick-only refusal has no birth year to work from.** If your handler turns a ticked sign-up away itself, set the cookie with `blockCookie(secret, tickBlockUntil())`. `tickBlockUntil()` gives January of next year, the earliest a refused person could have a birthday year that qualifies, and never holds a birth month. The cookie itself lives for 400 days.
- **Guardian hand-off:** the plugin has no guardian step. A refusal carries a message and a `code`, and your form decides where to send the person. Use `code` on the server only, and show the same message either way, so a child who is probing learns nothing from the difference. If you route a refused child to a guardian sign-up, keep that address neutral, because a visible path tells anyone watching that the person was under the consent age.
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
    // ages: { ...AGES, XX: { consent: 13, majority: 18 } }, // after your lawyer's review. The table must be a plain object of data: keys upper-case, `CC` or `CC-REGION`, and each entry a plain object with whole-number consent from 13 and majority from consent, up to 130. A getter, a symbol key or a non-enumerable key stops start-up, and the exported lookups refuse it too. The plugin and the lookups work from a frozen copy of the keys the table lists, read once: a key the table hides from its own key list, as a Proxy can, is never read or used.
    // minimumAge: 16, // a whole number from 13 to 130, default 13. It is read once, when the check is made, so changing it afterward changes nothing.
  }),
]

// With @extantape/payload-plugin-signup, or your own form:
const check = ageGateCheck({ secret: process.env.PAYLOAD_SECRET! })
// check({ answers: { country, postalCode, birthYear, birthMonth }, req }) → { refuse, setCookies? } | { flag: 'minor', userData } | undefined
// It reads the stay-blocked cookie from req.headers. Too young: set each of setCookies as a Set-Cookie header on your response.
// After creating the user, record a minor with applyAgeGate(payload, { userId, userData, req }).
// The update and your `onEvent` audit entry always commit together: the plugin opens a transaction unless your `req`
// already has one. If `onEvent` throws, the plugin writes the minor flag again on its own and the error reaches you,
// so the account is never left looking like an adult. If your `req` already has a transaction, the create and this
// call share it: when it throws, roll the whole transaction back, so the account isn't left without its flag.
// The fields can't be written through access-checked creates, so passing userData with overrideAccess: false would drop it.
```

The tick form, for your sign-up page: `import { AgeTickSignup } from '@extantape/payload-plugin-age-gate/client'`. It asks for country and postal code, starts with the box ticked and shows the picker when it's unticked. The picker alone, for your form: `import { BirthMonthYear } from '@extantape/payload-plugin-age-gate/client'`. It posts `birthMonth` and `birthYear`, and every word can be replaced for translation.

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
