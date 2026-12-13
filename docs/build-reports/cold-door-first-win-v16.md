# Finale v16: cold door and first win repair

Source only. No server deploy, no push, no signed build, no store submission, no purchase, no keys.

## Identity gate: the live source, proved

The live Android build 16 is tag `aab-v16`, commit `b228a1500eb83c329b5163cab68c2db534feeb85`. Four records agree:

1. Tag `aab-v16` points at `b228a1500eb83c329b5163cab68c2db534feeb85` ("Finale v16: block WAKE_LOCK with evidence, rebuild question pairs, seam test, report", 2026-12-11 16:25:21 -0500).
2. GitHub release "CramJam Android AAB versionCode 16" (id 478876453) has `target_commitish` `b228a1500eb83c329b5163cab68c2db534feeb85`, tag `aab-v16`, published 2026-12-11T21:48:55Z, with asset `cramjam-16.aab`, 71,790,782 bytes, sha256 `b53f8301cd7a4d34f3a478a431ed4e6cba208077ea59a3dc871fdd1b09a86d20`.
3. Workflow run 48879030320, "Android Build (AAB)", `workflow_dispatch`, head branch `audit-fixes-v10`, head sha `b228a1500eb83c329b5163cab68c2db534feeb85`, conclusion success. That branch head is the same commit.
4. `app.json` in that tree: `version` 1.0.0, `android.versionCode` 16, package `com.gatheringmoss.cramjam`.

`main` is `51a9b330aa632ec3ebcbf1a0fa6190479255fe1a`, which is versionCode 7 ("Check purchases with the server and bump to versionCode 7"). `main` is not the live source and was not repaired.

The branch names in the request (codex/finalize-cramjam, hydra/finale-build-19 and the rest) are not heads in this repository. The remote heads are listed in `git ls-remote`: the newest is `audit-fixes-v10` at the v16 commit. The tag, the release asset and the workflow run are the record, and they agree. The gate passes on those records, not on a branch name.

This session's starting checkout (main line) was not the live source, so all work was done on a new local branch `finale-v16-repair`, cut from `aab-v16`. Nothing was pushed.

## What was wrong at the cold door

All 343 tests passed on the live source, so these are behaviour gaps the tests did not hold.

1. **The paywall could come before the first Study Build.** On the home screen the allowance line was a press target that always opened the paywall, even at "5 OF 5 FREE STUDY BUILDS LEFT THIS MONTH". `src/app/paywall.tsx` then printed "You've used this month's free Study Builds", which was false. Settings, SEE PRO reached the same false heading.
2. **A signed out phone could be paywalled.** `AppStore.runBuild` asked the build gate before the account. A device count is not proof of a stranger's allowance: a signed out phone with 5 builds used showed a paywall instead of the sign in control, and the free tier does not allow that account to be judged before it is known.

## What changed

- `src/core/store.ts`, `runBuild`: the sign in check now comes before the build gate. A signed out phone always gets `needs-signin` (nothing sent, nothing spent). After sign in the gate is asked again, so a spent allowance still shows the paywall and an allowed free build runs straight through.
- `src/app/index.tsx`: the allowance line is plain text while a free build remains. It opens the paywall only when the allowance really is spent (no free builds and no boosts). The Pro line still goes to Settings.
- `src/app/paywall.tsx`: the "build" heading says the allowance is spent only when it is. A free student with builds left sees "Finale Pro", how many builds are left this month, and that nothing is charged unless they choose a plan. When free builds are 0 but Boost builds remain, a note says the next build is already covered.

No price, product id, free number or campaign was changed. The Android annual trial offer picker is untouched.

## Tests added (9)

- `src/core/state.test.ts`: a signed out phone is asked to sign in before any paywall, even with a spent count on the device, and the gate speaks after sign in; a signed out stranger with a free build spends nothing on the way to the sign in control, then builds and counts one.
- `src/render/home.render.test.tsx` (new): with a free build left the allowance line is plain text and a tap opens no paywall; with the allowance spent a tap opens the paywall for a build.
- `src/render/paywall.render.test.tsx` (new): with builds left it never says the allowance is used and names the builds left; with the allowance spent it says so; the three prices on the page are the store's display prices and no other; a long store price is shown whole, not cut.
- `src/core/release.test.ts`: no shipped source file writes a price of its own (a currency symbol or code with cents). `"$1"` in a regex replace is not a price.

## What was run

- `npx tsc --noEmit`: exit 0.
- `npx vitest run`: 22 files, 352 tests passed, exit 0.
- `npx eslint src`: 0 errors, 35 warnings, exit 0. The 35 are the existing style warnings (5 more than the v16 report's 30 because the new files add import-order warnings).

## What was only read, not run

- The phone, the Play purchase, the Boost restore and the sign in itself. No phone was available, so the sign in control and the paywall were not looked at. The render tests prove the words and the call paths, not the screen.
- Overflow: read on the cold door screens (home, build, paywall). Text wraps, no fixed height holds text, and no allowance, price or note string uses `numberOfLines`. A render test shows a long store price whole. Not measured on a device or in a browser: the web export stops on `expo-sqlite` `wa-sqlite.wasm` resolution, which is not the live platform. Treat overflow as unchecked on a screen.
- Restore and purchase paths: code and existing tests read. `restoreEverything` asks the store and the server independently and says which answered; the paywall and Settings share it. Not changed and not run against a store.

## Free tier, prices, campaign

- 5 Study Builds, 2 courses and 2 mock exams a month, refilling monthly, no card: `FREE_BUILDS_PER_MONTH`, `FREE_COURSES`, `FREE_MOCKS_PER_MONTH` are 5, 2, 2. The copy test holds every number in the tour and help text to those constants.
- Prices: unchanged, no price in code, the store's display price only, now enforced by a test.
- Campaign: no trial, offer or promotion wording or logic was touched.

## Version note

The tree still says version 1.0.0 and versionCode 16, because this repair does not build or upload. A store upload of this source needs a higher versionCode; the Android workflow takes it as an input.

## Hand off

The patch and the zip hold these 8 files. Exact byte sizes and SHA256 are in `SHA256SUMS` next to them (a file cannot name the hash of the archive that holds it).
