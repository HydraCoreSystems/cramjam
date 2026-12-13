# Finale v16: cold door repair, second cycle (source only)

Source only. No push, deploy, server change, store submission, signed build, spend, keys, price, product id, trial,
free tier, campaign or version change.

## Identity gate: exact base and candidate, read back

- Repository `HydraCoreSystems/cramjam`, tag `aab-v16`, branch `audit-fixes-v10`, commit
  `b228a1500eb83c329b5163cab68c2db534feeb85`. The checkout HEAD is exactly that commit before any edit.
- Candidate patch `finale-v16-cold-door-first-win.patch`: 21,187 bytes, SHA256
  `bb25d130c75452c07f71dd9bcd4d0c806cacf89d2a9839e2b79e33284b2c5acf`. Both values match the brief.
- The working tree before this cycle's edits was byte-identical to that patch against the base: `git diff HEAD`
  was 21,187 bytes and equal to the patch file with the `index` lines removed.
- `app.json` in this tree: version 1.0.0, `android.versionCode` 16, package `com.gatheringmoss.cramjam`.
- `main` is the old versionCode 7 line and was not used.

## Blockers fixed

### 1. Account first on every build paywall entry

- `src/app/paywall.tsx`: new `accountFirst` gate. When there is no account on the device and the reason is
  `build`, `pro-exhausted` or `server-limit`, the screen claims nothing about the allowance. It shows the heading
  "Sign in first", the sign in control, and no plan card, no Boost card, no price, no purchase button and no
  restore button. The reason list is narrow on purpose: `course` and `mock` need no account and are unchanged.
- `src/app/index.tsx`: the spent allowance line is a press target only when `state.user` is set. A signed out
  phone gets plain text plus the sign in control on the home screen. A tap cannot open the paywall.
- `src/app/settings.tsx`: `SEE PRO` renders only when signed in, and a signed out non-Pro student sees "Sign in
  below to see the Pro plans." The sign in section is already on that screen.
- A signed in spent free student with no Boost still reaches the true `build` paywall, unchanged.
- Deep links and stale entries are covered by the same `accountFirst` shape, not by one sentence.

### 2. Honest Pro heading on reason `build`

- `src/app/paywall.tsx`: the heading order is now account first, then Pro on `build`, then free builds left, then
  the static reason heading. A Pro student on `build` reads "Finale Pro" and "Your Finale Pro plan is active...".
  No free spent words appear, including in the `done` window right after a purchase or restore flips `nowPro`.
- The free-with-builds-left body no longer says "nothing is needed to keep going". It names the builds left and
  the plan facts. Singular and plural are correct.

### 3. Copy truth on touched surfaces

- `src/app/build.tsx`: the sign in note no longer says pasted text and photos need no sign in. It says reading
  them on the device needs no sign in, but making the set does.
- `src/app/paywall.tsx`: the signed out heading makes no allowance claim.
- `src/app/settings.tsx`: the signed out note says a plan is shown to the account that owns it.

## Trace from blocker to code to test

| Blocker | Code | Test |
| --- | --- | --- |
| Signed out spent home line | `src/app/index.tsx` allowance block | `home.render.test.tsx`: "signed out and spent, a tap opens no paywall and the sign in control is offered instead" |
| Signed out spent Settings entry | `src/app/settings.tsx` plan row | `settings.render.test.tsx`: "signed out and spent, it offers the sign in control and no SEE PRO entry" |
| Signed out heading claims nothing, no purchase | `src/app/paywall.tsx` `accountFirst` and product guards | `paywall.render.test.tsx`: the two "signed out" cases assert no spent words, no CHOOSE ANNUAL, no CHOOSE MONTHLY, no GET A BOOST PACK, no RESTORE PURCHASES, no display price |
| Signed out with builds left | home line and paywall gate | `home.render.test.tsx` third case; `paywall.render.test.tsx` signed out with 5 left |
| Signed in spent reaches true paywall | unchanged gate path | `home.render.test.tsx` and existing `state.test.ts` sixth build |
| Spent plus Boost | `paywall.tsx` Boost note | `paywall.render.test.tsx` Boost case |
| Pro on build | `paywall.tsx` heading order | `paywall.render.test.tsx` Pro case |
| Purchase or restore flip | `paywall.tsx` heading order | `paywall.render.test.tsx` "after buying Pro the heading stays honest" |
| One build left, singular | `paywall.tsx` count copy | `paywall.render.test.tsx` singular case |
| Month refill | `counterNow` in the screen and the gate | home and paywall refill cases |
| Store display prices only | unchanged price path | `paywall.render.test.tsx` three prices, long price |

## Files changed in this patch (cumulative from the v16 base)

1. `docs/build-reports/cold-door-first-win-v16.md` (cycle 1 report, from the candidate)
2. `docs/build-reports/cold-door-first-win-v16-cycle2.md` (this report)
3. `src/app/build.tsx`
4. `src/app/index.tsx`
5. `src/app/paywall.tsx`
6. `src/app/settings.tsx`
7. `src/core/release.test.ts`
8. `src/core/state.test.ts`
9. `src/core/store.ts`
10. `src/render/home.render.test.tsx`
11. `src/render/paywall.render.test.tsx`
12. `src/render/settings.render.test.tsx`

No server file, price, SKU, trial picker, free number, campaign or version file is in the diff. `counter.ts`,
`entitlement.ts`, `iap.ts`, `app.json` and `package.json` are unchanged.

## Tests added or extended this cycle (14 new)

- `src/render/home.render.test.tsx`: 5 tests (was 2). Signed in 4 left; signed in spent; signed out spent; signed
  out with builds left; last month's spent counter refills.
- `src/render/paywall.render.test.tsx`: 12 tests (was 4). Five free left; one left singular; spent; spent plus
  Boost; month refill; Pro on build; purchase flip; signed out spent; signed out with builds left; three store
  prices; long price; harness month check.
- `src/render/settings.render.test.tsx` (new): 3 tests. Signed out has no SEE PRO and shows sign in; signed in
  SEE PRO opens `/paywall` with reason `build`; Pro has no SEE PRO.
- `src/core/state.test.ts` keeps its 2 signed out build gate tests from cycle 1.

## Commands run, with counts

- `npx tsc --noEmit`: exit 0.
- `npx vitest run src/render/home.render.test.tsx src/render/paywall.render.test.tsx src/render/settings.render.test.tsx src/core/state.test.ts`:
  4 files, 48 tests passed, exit 0.
- `npx vitest run`: 23 files, 366 tests passed, exit 0 (was 22 files, 352 tests).
- `npx eslint src`: exit 0, 0 errors, 37 warnings (was 35; both new are import-order warnings in test files).
- `git apply --check` of the delivered patch on a clean `aab-v16` worktree: exit 0.

## What was only read, not run

- A phone, Google sign in, the Play purchase, a Boost restore, the trial offer picker and the store itself. No
  phone and no store were available. The render tests prove words, order and the absence of purchase controls,
  not a screen.
- On screen overflow: the web export stops on `expo-sqlite` `wa-sqlite.wasm`, and web is not the live platform.
  Overflow stays unchecked on a device.
- Server allowance: not run. The client still enforces the device counter; this cycle changes what the screens
  say and in which order, not the allowance source.

## Residual, stated plainly

The device counter is still the local enforcement. After a stranger signs in on a spent phone, the gate can still
read the device count and open the true build paywall. That is pre-existing behaviour and is not redesigned here.
An account or server allowance check is out of scope for this cycle.

## Version note

The tree still says 1.0.0 and versionCode 16 because nothing was built or uploaded. A store upload of this source
needs a higher versionCode from the Android workflow input.

## Hand off

The patch and the zip hold the 12 files above. Sizes and SHA256 are in `deliverables/SHA256SUMS-cycle2`. The
patch applies to a clean `aab-v16` checkout and is cumulative: it includes the cycle 1 candidate plus this cycle.
