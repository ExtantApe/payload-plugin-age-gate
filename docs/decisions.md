# Decisions

- 2026-11-10: built as its own agnostic plugin (the owner's rule: "they should be their own agnostic plugins that aren't dependent on each other but work seamlessly"). It knows nothing about sign-up, guardians or roles. The first site that used it wires it into its sign-up plugin through `checks`.
- 2026-11-10 (owner): 13 and up, or the place's age of digital consent; the birth date is never stored; a minor isn't one indefinitely; only staff set it after sign-up.
- The ages table isn't legal advice and hasn't been checked by counsel. Each site using the plugin has it checked for the places it serves.
- 2026-11-13: moved to the ExtantApe GitHub organization and the `@extantape` npm scope at the same version. EXTANT APE owns its reusable tools and licenses them to the platform. The earlier package name is deprecated with a pointer here, and GitHub redirects the old repository address.
- 2026-11-17: after a security read, a stored or cookie date is year-only (a January) rather than a month, because a month plus country gives away a child's birth month. Accepted cost: up to about 12 months longer as a minor, never shorter. `applyAgeGate` opens its own transaction when given no `req` instead of requiring one, because the update and its audit entry belong together and a sign-up that forgets `req` should not skip the audit.
- 2026-12-03: the README recommends a tick box as the whole sign-up check, with birth month and year (never the day) asked only when it is left unticked, and nowhere else. The tick's label names the local age of majority from `ruleFor(country, region).majority`: "I'm 18 or older" by default, "I'm 19 or older" in Alabama, "I'm 21 or older" in Mississippi. The owner ruled on five points (owner, 2026-12-03):
  - Tick-only path: "Yes, new code PR after #5 (Recommended)"
  - Country: "I mean country and postal are the only required things. So everyone needs to fill it out yes"
  - Under-13: "Reason code, keep block (Recommended)"
  - Consent age: "Fix the wording in #5 (Recommended)"
  - Tick label: "Tick names the local age (Recommended)"

  So the README says the consent age is set per country, from 13 to 16, and that a minor is anyone under the country's age of majority. A code pull request follows for the tick-only path, for a reason code on under-13 refusals that host code can read (the block cookie stays), and for the postal code field. Until it lands, the host's form owns the tick box and its label, the postal code and the region worked out from it, the guardian hand-off, and the block cookie on the ticked path: reading it with `blockedUntil`, refusing when it returns a value, and setting it with `blockCookie` wherever the host turns someone away without calling `ageGateCheck`.
