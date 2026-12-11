# Android cold install acceptance pass, versionCode 12

Two installs are needed, because Google Play Billing only works in a copy Google Play installed, and a sideloaded copy is signed differently.

Part A uses the signed sideload APK `finale-12.apk` from the same workflow run, with any earlier Finale uninstalled. Part B uses the same version from a Play internal testing track, installed on a phone whose Google account is a license tester.
Server under test: cramjam-server with PR 5 (branch audit-server-fixes) merged and deployed and read back, Blob and KV attached, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON set and granted in Play Console (by name only, set outside chat).
Record for every step: pass or fail, the exact words on screen if it failed, and seconds taken. Test files: one real syllabus PDF with dates and weights, one lecture PDF, one .pptx deck, one 2 to 5 minute lecture recording.

## Part A, sideload APK, signed out at the start

| # | Step | Expected |
|---|------|----------|
| 1 | Install and open | Welcome tour, then home. No sign in prompt. |
| 2 | Open the sample class, answer questions, take a sample mock | Everything labeled sample. Home shows no readiness, streak, plan or reminders from it. Allowance still 5 of 5 builds and 2 of 2 mocks. |
| 3 | Add a course, tap the PDF button | The sign in card appears BEFORE the file picker opens. Sign in with Google. The picker then opens. Choose the syllabus PDF; a draft appears. No Study Build spent. |
| 4 | Check every date and weight against the PDF, fix any wrong one, save | Course exists with its countdown and plan. |
| 5 | Remove the sample class | Class, set, practice and mock history gone in one action. Your course and counts unchanged. |
| 6 | Make a Study Build from the lecture PDF | Finishes. 4 of 5 left. |
| 7 | Make a Study Build from the .pptx | Finishes. 3 of 5 left. |
| 8 | Free account, recording card | Reads that transcription is part of Pro, or cannot be confirmed. No recorder, no upload. Paste text instead works. (If the server affirmatively reports free audio, the recorder shows; record which you saw.) |
| 9 | Airplane mode, start a build | A message that says the connection was lost and that Finale cannot tell whether it counted and offers a retry within 7 days with the material, class and exam date unchanged. |
| 10 | Force stop and reopen | Course, builds and allowance count are still there. |
| 11 | Make another build, force stop, reopen | Remaining count equals the count before. Server counts agree. |
| 12 | Mock exam on your own course | Uses one of two free mocks. |
| 13 | Settings, Save a backup, then Import a backup on the same phone | Says nothing was added (all present) and changes nothing. |

## Part B, Play internal testing install, license tester account, order matters

| # | Step | Expected |
|---|------|----------|
| 14 | Free account first. Buy the Finals Boost | Boost 10 shows within a minute. |
| 15 | Uninstall, reinstall from Play, sign in with no purchase tapped | The Boost count of 10 (less any used) comes back from the server with no restore tap. Settings, Restore keeps it. |
| 16 | Buy Finale Pro monthly | Pro shows within a minute. The server answers pro for this account. |
| 17 | Server counts check (desk, in the Vercel project) | Builds, free builds, boost builds and Boost left match what the phone showed. |

The one step only Phil can do: steps 14 to 16, because they need his Google license tester account and a real Play Billing session.

Pass means steps 1 to 7, 9 to 16 pass and step 8 records which behavior was seen. The session that built this had no phone and did not run any of it. The tests behind it are record evidence, not a phone pass.
