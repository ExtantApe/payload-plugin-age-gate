# Test audit

Newest first.

## 2026-12-09: a host hook rewriting the same account (K1174)

Suite: 134 tests before, 139 after (`npx vitest run`). Kids' safety and the audit trail, so always covered.

- **Promise:** every change to `minorUntil` has an event or is refused. A host hook that rewrites the same account's flag inside the plugin's own update is refused and rolled back (the plugin reads the account back after its write).
- **Tests added** (`test/plugin.test.ts`, 'a host hook that rewrites the same account'): one each for `applyAgeGate` (refuses, minor flag kept, no false `minor-set`), `coarsenStoredAges` (refuses, stored value unchanged) and the adult question (refuses, account stays a minor, no event); `coarsenStoredAges` when the hook clears the field the pass did not write; and a host read hook that hides `minorUntil` not making a correct write refuse. Each failed before the fix. The first review round (security reviewer) found the last two.
- **Known limit, not covered by a test:** a host hook that fires on every write also fires on `applyAgeGate`'s fail-closed rewrite, which runs outside a transaction and so commits. The rewrite is read back and the call throws, but the account can end with the flag cleared and no event. This is better than before (a false `minor-set` and success) and is stated in the README. Caller-owned transactions: the caller must roll back after this error.

## 2026-12-09: whose change an event names

Suite: 132 tests before, 134 after (`npx vitest run`). Kids' safety and the audit trail, so always covered.

- **Promises:** a change a host hook makes to another account's `minorUntil` during the plugin's own update sends that account's event; and an event's `by` says `staff` only when `canSetMinor` says so. `by` describes the request, so a host hook's write to another account inside a staff request reads `staff`.
- **Tests added** (`test/plugin.test.ts`, 'whose change an event names'): a host afterChange that sets another account's `minorUntil` during `applyAgeGate` sends that account's `minor-set`; a host write with `overrideAccess` on the member's own request is `self`, on another member's request `system`, and on staff's `staff`.
- **Mutation checks.** Putting back the plain `ageGate` marker check fails the first; putting back `req.user ? 'staff' : 'system'` fails the second. Restored.
- **Known gap, not covered:** a host hook that changes the same account's `minorUntil` inside the plugin's own update sends no event (already true on main). `applyAgeGate` then logs `minor-set` while the stored value ends empty, `coarsenStoredAges` logs nothing, and the adult endpoint answers a `minorUntil` it didn't store. The README states the limit; the fix is a separate change.
- **Gaps skipped (and why):** a host hook changing another account inside `coarsenStoredAges` or the adult endpoint. The first test covers that case only for `applyAgeGate`; the other two pass the same kind of marker, but they aren't tested here.

## 2026-12-08: `minimumAge` is read once, wherever it is read

Suite: 130 tests before, 132 after (`npx vitest run`). Kids' safety, so always covered.

- **Promise:** `ageGate`, `ageGateCheck` and `ageCheck` each read `minimumAge` once, check that value and use that same value, so a value changed later, or a getter that answers differently on each read, can't pass the check with one value and set the rule with another.
- **Tests added** (`test/plugin.test.ts`, 2 cases): `ageGateCheck` with `minimumAge` changed afterward to 0, 12, 13, 131, '16', null, NaN or Infinity still refuses a 15-year-old under 16; a getter that answers 16 on its first read and 5 after it leaves a 15-year-old refused by `ageGateCheck` and too young in `ageCheck`, and `ageGate` stores 16.
- **Mutation checks.** The old per-call read in `ageGateCheck` makes the first fail; putting back the second read in all three places makes the getter test fail. Restored.
- **Gaps skipped (and why):** none for this change.

## 2026-12-08: the plugin's own changes keep their marker off the caller's request

Suite: 127 tests before, 130 after (`npx vitest run`). Kids' safety, so always covered.

- **Promise:** every staff change to `minorUntil` sends an event, including one made with a request the plugin has already used. The plugin's own updates (`applyAgeGate`, "Are you an adult now?", `coarsenStoredAges`) mark themselves with `context: { ageGate: true }`, and that marker must not stay on the caller's `req.context`.
- **Tests added** (`test/plugin.test.ts`, 3 cases): for each of the three, the plugin runs with a request, the request's context has no marker afterwards, and a staff clear with that same request sends one `minor-cleared` event.
- **Mutation check.** Passing the caller's request straight through again makes all 3 fail; restored.
- **Gaps skipped (and why):** none for this change.

## 2026-12-08: the table is read once, nothing under 13, minimumAge checked

Suite: 114 tests before, 127 after (`npx vitest run`). Kids' safety, so always covered.

- **Promises:** every lookup works from one checked, frozen read of the table, so what passed the check is what is used. Symbol keys, hidden keys and getters (on the table or an entry) are refused. No entry may give a consent age under 13 (owner's rule, 2026-11-10), and majority is never below consent. `minimumAge` must be a whole number from 13 to 130, checked in `ageGate`, `ageGateCheck` and `ageCheck`.
- **Tests added** (`test/plugin.test.ts`, 13 cases): consent 0, 5 and 12 refused (majority 0 included) at start-up and in `ageCheck`, with 13 and 13 accepted; a hidden key, a symbol key, a getter on the table and a getter on a frozen entry refused, through start-up, `ruleFor` and `tickAge`; a Proxy entry that changes after its first read, where `tickAge` uses the value it checked and the next lookup refuses the changed value; a note kept and a non-string note refused; `minimumAge` NaN, 10, 12, 13.5, 131, Infinity, a string and null refused in all three places, and 13, 16 and none accepted.
- **Mutation checks.** 5 mutations by hand, each restored: consent floor back to 0 (1 test fails), `Object.keys` in place of `Reflect.ownKeys` (1), descriptors read through getters (2), `ruleForPostal` without its single read (1), and `minimumAge` accepting any number (6).
- **Gaps skipped (and why):** a real Payload boot with a bad `minimumAge`, for the same reason as a bad table. A Proxy can still answer anything to its own traps, but every value used comes from the one read, so the copy is checked whatever it answers.

## 2026-12-08: the whole ages table is checked, everywhere it is read

Suite: 103 tests before, 114 after (`npx vitest run`). Kids' safety, so always covered.

- **Promises:** a host table that isn't a non-empty plain object, or has an entry without whole-number consent and majority (majority no lower than consent), stops start-up in `ageGate` and `ageGateCheck`. Every exported lookup (`ruleFor`, `ruleForPostal`, `tickAge`, `regionFromPostal`, `isListed`, `hasRegions`, `maxMajority`, `ageCheck`, `assertAllowedAge`) refuses the same tables, bad keys included. `ageGateCheck` works from its own frozen copy, and `AGES` is frozen.
- **Tests added** (`test/plugin.test.ts`, 11 cases): null, a number, a boolean, an array, a function and an empty object refused at start-up and in `ageGateCheck`; entries with a missing, non-numeric or fractional age, or majority below consent; a Mississippi 19-year-old through every exported lookup with a lower-case region key, and the same table written correctly keeping them a minor; null, an array and an empty table refused by the lookups; changes to the host's object after start-up ignored; the built-in table frozen.
- **Mutation checks.** 2 mutations by hand, each restored: the check taken out of `ruleFor` (2 tests fail), and `ageGateCheck` using the host's object without a copy (1 test fails).
- **Gaps skipped (and why):** a real Payload boot with a bad table, as before. The client form calls `tickAge`, so a bad table there throws while rendering; that is covered by the `tickAge` test and isn't rendered separately.

## 2026-12-07: ages table keys must be upper-case

Suite: 96 tests before, 103 after (`npx vitest run`). Kids' safety, so always covered.

- **Promise:** a host `ages` key that `ruleFor` can never match (lower case, mixed case, spaces around it, or not shaped like `CC` or `CC-REGION`) stops start-up in `ageGate` and `ageGateCheck`, with every bad key named in one message. Before, such a region silently followed its country's rule, which can be lower.
- **Tests added** (`test/plugin.test.ts`, 7): a lower-case country key, a mixed-case region key, a key with spaces, a key of the wrong shape (`USA`), several bad keys reported together with a good one left out of the message, the same refusal from `ageGateCheck`, and the default table and a good host table passing.
- **Mutation check.** 1 mutation by hand, restored: the check switched off made 6 tests fail (the passing-table test still passes, as it should).
- **Gaps skipped (and why):** a real Payload boot with a bad table, because the throw happens in the plugin function before Payload builds its config. The check is on key shape only; whether a region code is a real one is the host's table to get right.

## 2026-12-07: review fixes, a region against a postal code and regions a host adds

Suite: 86 tests before, 96 after (`npx vitest run`). Kids' safety, so always covered.

- **What the review found.** High: when a region and a postal code disagreed, `ageGateCheck` picked one place by its age of majority alone and used that place's consent age too. A 13-year-old with region `QC` (consent 14) and an Ontario code passed, and so did one with region `BC` and a Quebec code. The earlier test for the disagreement only covered majority in the US. Medium: the lookup maps only US and Canadian codes, so with a host's own region in the table (`AU-XX`, `US-CA`) a valid code got the country's base rule and failed open. Low: the CHANGELOG said 85 tests while the README and the run said 86.
- **The change.** The higher consent age and the higher age of majority are each taken (`stricter` in `src/ages.ts`). `ruleForPostal` gives a valid code it can't place the highest of each age among the country's regions and marks it `mapped: false`. A code starting with X takes the higher of each age of the two territories.
- **Promises:** neither a region nor a postal code can lower the consent age or the age of majority; a code that can't be placed never gets less than the country's strictest region; a code that can be placed keeps its own region's rule; the default table's answers are unchanged (Texas 18).
- **Tests added** (`test/postal.test.ts`, 10): a 13-year-old refused, with the block cookie, for QC against ON and BC in both directions, and a 14-year-old let in as a minor; an 18-year-old a minor for BC against ON and QC in both directions, and a 19-year-old an adult; QC with BC giving 14 and 19; AL against TX, and MS against AL and NE, in both directions; a host table with consent 16 in one state; host-added `AU-XX`, `AU-YY` and `US-CA` (a code that can't be placed gets 16 and 21, through `ruleForPostal`, `tickAge` and the check); a California-style ZIP and a Texas ZIP under that table, with Alabama still placed; a missing or unreadable code still refused; a region given beside a code that can't be placed never lowering its ages, a region given alone keeping its exact ages, and a placed code still counting against a region; the territories split by a host.
- **Mutation checks.** 2 mutations by hand, each restored. Both fail the suite: consent taken from the place with the higher majority (5 tests fail); the highest-of-regions rule for an unplaced code switched off (2 tests fail).
- **Found in the lead's review and closed:** the first fix let a region given beside a code that can't be placed decide alone, so a lenient region with any valid code failed open. A region now only ever raises the ages a code gives.
- **Gaps skipped (and why):** a `region` given alone is the host's answer and is trusted, as before; whether a host takes it from the browser is the host's code, and the README says to work it out on the server. A region name the table doesn't list still follows its country's rule. The CHANGELOG and README counts now both say 96, matching the run.

## 2026-12-07: postal codes, country on every path, the tick form

- Promises: a US ZIP maps to Alabama, Nebraska or Mississippi (19, 19, 21) and every other US code to the country's 18; a Canadian code maps by first letter; a missing or invalid code gives the highest age and never a lower one; country is required on the tick path and a postal code or region where the table has regions; a region and a postal code that disagree take the higher age; an unlisted country gets 13 and 18 and still blocks under 13; a refused child who then ticks is blocked; a tick block date is a January at least a year out; the tick form starts ticked, requires country and postal code and posts no birth fields while ticked.
- Covered: `test/postal.test.ts` (19 cases, with the range edges, every Canadian letter, junk and wrong-type input, the fail-closed refusals) and `test/client.test.tsx` (4 cases, server-rendered). The 2026-12-03 tick tests now send a postal code.
- Gaps added: none left open from this change.
- Added after the owner's rulings, same day: the tick block date is January of next year (tested at the year edges and through the cookie); unlisted countries are logged once, code only, never with the postal code or birth data, a throwing logger leaves the answer unchanged, and a host's own table silences it; the table (all 27 EU ages, EEA and UK, every named market, VN and SA unlisted, AE listed, the higher ages for SI, NO, NZ, BR and ID, Quebec 14 by postal code, India and South Africa refusing under 18, no postal code needed without regions). 10 tests, 86 in all. After the source check, the changed values (SI 16, NO 15, NZ 20, BR 16, ID 16, AE added, VN removed) are pinned by those tests.
- 2026-12-11 (K1196): SI is now 15 and NO 13, read from the official laws (ZVOP-2 article 8(1), Personal Data Act section 5). The table tests pin both values and the edges (Slovenia 14 refused, Norway 12 refused, and 16- and 14-year-olds let in as minors, chosen so the test holds in every month). 140 tests in all.
- 2026-12-11 (K1197): ID consent 18 and VN 16 are pinned with month-proof edges; SG and the labelled CH, UA and BR rows are unchanged in value. VN is now listed, so the unlisted-country logging tests use SA. 142 tests in all. Eight older tests that failed every January (a birthMonth of 1) now use a December birth, exact all year.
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
- 2026-12-14 (K1309): BR consent is 17, pinned by the table value and by edges at 16 (refused) and 17 (passes, flagged minor), built from a December birth so they hold in any month. The new edges fail on 0.4.3. Gaps skipped: the law itself is not machine-checked.
