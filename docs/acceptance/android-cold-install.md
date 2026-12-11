# Android cold install acceptance pass, versionCode 16

Two installs are needed, because Google Play Billing only works in a copy Google Play installed, and a sideloaded copy is signed differently.

Part A uses the signed sideload APK `finale-16.apk` from the same workflow run, with any earlier Finale uninstalled. Part B uses the same version from a Play internal testing track, installed on a phone whose Google account is a license tester.
Server under test: cramjam-server with PR 5 (branch audit-server-fixes, head 5b1a7bf187c442e7ff00118c72ab603a90e7d263 or later) merged and deployed and read back BEFORE this pass, because the v14 app refuses a build answer that has no server receipt, Blob and KV attached, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON set and granted in Play Console (by name only, set outside chat).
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
| 9 | Airplane mode on, start a build | The send fails before reaching the server. Finale says the connection failed and keeps the request for a retry within 7 days with the material, class and exam date unchanged. Counts do not move. This step does NOT prove a lost answer. A lost answer needs the next row. |
| 9b | Lost answer: start a build on normal data, then force stop the app within two seconds of tapping, reopen, open the same material and build again | The retry reuses the same request. The desk reads the server count: it grew by exactly one for the two attempts together, and the phone count matches it. |
| 10b | Reminders without the wake lock permission: in Settings turn study reminders on, set one for two minutes ahead, close the app (swipe away), lock the phone | The reminder notification still appears on time. Record the time it was due and the time it showed. If it is late or missing, say so. This is the only device check of the WAKE_LOCK removal. |
| 10 | Force stop and reopen | Course, builds and allowance count are still there. |
| 11 | Write down the allowance shown now (call it N left). Make another build, then force stop and reopen | The allowance is N minus 1, shown the same before and after the restart. The desk reads the server count and it equals the phone's used count. |
| 12 | Mock exam on your own course | Uses one of two free mocks. |
| 13 | Settings, Save a backup, then Import a backup on the same phone | Says nothing was added (all present) and changes nothing. |

## Part B, Play internal testing install, license tester account, order matters

Use one Google account that is a license tester, signed into Play on the phone and into Finale with the same Google account. Uninstall means Settings, Apps, Finale, Uninstall, with no Clear data first. Install from the internal testing link, not from a file.

| # | Step | Expected |
|---|------|----------|
| 14 | Free account first. Buy the Finals Boost | Boost 10 shows within a minute. |
| 15 | Uninstall, reinstall from Play, sign in with no purchase tapped | The Boost count of 10 (less any used) comes back from the server with no restore tap. Settings, Restore keeps it. |
| 16 | Buy Finale Pro monthly | Pro shows within a minute. The server answers pro for this account. |
| 16b | Pro account, recording card | The recorder shows. A 2 to 5 minute recording turns into text, uses no Study Build, and the pasted text then builds normally. Pro audio is proven only if this row passes on the phone. |
| 17 | Server counts check (desk, in the Vercel project) | Builds, free builds, boost builds and Boost left match what the phone showed. |

The one step only Phil can do: steps 14 to 16, because they need his Google license tester account and a real Play Billing session.

Pass means steps 1 to 7, 9 to 16, 9b, 10b, 16b AND 17 all pass, and step 8 records which behavior was seen. Step 17 is part of the pass, not an extra. The session that built this had no phone and did not run any of it. The tests behind it are record evidence, not a phone pass.
