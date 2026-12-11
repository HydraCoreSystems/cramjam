# Build v10: December 11 audit fixes

App: branch audit-fixes-v10 (contains PR 16, Wave 1). Server: branch audit-server-fixes (PR 5). Android versionCode 10, iOS buildNumber 15. Nothing was submitted to any store.

## Grade 1
1. Cold doors: a 401 on a syllabus, PDF, deck, audio or build call shows the sign in control on the same screen. File and recording jobs carry a retry that uses the same file, so signing in finishes the job without choosing it again.
2. Free audio: the server variable FREE_TRANSCRIBE_MINUTES_PER_MONTH is not set in code and no ruling exists, so free transcription answers 503 at transcribe. The server now refuses a free account at upload (422, plain words, nothing stored), and the app hides the recording controls for free accounts once the server has said so. Pro is unchanged. The Play listing must not promise free lecture transcription; that is a desk item. No minutes were invented.
3. Restore: launch and Settings restore always read the server record when signed in, even with no subscription. Tests: Boost only reinstall, Boost plus lapsed Pro, offline, signed out.
4. Tutor claim: removed from the Pro perks in Wave 1. Free access is not tightened.
5. Sample isolation: the sample class is flagged. Its mock, answers, mistakes, cards, plan, readiness, Daily Five scope, reminders and streak stay out of every real total and spend nothing. One action removes the class, set, source and every trace.
6. Idempotent generation: the server now builds its own cache key from account, text, course and exam date, stores the finished set before it counts, and serves a retry from cache without a second count. A per account lock stops two builds running at once. Provider timeout 100 s, client 120 s, function 300 s. "Nothing was spent" is printed only where proved.
7. Durable save before spend: source, set and index are written and read back before the counter, Pro count or Boost is touched. A write failure spends nothing.
8. Pro usage: the month is normalized in the gate, the view and the spend; the server's Pro build count is merged on launch and reinstall (larger of the two).
9. Syllabus limit: one limit, 30,000 characters, the same number on server and app, for paste, PDF and deck.
10. State repair: every stored slice is checked, bad records are set aside under quarantine keys, readable data is kept. The crash screen has a repair and try again action.

## Grade 2 done
Month rules for the counter (a copy with no month yields to a dated one); readiness shows its denominator; numeric grading accepts equivalent forms and units; permissions removed (USE_BIOMETRIC, USE_FINGERPRINT, WRITE_EXTERNAL_STORAGE, READ_APP_BADGE, DUMP) with the rest justified in scripts/android-verify.sh; server pass (concurrency lock, provider timeouts, Blob sweep for unread uploads, KV persistence test); the verifier now rejects hard coded prices.
## Grade 3 done
Crash messages are scrubbed as well as stacks.

## Not done in this build
Grade 2: plan totals equal to chosen minutes, syllabus sanity checks, build quality gate, privacy text and links (desk), offer truth from store data, full backup export and import, reducing repeat inflation, mock bank limit display. Grade 3: Daily Five with no questions, hide one card or question, paging of heavy history, far reminder horizon, BEST VALUE question for the desk.
