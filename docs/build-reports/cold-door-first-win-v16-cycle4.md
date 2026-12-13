# Finale v16: cold door repair, fourth cycle (source only)

Source only. No push, deploy, server change, store submission, signed build, spend, keys, price, product id,
trial, free tier, campaign or version change. Live build 16 and the campaign were not touched.

## Identity gate: exact base and cumulative candidate, read back

- Repository `HydraCoreSystems/cramjam`, tag `aab-v16`, commit
  `b228a1500eb83c329b5163cab68c2db534feeb85`. The checkout HEAD is exactly that commit.
- Cumulative cycle 3 patch `finale-v16-cold-door-first-win-cycle3.patch`: 62,471 bytes, SHA256
  `f7c8634d42d58b96e2093d106b6a2d18cee75755a0fdf190a9869cb29021e36a`. Both values match the assignment.
- This cycle starts from the tree of that patch and delivers one cumulative patch from the base commit. The patch
  applies to a clean `aab-v16` checkout alone; no earlier patch must be applied first.
- `app.json`: version 1.0.0, `android.versionCode` 16, package `com.gatheringmoss.cramjam`, unchanged.

## Audits read

- Audit A: CLEAR for merging cycle 3 to source. It found no blocker. It traced Pro on a build reason, a Pro flip
  on build, and the platform sign in copy. It did not render course or mock for Pro.
- Audit B: NOT CLEAR for merging cycle 3, because of blocker B1. B1 says an active Pro plan on the known `course`
  or `mock` reason still shows the free spent heading ("Your two free courses are used", "You've used this
  month's free mock exams"). It says the same happens after a purchase or restore flip while the paywall is open.
  It also says a fresh already Pro phone on those reasons gets the annual and monthly plan cards, prices and
  purchase buttons under the false spent copy. Audit B accepts the cycle 3 allowlist and build family account
  first work, and asks for rendered course and mock Pro and flip tests.

## Blocker B1, fixed in shape

`src/app/paywall.tsx`:

- A new helper, `planCovers`, names the reasons that stand on the free allowance: `build`, `course` and `mock`.
  An active plan already covers these three.
- A new constant, `PRO_ACTIVE`, is the one heading an active plan gets: "Finale Pro", a body that names the plan
  as active, and the words "Nothing is charged unless you choose another plan."
- The heading order is now: account first? then sign in first. Else an active plan on a covered reason? then the
  plan heading. Else the build free allowance words. Else the reason's own words. So an active plan can no longer
  reach a free spent heading, on any reason or entry path.
- `pro-exhausted` and `server-limit` keep their own true headings for Pro. Those headings speak about the plan's
  real monthly limit, not a free allowance, so they are deliberate and unchanged.
- The plan cards, prices and purchase buttons are now drawn only when the plan is not active. Pro is not sold the
  plan it already has. The Finals Boost card still shows for Pro on the build family, because a Boost adds builds
  beyond the plan. Restore stays.

## Trace from blocker to code to test

| Blocker | Code | Test |
| --- | --- | --- |
| B1: Pro on `course` shows "Your two free courses are used" | `planCovers` plus `PRO_ACTIVE` for `course` | Pro course case: plan heading, no course spent words, no plan price |
| B1: Pro on `mock` shows "You've used this month's free mock exams" | same for `mock` | Pro mock case: plan heading, no mock spent words, no plan price |
| B1: Pro on `build` was already honest, but kept plan cards | `PRO_ACTIVE` for `build`; plan cards gated on `!nowPro` | Pro build case: plan heading, no plan price |
| B1: purchase or restore flip on `course` keeps the free spent heading | `nowPro` is read before the heading on every render | flip test on `course`: free heading before, plan heading and YOU'RE IN after, no plan card |
| B1: purchase or restore flip on `mock` keeps the free spent heading | same | flip test on `mock`, same checks |
| B1: genuine Pro limits keep their own headings | `HEAD` still serves `pro-exhausted` and `server-limit` | Pro `pro-exhausted` and `server-limit` cases: true heading, Boost, no plan card |
| B1: an already Pro phone could start a plan purchase | plan cards drawn only when `!nowPro` | every Pro case checks no `CHOOSE ANNUAL`, no `CHOOSE MONTHLY`, no annual or monthly price |

## Files changed in this cumulative patch (15 files, 993 insertions, 14 deletions, from the v16 base)

1. `docs/build-reports/cold-door-first-win-v16.md` (cycle 1 report)
2. `docs/build-reports/cold-door-first-win-v16-cycle2.md` (cycle 2 report)
3. `docs/build-reports/cold-door-first-win-v16-cycle3.md` (cycle 3 report)
4. `docs/build-reports/cold-door-first-win-v16-cycle4.md` (this report)
5. `src/app/build.tsx`
6. `src/app/index.tsx`
7. `src/app/paywall.tsx`
8. `src/app/settings.tsx`
9. `src/components/SignIn.tsx`
10. `src/core/release.test.ts`
11. `src/core/state.test.ts`
12. `src/core/store.ts`
13. `src/render/home.render.test.tsx`
14. `src/render/paywall.render.test.tsx`
15. `src/render/settings.render.test.tsx`

No server file, price, SKU, trial picker, free number, campaign or version file is in the diff. `counter.ts`,
`entitlement.ts`, `iap.ts`, `app.json` and `package.json` are unchanged. The free numbers stay 5 builds,
2 courses and 2 mocks a month, and Pro stays at 50 builds a month.

## Tests added this cycle (7 new)

- `src/render/paywall.render.test.tsx`: 35 tests (was 28). New, all after the catalog settled:
  - three Pro cases, one each for `build`, `course` and `mock`, each at 5 builds used, each checks the plan
    heading, the absence of every free spent sentence, and the absence of both plan cards and both prices;
  - two flip cases, `course` and `mock`, each checks the free spent heading before a real `recordPurchase` Pro
    flip and the honest plan heading after it, with no plan card;
  - two honest limit cases, `pro-exhausted` and `server-limit`, each checks the true heading, the Boost card and
    the absence of the plan cards and prices.
- `src/render/home.render.test.tsx`: 6 tests, unchanged.
- `src/render/settings.render.test.tsx`: 3 tests, unchanged.
- `src/core/state.test.ts`: 28 tests, unchanged.

## Commands run, with counts

- `npx tsc --noEmit`: exit 0.
- `npx vitest run src/render/paywall.render.test.tsx src/render/home.render.test.tsx src/render/settings.render.test.tsx src/core/state.test.ts`:
  4 files, 72 tests passed, exit 0 (was 65).
- `npx vitest run`: 23 files, 390 tests passed, exit 0 (was 383).
- `npx eslint src`: exit 0, 0 errors, 37 warnings, the same count as cycle 3.
- `git apply --check` and `git apply` of the delivered patch on a clean `aab-v16` worktree: exit 0. All 15 applied files were byte identical to the zip.

## What was only read, not run

- A phone, real Apple sign in, real Google sign in, the Play purchase, a Boost restore, the trial offer picker
  and the store itself. None were available. The render tests prove words, order and the absence of purchase
  controls; they do not prove a screen.
- The flip is a real entitlement change through the store in the test, not a store purchase. No money moved.
- On screen overflow: the web export stops on `expo-sqlite` `wa-sqlite.wasm`, and web is not the live platform.
  Overflow stays unchecked on a device.
- Server allowance: not run. The client still enforces the device counter. This cycle changes the Pro heading and
  the plan surface, not the allowance source.

## Residual, stated plainly

The device counter is still the local enforcement. After a stranger signs in on a spent phone, the gate can still
read the device count and open the true build paywall before the server is asked. That is pre-existing behavior
and is not redesigned here. An account or server allowance check is out of scope for this cycle.
`course` and `mock` signed out still show their own plan surface, as before and as accepted by Audit B. A Pro
student who reaches a real Pro limit on `pro-exhausted` or `server-limit` still sees that true heading, and can
still buy a Boost there.

## Version note

The tree still says 1.0.0 and versionCode 16 because nothing was built or uploaded. A store upload of this source
needs a higher versionCode from the Android workflow input.

## Hand off

The patch and the zip hold the 15 files above. Sizes and SHA256 are in `deliverables/SHA256SUMS-cycle4`. The patch
applies to a clean `aab-v16` checkout and is cumulative: it includes the cycle 1 candidate and cycles 2, 3 and 4.
Re-audit this exact patch; submission still needs two independent audits of the exact bundle plus phone, sign in
and purchase proof.
