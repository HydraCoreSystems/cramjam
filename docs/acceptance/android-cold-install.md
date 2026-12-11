# Android cold install acceptance pass

Build under test: the Android build named in docs/build-reports/build-v10-audit.md (versionCode 11, package com.gatheringmoss.cramjam, signed sideload APK `finale-11.apk`).
Server under test: cramjam-server with PR 5 (branch audit-server-fixes) merged and deployed, Blob and KV attached, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON set and the service account granted in Play Console (by name only, set outside chat).
Phone: a real Android phone with a Google account that is also a license tester. Uninstall any earlier Finale first (a Play copy is signed with a different key).

Record, for every step: pass or fail, the exact words on screen if it failed, and seconds taken. Test files: one real syllabus PDF with dates and weights, one lecture PDF, one .pptx deck, one 2 to 5 minute lecture recording (m4a or mp3).

| # | Step | Expected |
|---|------|----------|
| 1 | Install `finale-11.apk`, open it | Welcome tour, then home. No sign in prompt yet. |
| 2 | Open the sample class, answer a few questions, take a sample mock | Everything is labeled sample. Home still reads empty, no readiness, no streak, no plan, no reminders, allowance still 5 of 5 and 2 of 2 mocks. |
| 3 | Add a course, choose the syllabus PDF | The sign in card appears in place. Sign in with Google. Without choosing the file again, the same file is read and a draft appears within about 60 seconds. No Study Build spent. |
| 4 | Check every date and weight against the PDF, fix any wrong one, save | Course exists with the countdown and plan. |
| 5 | Remove the sample class from its screen | Class, set, its practice and its mock history are gone in one action. Your own course and counts are unchanged. |
| 6 | Make a Study Build from the lecture PDF | Finishes, allowance shows 4 of 5 left. |
| 7 | Make a Study Build from the .pptx | Finishes, 3 of 5 left. |
| 8 | Audio, as the app claims it | On a free account the recording card says transcription is part of Finale Pro for now and offers no upload. Nothing is uploaded or spent. On a Pro account, transcribe the recording and expect text back. Note which one you saw. |
| 9 | Airplane mode, start a build | Plain message that says the connection was lost, nothing was taken from the phone, and trying again counts once. Allowance unchanged. |
| 10 | Force stop the app, reopen | Course, builds and the allowance count are still there. |
| 11 | Cold start repeat: make another build, force stop, reopen | Remaining count after reopen equals the count before. Server counts agree. |
| 12 | Mock exam on your own course | Counts one of two free mocks. |
| 13 | License tester purchase: buy Finale Pro monthly | Pro shows within a minute. The server answers pro for this account. |
| 14 | License tester purchase: buy the Finals Boost, then uninstall, reinstall, sign in with no subscription active | Boost count of 10 comes back from the server without any restore tap, then Settings, Restore also keeps it. |
| 15 | Server counts check (desk, in the Vercel project) | Builds, free builds, boost builds and Boost left for the account match what the phone showed. |

The one step only Phil can do: steps 13 and 14, because they need his Google license tester account and a real Play Billing session on the phone.

Pass means steps 1 to 7, 9 to 11, and 13 to 15 pass. Step 8 records which tier behavior was seen.

What the session that built this could not run: everything on this sheet. It cannot reach the production server and has no phone. The tests behind it are record evidence and not a phone pass.
