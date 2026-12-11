# Finale build report, versionCode 14

This report replaces the versionCode 12 report. It says what is in this build, what was run, and what is not proved.
Package com.gatheringmoss.cramjam. Android versionCode 14, iOS build number 19. Product ids, prices and the free tier (5 Study Builds, 2 courses, 2 mock exams a month, refilling monthly, no card) are unchanged. No price is written in code. Heads, bundle size and SHA 256 are recorded on the GitHub release for this version (tag aab-v14) and in the final hand off, because a report committed in the same tree cannot name the hash of the bundle built from it.

## Sequencing that cannot be skipped

Server first. The v14 app refuses a build answer that carries no server receipt, so an app against an older server can have the server count a build and the phone then refuse it. The server branch audit-server-fixes (PR 5) must be merged, deployed and read back before this app reaches anyone. The 7 day request record and the 30 minute content cache are declared in docs/privacy-and-declarations.md. Merging, deploying and publishing are desk steps. This session did none of them.

## What changed since versionCode 13

Server
1. A durable build request record that is present but unreadable (bad JSON, wrong shape, unknown source) now throws. The build route answers 503 with nothing generated and nothing counted. It is no longer read as absent, so a damaged record cannot cause a second generation and a second count under one request id.
2. The Boost spend keeps every other field of the entitlement record. Only the balance changes.

App
3. Boost recovery. The journal records the balance it saw. Recovery applies the journaled target only while the balance is still exactly that. A later purchase or restore is never clamped down.
4. The recovery loop is bound to the account that started the job and ignores another account's jobs. A recovered set must pass the same read check as every set and carry the id of its job.
5. The record of unfinished builds is checked at launch and when a build starts. A damaged entry is set aside under quarantine and the good ones are kept.
6. The set repair no longer spreads the raw stored set over the rebuilt one, so unknown or wrong typed top level fields cannot ride in.
7. The audio card no longer says a recording is removed when processed. It says Finale attempts to delete it after processing, that a failed or abandoned upload can remain until cleanup, and that the text stays on the device.
8. Syllabus warnings read the text the draft was made from, not whatever the box holds after a retry.

Docs
9. docs/acceptance/android-cold-install.md is for versionCode 14: the server count step is part of the pass, the baseline for the count step is written down, a real lost answer step is separate from airplane mode, Part B names the account and uninstall method, and a Pro audio step is added.
10. purchase-script.md points at this report.

## What was run in this session

- App: tsc clean. Full vitest: 14 files, 321 tests passed. ESLint: 0 errors, 23 warnings (existing).
- Server: tsc clean. Full vitest: 6 files, 153 tests passed.
- Server api bundle correspondence: `npm run build:vercel` was rerun on the committed head and produced no change in api/_p*.js or api/handler.js.
- The signed bundle was built by the Android Build (AAB) workflow, which runs the verifier (manifest, every requested permission against the allowlist, price scan, product ids, constants). Its result is in the final hand off.

## What was only read, not run

The Lua spend script against a real Redis. The fake Redis in the tests simulates its contract only. Production KV, Blob, environment variables and the free transcription variable. The phone, a real Play purchase, a real Boost restore, Pro audio, the lost answer step. Store listing text, Data safety and Apple privacy labels. The support page (the address in the app was found to return not found) and the Android terms page, both desk items; no address was invented.

## Known open items, in plain words

- Server not merged or deployed (desk).
- Support page missing and Android terms page missing (desk). The Android terms button stays hidden.
- WAKE_LOCK: kept, written justification is in scripts/android-verify.sh (the notification alarm receiver holds it). Not proved on a device.
- A pending record does not reserve allowance on the server; two devices on one account can each start a build near the limit and the server decides, the loser sees a limit message and spends nothing.
- An independent audit of the exact bundle is still required before any store submission.
