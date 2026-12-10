# Android cold install acceptance pass

Build under test: the Android build named in docs/build-reports/build-v8-wave1.md (versionCode 8, package com.gatheringmoss.cramjam, signed sideload APK `finale-8.apk`).
Server under test: cramjam-server main at 4f33809 or later, deployed, with Blob and KV attached.
Phone: a real Android phone with a Google account. Uninstall any earlier Finale first (a Play copy is signed with a different key).

Record, for every step: pass or fail, the exact words on screen if it failed, and seconds taken. Test files: one real syllabus PDF with dates and weights, one lecture PDF, one .pptx deck, one 2 to 5 minute lecture recording (m4a or mp3).

| # | Step | Expected |
|---|------|----------|
| 1 | Install `finale-8.apk`, open it | Welcome walkthrough, then home. No sign in prompt yet. |
| 2 | Open the sample class | Sample course and set open, labeled as a sample. No sign in, no server call. |
| 3 | Tap add a course, choose the syllabus PDF | The sign in card appears with the reason in plain words and a Google button. The picked file may need to be chosen again after sign in. |
| 4 | Sign in with Google, choose the syllabus PDF again | Within about 60 seconds a draft appears with dates and weights. This proves Blob (upload and read) and extract. No Study Build spent. |
| 5 | Check every date and weight against the PDF, fix any wrong one, save | Course exists with the countdown and plan. |
| 6 | Make a Study Build from the lecture PDF | Build finishes, allowance shows 4 of 5 left. |
| 7 | Make a Study Build from the .pptx | Build finishes, 3 of 5 left. |
| 8 | Transcribe the short recording | On a free account expect the words "Lecture transcription isn't switched on for this account right now" until Phil rules the free minutes. On a Pro account expect text back. Nothing is spent either way. |
| 9 | Failure check: turn on airplane mode, start a build | Plain unreachable message that says nothing was spent. Allowance unchanged. |
| 10 | Force stop the app, reopen | Course, builds and the allowance count are still there. This proves local persistence. |
| 11 | Server side persistence: make one more build, force stop, reopen, then repeat step 6 style build until the count matches | The remaining count after reopen equals the count before. The server counter (KV) agrees: no extra free builds appear after the cold start. |
| 12 | Failed upload word check: choose a damaged or renamed file as a PDF | A plain message, nothing spent. |

Pass means steps 1 to 7, 9, 10 and 11 all pass. Step 8 is expected to fail on free accounts until the free minutes ruling exists.

What I could not run: everything on this sheet. This session cannot reach the production server and has no phone. The tests behind it are 190 app tests and 98 server tests, which are record evidence and not a phone pass.
