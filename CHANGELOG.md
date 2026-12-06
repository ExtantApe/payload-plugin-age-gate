# Changelog

## Unreleased

- **Security release: no. Host action: none, unless it wants the new tick-only path or the refusal code.** `ageGateCheck` takes `answers.ofAge === true` as a ticked box and passes an adult after reading the block cookie, so a refused child can't tick past it. Only the boolean `true` counts. Its refusals carry `code`: `too-young`, `blocked` or `invalid`. Tested: 6 new tests (the tick, every non-true value refused, tick against a block cookie, the codes for too-young, blocked and invalid, none for minors and adults). The README's tick-box lines are updated.

- **Docs:** the README describes a recommended sign-up for sites that only need an age check. The form asks everyone for country and postal code and shows a tick box whose label names the local age of majority: "I'm 18 or older" by default, "I'm 19 or older" in Alabama, "I'm 21 or older" in Mississippi. The age comes from `ruleFor(country, region).majority`, and the README shows how a host builds the label, since the plugin doesn't build it yet. Birth month and year (never the day) are asked only if the box is left unticked, and nowhere else. The check then answers by country: the consent age runs from 13 to 16, and a minor is anyone under that country's age of majority, 18 in most places and 19 to 21 in some. Hosts are told to read the block cookie with `blockedUntil` even when the box is ticked and to refuse when it returns a value, so a refused child can't tick the box and get in. A host that turns someone away without calling `ageGateCheck` sets the cookie itself with `blockCookie`. The section lists what the plugin supports today and what the host supplies: the tick box and its label, the postal code field (the plugin does nothing with it), the guardian and child account checks, and a guardian signing up from their own browser or device.

- **Docs, round 3:** the one-line description now reads "a birth month and year check at sign-up, or a self-declared tick box at the local age of majority". The README says a ticked box isn't checked, that the recommended box starts ticked, shows the local age, and asks for birth month and year when unticked, and that anyone who leaves it ticked is an adult account with no minor defaults and no block cookie, while `blockedUntil` still runs. It says the too-young and bad-answer messages differ and go only to the person who sent the answers, and that `blockCookie` keeps a January date and rounds any other month up to the next January.

Tested: docs only. The examples' `ageGateCheck`, `applyAgeGate`, `blockedUntil`, `blockCookie`, `ruleFor` and `tooYoungMessage` signatures, and each claim about ages, were checked against `src/index.ts`, `src/check.ts` and `src/ages.ts`.
Not tested: the examples weren't run, and no code changed.

## 0.2.0 (2026-11-17)

Privacy fixes from a security read on 2026-11-17. Raised by Captive Origins (K task and decision: see the pull request).

- **`minorUntil` no longer keeps the birth month.** It is January of the year after the person reaches their age of majority (and the cap is the same for the highest age anywhere), so the stored value, with the country and state, no longer gives the month. It is never earlier than the true date. **Trade-off:** an account counts as a minor for up to about 12 months longer. The "not yet" answer also moves a year on to a January. Month values already stored keep working; `coarsen()` rounds one up to a January.
- **The stay-blocked cookie holds only a year.** It was signed but readable, lasted 400 days and held the month someone could come back from, so anyone on a shared device could read a child's birth month. It now holds the earliest year they may come back (read as January) and a signature. The 400-day lifetime is unchanged, as it still has to outlast a retry. An old cookie with a valid signature still blocks, rounded up to a January; an edited or unsigned one is ignored. `ageCheck`'s `allowedFrom` and `tooYoungMessage` now give a January, so hosts that show "come back from {month}" will show January of a year.
- **`applyAgeGate` without a `req` makes its own request and transaction.** Before, `onEvent` was skipped and the host's audit ran outside the update. Now the update and `onEvent` commit together, and if `onEvent` throws the update is rolled back and the error is rethrown. With a `req`, nothing changes: the host owns the transaction.

Fixes from the EXTANT APE review of the first pass (age-gate#2, 2026-11-17):

- **An old account never writes its month back.** `askAgainUntil` rounds both its values up to a January, and the adult question reads `minorUntil` and `minorCap` rounded, for the field, the response and the audit. An old account is asked once its month's next January has come.
- **Fails closed when the audit fails.** If `onEvent` throws in `applyAgeGate`, the transaction is rolled back and the minor flag is written again on its own before the error is rethrown, so the new account never reads as an adult. If that write fails too, the error says to disable the account. In the adult question, a failed audit changes nothing, so the account stays a minor.
- **The audit never carries the old month.** `from` is rounded in every event.
- **Always one transaction.** `applyAgeGate` and the adult question open a transaction unless the `req` already has one, and leave a host's open transaction for the host to commit.
- **Always a January.** Both fields round any month written to them up to a January, whoever writes it, and refuse anything else.
- **`coarsen()` is safe on anything.** Null, empty or junk gives null, and a bare year is read as its January, so running it twice changes nothing. **Breaking:** it now returns `string | null`.
- **`coarsenStoredAges(payload)`** rounds every stored `minorUntil` and `minorCap` in one transaction, safe to run twice, and lists accounts it can't read.
- **The secret is checked everywhere.** `ageGateCheck`, `blockCookie` and `blockedUntil` throw on a missing secret or one under 32 characters.
- **Cookies:** with several `age-gate` cookies, the latest valid block wins. An old month cookie is replaced with a year cookie when it's seen.
- **README:** keep `createdAt` with staff, since with `minorUntil` it narrows the birth month; transactions need a replica set.

Tested: Vitest with a real Payload and an in-memory MongoDB replica set, made-up accounts. `minorUntil` and the consent block are never before the true date for majorities 18 to 21, in all twelve birth months, with December and January boundaries; the cookie value holds no month, tampering and old-format cookies are handled; `applyAgeGate` runs `onEvent` inside a transaction, rolls back on an audit failure and joins a host's `req`.
Also tested (age-gate#2): an old-format account through four "not yet" answers never shows a month in the field, the response or the audit; an audit failure leaves a new account a minor and changes nothing in the adult question; a host `req` with no transaction gets one, and one with a transaction is joined and left open; staff writing a month stores a January; `coarsenStoredAges` run twice; a member filtering or sorting on `minorUntil` learns nothing.
Not tested: a host's real database and audit collection; sign-up through Sign-up's endpoint; a standalone MongoDB without transactions.
