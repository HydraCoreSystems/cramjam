# Finale build report, versionCode 15

This report replaces the versionCode 14 report. It says what is in this build, what was run, and what is not proved.
Package com.gatheringmoss.cramjam. Android versionCode 15, iOS build number 20. Product ids, prices and the free tier (5 Study Builds, 2 courses, 2 mock exams a month, refilling monthly, no card) are unchanged. No price is written in code. Heads, bundle size and SHA 256 are recorded on the GitHub release for this version (tag aab-v15) and in the final hand off, because a report committed in the same tree cannot name the hash of the bundle built from it.

## Sequencing that cannot be skipped

Server first. The v15 app refuses a build answer that carries no server receipt, so an app against an older server can have the server count a build and the phone then refuse it. The server branch audit-server-fixes (PR 5) must be merged, deployed and read back before this app reaches anyone. The 7 day request record and the 30 minute content cache are declared in docs/privacy-and-declarations.md. Merging, deploying and publishing are desk steps. This session did none of them.

## What changed since versionCode 14 (from the v14 independent source trace and bundle audit)

Proof
1. CI now runs the suite. `.github/workflows/proof.yml` (app) and `.github/workflows/proof.yml` (server) run tsc, the full vitest suites and ESLint (app) on every pull request update and by hand, print the exact output into the log and keep it as an artifact. The Android build workflow still does not run tests; this one does.
2. Rendered screen seam tests (`src/render`, jsdom with react-native-web, real screens, real store): the course door (signed out PDF button shows the sign in card before the picker is called; signed in opens the picker; local file never asks), the build screen audio card (free account with the server silent is closed, server open shows the recorder, Pro shows it; the copy says attempts to delete), the terms button by platform on Settings and Paywall (none on Android, present on iOS), and the syllabus retry (warnings judged against the text that was read, with a control that does warn).
3. The server api bundle is checked against source. `npm run check:vercel` rebuilds in memory and fails on any difference or stale part file; a test runs it and the server proof workflow runs it. A deliberate source change was shown to make it fail.

Server
4. The kept request record check is deeper: request id, content key, month format, count state, created time and a build with a summary must all be present or the read throws and the route answers 503.
5. A Boost spend on an entitlement record that cannot be read as an object now throws and writes nothing. It no longer writes a balance of 0 over it.

App
6. The unfinished build record rejects empty ids, a spend target or Boost balance above 100000, a month that is not YYYY-MM and a start time more than a day ahead. A failed quarantine write now stops the build with a save message instead of silently dropping the bad entry.
7. A stored set is rebuilt from known fields only (cards, questions, facts, likely questions). Extra fields are dropped. A question with an empty options list, or a multiple choice question whose answer is not among its options, is set aside.

Bundle items from the v14 audit, answered
- WAKE_LOCK. The focus timer uses the screen on flag (expo-keep-awake), which needs no permission, and nothing else in the app code holds a wake lock (a test fails if another file imports it). The permission is therefore a library request in the merged manifest. This build prints the Gradle manifest merger lines for WAKE_LOCK into android-verify.txt, which names the library. It is kept because blocking a library's own permission risks a crash when that library takes the lock; it is NOT proved on a device, and if the report shows a library Finale does not use, it can be blocked in a later build.
- Android terms. `termsUrl("android")` is null, so Settings and Paywall draw no terms button on Android and the Apple page is never linked. Rendered tests prove it on both screens. The Apple address in the bundle belongs to the iOS branch.
- http://localhost:8081. It is React Native's own fallback address in its development server helper (`Libraries/Core/Devtools/getDevServer.js`, FALLBACK), used only by development tools. No Finale source mentions it (a test scans all shipped source). Whether the string is unreachable in a release bundle cannot be proved from strings; the app never calls that helper.
- EXPO_IAP_DEV_MODE. It is read inside expo-iap's debug logger, which prints extra log lines when it is true and does nothing else (`build/utils/debug.js`). Finale never sets it (tested). It has no effect on purchases.

Left as they were, on purpose
- Boost recovery after an offline Boost purchase. A balance that no longer equals the journaled one is left alone, so a purchase that was added locally before the server confirmed it can show one Boost high until the next entitlement read, which takes the server's count. Fixing it needs a server balance in the receipt, which is a server contract change for the desk to decide.
- A kept request record repaired days later applies the spend that was decided when the set was made, with no new allowance check. That is deliberate: the set already exists, and refusing it would waste it. The monthly count can pass its limit by that one build. The earlier line that the loser of two concurrent builds sees a limit message is true only for concurrent new builds.

## What was run in this session

- App: tsc clean. Full vitest: 19 files, 338 tests passed (includes 12 rendered screen tests). ESLint on src: 0 errors, 32 warnings (existing style warnings). ESLint on the whole repo reports 9 older errors in scripts/asc.mjs (App Store Connect helper), not touched and not in the proof lint step.
- Server: tsc clean. Full vitest: 6 files, 165 tests passed. `npm run check:vercel`: 20 files identical to what src produces; shown to fail on a deliberate change.
- The proof workflows (tsc, full tests, lint, drift) run on pull request updates; their run ids and output are in the final hand off.
- The signed bundle was built by the Android Build (AAB) workflow and its verifier (manifest, every requested permission, price scan, product ids, constants). Its result and the WAKE_LOCK provenance lines are in android-verify.txt on the release.

## What was only read, not run

The Lua spend script against a real Redis. The fake Redis in the tests simulates its contract only. Production KV, Blob, environment variables and the free transcription variable. The phone, a real Play purchase, a real Boost restore, Pro audio, the lost answer step. Store listing text, Data safety and Apple privacy labels. The support page (the address in the app was found to return not found) and the Android terms page, both desk items; no address was invented.

## Known open items, in plain words

- Server not merged or deployed (desk).
- Support page missing and Android terms page missing (desk). The Android terms button stays hidden.
- WAKE_LOCK: kept, written justification is in scripts/android-verify.sh (the notification alarm receiver holds it). Not proved on a device.
- A pending record does not reserve allowance on the server; two devices on one account can each start a build near the limit and the server decides, the loser sees a limit message and spends nothing.
- An independent audit of the exact bundle is still required before any store submission.
