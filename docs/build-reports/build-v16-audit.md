# Finale build report, versionCode 16

This report replaces the versionCode 15 report. It says what is in this build, what was run, and what is not proved.
Package com.gatheringmoss.cramjam. Android versionCode 16, iOS build number 21. Product ids, prices and the free tier (5 Study Builds, 2 courses, 2 mock exams a month, refilling monthly, no card) are unchanged. No price is written in code. Heads, bundle size and SHA 256 are recorded on the GitHub release for this version (tag aab-v16) and in the final hand off, because a report committed in the same tree cannot name the hash of the bundle built from it.

## Sequencing that cannot be skipped

Server first. The v16 app refuses a build answer that carries no server receipt, so an app against an older server can have the server count a build and the phone then refuse it. The server branch audit-server-fixes (PR 5) must be merged, deployed and read back before this app reaches anyone. The 7 day request record and the 30 minute content cache are declared in docs/privacy-and-declarations.md. Merging, deploying and publishing are desk steps. This session did none of them.

## What changed since versionCode 15 (from the v15 independent source trace and bundle audit)

1. WAKE_LOCK is blocked, not kept. Evidence: the v15 merger report showed one source for the permission, firebase-messaging 25.0.1 (with play-services-cloud-messaging 17.2.0 merged). That library holds a wake lock only to handle a push message. Finale sends and receives no push: no shipped source registers for a push token (a test fails if one ever does), and the cloud messaging receive permission was already blocked in earlier builds. Finale's reminders are local alarms (expo-notifications uses AlarmManager with RTC_WAKEUP, which wakes the device on its own and needs no permission; the library source holds no wake lock or power manager call), and the focus timer uses the keep screen on window flag, which needs none. `app.json` now blocks `android.permission.WAKE_LOCK`, the verifier no longer allows it and fails the build if it returns, and tests cover both. This is a source and library reading, not a device test: a phone check that the study reminder still fires with the app closed is added to the phone script.
2. Server record check: the kept request record must carry the id it was read for, a real month (01 to 12), a created time of 0 or more, and a build with a title and a summary and cards, questions, facts and likely lists. Anything else throws and the route answers 503.
3. Server Boost spend: a balance that is missing, not a number or negative fails closed and the record is left as it was. It is never read as 0.
4. App repair: match pairs inside a question are rebuilt as left and right only. That was the last raw nested copy.
5. A seam test (`src/core/seam.test.ts`) runs the real path from pasted material to a saved record on disk, answers (real and sample), the real totals, the backup file, a fresh phone's import and a relaunch. Mocks, by name: the server API (the test kit's good build), the in memory key value storage, sign in and the clock. It is not a rendered screen.

## What was run in this session

- App: tsc clean. Full vitest: 20 files, 343 tests passed (includes 12 rendered screen tests and the seam test). ESLint on src: 0 errors, 32 warnings (existing style warnings). ESLint on the whole repo reports 9 older errors in scripts/asc.mjs (App Store Connect helper), not touched and not in the proof lint step.
- Server: tsc clean. Full vitest: 6 files, 174 tests passed. `npm run check:vercel`: 20 files identical to what src produces; shown to fail on a deliberate change.
- The proof workflows (tsc, full tests, lint, drift) run on pull request updates; their run ids and output are in the final hand off.
- The signed bundle was built by the Android Build (AAB) workflow and its verifier (manifest, every requested permission, price scan, product ids, constants). Its result and the WAKE_LOCK provenance lines are in android-verify.txt on the release.

## What was only read, not run

The Lua spend script against a real Redis. The fake Redis in the tests simulates its contract only. Production KV, Blob, environment variables and the free transcription variable. The phone, a real Play purchase, a real Boost restore, Pro audio, the lost answer step. Store listing text, Data safety and Apple privacy labels. The support page (the address in the app was found to return not found) and the Android terms page, both desk items; no address was invented.

## Known open items, in plain words

- Server not merged or deployed (desk).
- Support page missing and Android terms page missing (desk). The Android terms button stays hidden.
- WAKE_LOCK: blocked on source and library evidence (see change 1). A device check that a reminder still fires with the app closed is not done.
- A pending record does not reserve allowance on the server; two devices on one account can each start a build near the limit and the server decides, the loser sees a limit message and spends nothing.
- An independent audit of the exact bundle is still required before any store submission.
