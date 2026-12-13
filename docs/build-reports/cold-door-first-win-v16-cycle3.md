# Finale v16: cold door repair, third cycle (source only)

Source only. No push, deploy, server change, store submission, signed build, spend, keys, price, product id,
trial, free tier, campaign or version change. Live build 16 and the campaign were not touched.

## Identity gate: exact base and cumulative candidate, read back

- Repository `HydraCoreSystems/cramjam`, tag `aab-v16`, commit
  `b228a1500eb83c329b5163cab68c2db534feeb85`. The checkout HEAD is exactly that commit.
- Cumulative cycle 2 patch `finale-v16-cold-door-first-win-cycle2.patch`: 46,193 bytes, SHA256
  `ee09c1c7d275944ee064aa2783bc05bb2955f55d5bc875c34720a215bc900862`. Both values match the assignment.
- This cycle starts from the tree of that patch and delivers one cumulative patch from the base commit. The patch
  applies to a clean `aab-v16` checkout alone; the cycle 2 patch must not be applied first.
- `app.json`: version 1.0.0, `android.versionCode` 16, package `com.gatheringmoss.cramjam`, unchanged.

## Audits read

- Audit A: CLEAR for merging cycle 2 to source. It also names the iOS copy defect as a minor.
- Audit B: NOT CLEAR for merging cycle 2, because of blocker B1. B1 says `reason in HEAD` walks the prototype
  chain, so a deep link such as `cramjam://paywall?reason=constructor` skips account first and renders the plan
  cards and Restore with a blank heading on a signed out phone. Audit B also says the signed out tests hard-mock
  the reason to `build`, so they cannot see the defect, and that the absence checks run before the catalog
  settles. It asks for an own-key or allowlist parse and a rendered test that varies the param.

## Blocker B1, fixed in shape

`src/app/paywall.tsx`:

- The `in` test is gone. A new exported `paywallReason` uses a fixed allowlist of the five real reasons:
  `build`, `pro-exhausted`, `course`, `mock`, `server-limit`. A repeated query parameter takes its first value.
  A missing, empty, unknown or prototype name (`constructor`, `toString`, `__proto__`, `hasOwnProperty`, `valueOf`,
  `xyz`) defaults to `build`. The cast that hid the hole is gone.
- One small helper, `needsAccount`, names the reasons that stand on a device count: `build`, `pro-exhausted` and
  `server-limit`. `accountFirst` and `showBoost` both use it, so the two lists cannot drift apart.
- The behavior after the parse is unchanged: on a signed out phone with a build family reason, the screen says
  "Sign in first", offers the sign in control, and shows no plan card, no Boost card, no price, no purchase
  button and no Restore button. So an unknown or prototype reason can no longer reach the plan cards.
- `course` and `mock` keep their cycle 2 behavior. They need no account, and the assignment says no other scope.

## Platform correct sign in copy

- `src/components/SignIn.tsx`: new exported `signInProvider()` returns "Apple" on iPhone and iPad, "Google" on
  Android. It is the same rule the component already uses to choose the button, kept in one place.
- `src/app/paywall.tsx`: the account first `why` copy is now `Sign in with Apple.` or `Sign in with Google.`
  from `signInProvider()`, not a fixed Google sentence.
- `src/app/index.tsx`: the signed out home `why` copy uses the same helper.
- The button or system sheet was already correct on each phone. This cycle fixes the words above it. Android is
  the live target; an iOS build would have shown "Google" above an Apple button.

## Trace from blocker to code to test

| Blocker | Code | Test |
| --- | --- | --- |
| B1: prototype or unknown reason skips account first | `paywall.tsx` `paywallReason` allowlist | `paywall.render.test.tsx` parser cases and the ten varying-reason render cases |
| B1: missing reason defaults to build | `paywallReason` | parser missing, empty and `null` cases; rendered `null` case |
| B1: tests could not vary the param | test `useLocalSearchParams` reads the holder | ten rendered cases: `build`, `pro-exhausted`, `server-limit`, `constructor`, `toString`, `__proto__`, `hasOwnProperty`, `xyz`, `""`, missing |
| B1: absence checked before the catalog settles | rendered tests wait a tick and assert the catalog was asked | `settle()` plus `holder.catalogs > 0` before every "sells nothing" check |
| Unknown reason on a signed in phone still reaches the true build screen | `paywallReason` returns `build` | signed in `constructor` case sees the spent heading and `CHOOSE ANNUAL` |
| iOS copy named Google above an Apple button | `SignIn.tsx` `signInProvider`; paywall and home `why` | iPhone paywall case names Apple and the page has no "Google"; iPhone home case names Apple only |
| Android copy names the real provider | same | Android paywall and home cases name Google and the Google button |

## Files changed in this cumulative patch (14 files, from the v16 base)

1. `docs/build-reports/cold-door-first-win-v16.md` (cycle 1 report, from the candidate)
2. `docs/build-reports/cold-door-first-win-v16-cycle2.md` (cycle 2 report)
3. `docs/build-reports/cold-door-first-win-v16-cycle3.md` (this report)
4. `src/app/build.tsx`
5. `src/app/index.tsx`
6. `src/app/paywall.tsx`
7. `src/app/settings.tsx`
8. `src/components/SignIn.tsx`
9. `src/core/release.test.ts`
10. `src/core/state.test.ts`
11. `src/core/store.ts`
12. `src/render/home.render.test.tsx`
13. `src/render/paywall.render.test.tsx`
14. `src/render/settings.render.test.tsx`

No server file, price, SKU, trial picker, free number, campaign or version file is in the diff. `counter.ts`,
`entitlement.ts`, `iap.ts`, `app.json` and `package.json` are unchanged. The free numbers stay 5 builds,
2 courses and 2 mocks a month.

## Tests added this cycle (17 new)

- `src/render/paywall.render.test.tsx`: 28 tests (was 12). New: three parser cases; ten varying-reason signed out
  render cases, each after the catalog settled; one signed in prototype case; two platform copy cases. The reason
  is no longer hard-mocked to `build`.
- `src/render/home.render.test.tsx`: 6 tests (was 5). New: signed out and spent on iPhone names Apple only.
- `src/render/settings.render.test.tsx`: 3 tests, unchanged.
- `src/core/state.test.ts`: 28 tests, unchanged from cycle 1.

## Commands run, with counts

- `npx tsc --noEmit`: exit 0.
- `npx vitest run src/render/paywall.render.test.tsx src/render/home.render.test.tsx src/render/settings.render.test.tsx src/core/state.test.ts`:
  4 files, 65 tests passed, exit 0 (was 48).
- `npx vitest run`: 23 files, 383 tests passed, exit 0 (was 366).
- `npx eslint src`: exit 0, 0 errors, 37 warnings, the same count as cycle 2.
- `git apply --check` of the delivered patch on a clean `aab-v16` worktree: exit 0.

## What was only read, not run

- A phone, real Apple sign in, real Google sign in, the Play purchase, a Boost restore, the trial offer picker
  and the store itself. None were available. The render tests prove words, order and the absence of purchase
  controls; they do not prove a screen.
- The iOS screen was rendered in the test only, with the Apple button mocked. No iPhone was used.
- On screen overflow: the web export stops on `expo-sqlite` `wa-sqlite.wasm`, and web is not the live platform.
  Overflow stays unchecked on a device.
- Server allowance: not run. The client still enforces the device counter. This cycle changes reason parsing and
  sign in words, not the allowance source.

## Residual, stated plainly

The device counter is still the local enforcement. After a stranger signs in on a spent phone, the gate can still
read the device count and open the true build paywall before the server is asked. That is pre-existing behavior
and is not redesigned here. An account or server allowance check is out of scope for this cycle.
`course` and `mock` signed out still show their own plan surface, as before and as accepted by Audit B.

## Version note

The tree still says 1.0.0 and versionCode 16 because nothing was built or uploaded. A store upload of this source
needs a higher versionCode from the Android workflow input.

## Hand off

The patch and the zip hold the 14 files above. Sizes and SHA256 are in `deliverables/SHA256SUMS-cycle3`. The patch
applies to a clean `aab-v16` checkout and is cumulative: it includes the cycle 1 candidate, cycle 2 and this
cycle. Re-audit this exact patch; submission still needs two independent audits of the exact bundle plus phone,
sign in and purchase proof.
