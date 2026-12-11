# Finale build report, versionCode 12

This report replaces the versionCode 10 report. It says what is in this build, what was run, and what is not proved.
Package com.gatheringmoss.cramjam. Android versionCode 12, iOS build number 17. Product ids, prices and the free tier (5 Study Builds, 2 courses, 2 mock exams a month, refilling monthly, no card) are unchanged. No price is typed anywhere in the app; prices come from the store.

Heads, bundle size and SHA 256 are recorded on the GitHub release for this version (tag aab-v12) and in the final hand off, because a report committed in the same tree cannot name the hash of the bundle built from it.

## What changed since versionCode 11 (from the independent source trace and bundle audit)

Grade 1
1. Cold doors. A PDF, deck, audio file or recording now checks the account BEFORE the picker or the microphone opens (`src/core/doors.ts`, used by the build and syllabus screens). The PDF and deck button is separate from the text, Word and screenshot button, which never asks for an account. An expired token on a Study Build now returns needs-signin, shows the sign in control, and runs the same material and class again after sign in from a snapshot.
2. Free audio. Free accounts get recording only when the server has said so. Unknown, signed out, or an older server all close it. The server refuses free audio at upload with 422 before any bytes are kept. The old residue string about free minutes was replaced.
3. Restore. One function (`src/core/restore.ts`) asks the store and the server independently, used by Settings and the paywall. A store that throws, or a claim the server cannot check, no longer stops the account record (Boost packs) from being read. An expired sign in is reported as signed out.
4. Tutor claim removed from the Pro perks (earlier build, still true).
5. Sample. A sample class from an older version is found through its sample set and flagged. A sample mock with no class chosen writes no report or streak day and spends nothing. Sample answers have their own cap, so they cannot push real answers out. Asking about the sample class is refused before anything is sent. One action removes it.
6. Idempotency. The server takes the per account lock first, with an owner token, and reads the cache and the allowance while holding it. A store error on the lock, the cache read or the cache write refuses the build and counts nothing. The kind of allowance is counted before the total. The screen no longer says NOTHING WAS SPENT over a build that may have been counted; the copy now says what is true: trying again within 30 minutes brings back the same set without a second count. This is still a 30 minute cache, not a durable request record (see below).
7. Durable save before local spend (earlier build, unchanged).
8. Pro usage. A Pro student at the Pro limit who holds Boost packs spends a Boost pack. The server reports its month, and the phone takes the server's count for the same month, up or down, and leaves a count from another month alone.
9. Syllabus limit (earlier build, unchanged).
10. State repair. Questions, cards, facts and likely questions are rebuilt field by field; a bad optional field is dropped and set aside; duplicate ids and a set stored under another set's id are set aside; the cleaned slice is written back once after the bad records are safely in quarantine; quarantine keeps up to 2000 records.

Grade 2 and 3
- Permissions. `app.json` now blocks legacy storage read, cloud messaging, install referrer and all launcher badge requests. The verifier gates EVERY requested permission, in any namespace, against one allowlist (`scripts/permission_extract.py --gate`). Android library photos use the system picker with no permission. The allowed set and the live code path for each is written at the top of `scripts/android-verify.sh`. WAKE_LOCK stays with a written justification and is not proved on a device.
- Terms. Android no longer points at Apple's terms; the button is hidden until the desk publishes a page.
- Readiness is weighted by coverage, so one correct answer out of 40 is a low number.
- Syllabus weights: a bare 1 is one percent, 20% of grade reads as 20, fractions need a decimal point.
- Cache identity uses the class id on the phone and the server (not the name).
- Backup: settings (on a phone still on defaults), activity, sessions and review state for sets already on the phone come back; nothing from the sample travels; a failed share is shown.
- Quality gate: quote only source pointers, duplicate cards and questions removed before the floor, a topic only set says it is from general knowledge, and a topic request is one short line.
- Offer: the Pro perk line shows the server's monthly builds when the server has reported them; iOS trial wording no longer claims a length.
- Verifier price scan widened (currency amounts, amounts per period, the three plan amounts) and it no longer prints "none found" after a failure.

## Tests

Counts are in the final hand off, run by the builder with `npx vitest run` in each repo. Both repos are type checked with `tsc --noEmit`.

## Not proved, plainly

- The server is not merged or deployed from this session. Until it is, an old server does not send freeAudio (the app now keeps free audio closed), the month, the limits, the lock or the quality floor.
- Idempotency is still a 30 minute cache, not a durable request and result record with an atomic count. Counts are separate writes (ordered so a failure can only undercount Pro). Syllabus, tutor and transcription ceilings have no lock and no documented safe bound.
- The quality floor was never run against live generations.
- Blob deletion on every failure path and the sweep of abandoned uploads are unproved. KV and Blob wiring in production is unproved.
- The free transcription minutes variable is unruled and its production state was not read.
- WAKE_LOCK and RECEIVE_BOOT_COMPLETED are justified in writing, not proved on a device.
- No screen test framework exists in this repo. Screen wiring is covered at the seam in `src/core/doors.ts`, `restore.ts` and the store, and by reading the screens; no screen was rendered.
- Account deletion keeps purchase ownership, telemetry and the 30 minute cache (documented, tested for ownership).
- Paging of heavy history, far reminder limits and crash scrubbing keep the earlier, partial form (see the source trace).
- No phone pass, no store submission, nothing was spent.
