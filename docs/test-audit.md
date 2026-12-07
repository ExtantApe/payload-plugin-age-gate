# Test audit

Newest first.

## 2026-12-07: postal codes, country on every path, the tick form

- Promises: a US ZIP maps to Alabama, Nebraska or Mississippi (19, 19, 21) and every other US code to the country's 18; a Canadian code maps by first letter; a missing or invalid code gives the highest age and never a lower one; country is required on the tick path and a postal code or region where the table has regions; a region and a postal code that disagree take the higher age; an unlisted country gets 13 and 18 and still blocks under 13; a refused child who then ticks is blocked; a tick block date is a January at least a year out; the tick form starts ticked, requires country and postal code and posts no birth fields while ticked.
- Covered: `test/postal.test.ts` (19 cases, with the range edges, every Canadian letter, junk and wrong-type input, the fail-closed refusals) and `test/client.test.tsx` (4 cases, server-rendered). The 2026-12-03 tick tests now send a postal code.
- Gaps added: none left open from this change.
- Added after the owner's rulings, same day: the tick block date is January of next year (tested at the year edges and through the cookie); unlisted countries are logged once, code only, never with the postal code or birth data, a throwing logger leaves the answer unchanged, and a host's own table silences it; the table (all 27 EU ages, EEA and UK, every named market, VN and SA unlisted, AE listed, the higher ages for SI, NO, NZ, BR and ID, Quebec 14 by postal code, India and South Africa refusing under 18, no postal code needed without regions). 10 tests, 86 in all. After the source check, the changed values (SI 16, NO 15, NZ 20, BR 16, ID 16, AE added, VN removed) are pinned by those tests.
- Gaps skipped (and why): the table's values against the laws are not machine-checked, since that needs a reader of each law (see `docs/ages-sources.md`, which says which rows were not fetched). The form's state changes (typing a country, unticking) need a browser, so only the first render is covered. A full USPS table check is a data task, and only the three states whose age differs are mapped. Territory and military ZIPs follow the country's rule.

## 2026-12-03: recommended sign-up docs

- Promises: the README's new "Recommended sign-up" section claims only what the code does: month and year only; consent age and age of majority looked up by country and region; a country required by the check; a tick label built by the host from `ruleFor(country, region).majority` (18 by default, 19 for Alabama, 21 for Mississippi, and the highest of a country's regions when no region is given); a block cookie that `blockedUntil` reads on its own and `blockCookie(secret, allowedFrom, secure)` writes; no tick box, label, postal code, guardian step or guardian check in the plugin.
- Covered: each claim was read against `src/check.ts`, `src/ages.ts` and `src/index.ts`. The existing tests already cover the check by country, `ruleFor`, `blockCookie` and `blockedUntil`.
- Gaps added: none. No code changed.
- Gaps skipped (and why): the examples aren't run. They are sketches of a host's form and handler, and the calls in them are already tested. Building the label, and reading or setting the block cookie on the ticked path, are the host's code today, so there is nothing in the plugin to test for them yet.

## 2026-11-22: year-level storage and the fail-closed audit (0.2.0)

- Promises: minor status and the stay-blocked cookie hold only a year (always a January, never before the true majority or consent date), so no birth month can be worked back; old month values still read correctly and are rounded up when seen or saved; an old-format cookie that was edited or unsigned is refused; a missing or short secret is refused wherever a cookie is signed or checked; "not yet" never writes a month back to the field, the response or the audit; a failing audit leaves the account a minor and reports the failure; the update and its audit share one transaction.
- Covered: `test/check.test.ts` (the January rules at every month and age, December and January births, coarsen on junk and twice over, old cookies, forged cookies, two cookies, secrets) and `test/plugin.test.ts` (the transaction cases, the failed audit, "not yet", the audit never carrying the old month, `coarsenStoredAges`).
- Gaps skipped (and why): the docs-only CI gate is workflow plumbing, and 0.2.0 only changed version numbers.

## 2026-11-11: the stay-blocked cookie comes back as `setCookies`

Suite: 20 tests before, 20 after (`npx vitest run`); one test changed. Prompted by Sign-up's combo test, which found the cookie never reached a response: the check wrote it to `req.responseHeaders` of a copy of the request.

- **The change.** `ageGateCheck` returns `{ refuse, setCookies: [cookie] }` for someone too young and never writes to the request. It needs only `req.headers`, so it's typed `Pick<PayloadRequest, 'headers'>`. Sign-up sets `setCookies` on its response, refusals included (Sign-up's side of the contract, tested there).
- **Tests.** "the sign-up check": the refusal carries exactly one cookie, `HttpOnly`, `SameSite=Lax`, `Secure`, with a `Max-Age`; the request's `responseHeaders` stay empty; coming back with that cookie and an older year is still refused.
- **Mutation checks.** 2 mutations, each a Python string replace, restored exactly (checked by SHA-256). Both fail the suite: no `setCookies` on the refusal; the cookie written to `req.responseHeaders` as before.
- **Skipped.** The pairing end to end through Sign-up's endpoint is Sign-up's combo test (branch `combo-tests`), run against this branch locally; it isn't in this repo.

## 2026-11-11: only an exact `true` from `canSetMinor` passes

Suite: 18 tests before, 20 after (`npx vitest run`, real Payload, in-memory MongoDB, made-up accounts). Prompted by an access-control sweep across the plugins; the fix follows payload-plugin-sponsors. Kids' safety, so always covered.

- **The gap.** `canSetMinor`'s answer went straight into the field access of `minorUntil` and `minorCap` (create, update, and the cap's read), and `minorUntil`'s read was `self || await canSetMinor(...)`. Any truthy answer, `1`, `'yes'` or an object, let someone set, clear or read a child's minor status. A throw became a 500.
- **The change.** `src/access.ts`: `exactlyTrue` (only `true` passes; a throw or rejection is `false`) and `isStaff` (signed in, and `canSetMinor` answered exactly `true`). Both field guards use it.
- **Tests.** "only an exact yes from canSetMinor": each of `1`, `'yes'`, `{}`, a query-shaped object (`{ id: { exists: true } }`), a thrown error and a rejected promise. Staff and the child can't clear the status, staff can't create a minor, nobody else reads either field, the child still reads their own `minorUntil` and never the cap; every call resolves, none throws. Signed out is a no even with `true`. With `true`, staff read and change both. Then REST through `handleEndpoints` with a real login and a throwing `canSetMinor`: the read answers 200 without the field, the update answers below 500, and nothing changes.
- **Mutation checks.** 5 mutations, each a Python string replace on the file, restored byte for byte (checked by SHA-256). All 5 fail the suite: truthy passing in `exactlyTrue`; errors rethrown; `isStaff` without its sign-in check; the old `staff` guard; the old `selfOrStaff` read.
- **Skipped.** The client picker isn't covered by these tests. The entry below is the starter kit's and is now out of date: the promises are in the README, and `test/plugin.test.ts` and `test/check.test.ts` cover them.

## 2026-11-10: first audit (starter kit)

- Promises: none yet.
- Covered: none yet.
- Gaps added: none.
- Gaps skipped (and why): none.
