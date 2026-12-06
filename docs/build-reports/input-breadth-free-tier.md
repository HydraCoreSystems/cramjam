# Build report: input breadth and the monthly free allowance (ruled by Phil, December 5, 2026)

Branches: app `input-breadth-free-tier` (HydraCoreSystems/cramjam), server `input-breadth-free-tier` (HydraCoreSystems/cramjam-server). Neither is merged. Nothing is deployed.

## Where it stands in one paragraph

Everything in the brief is built and tested except the pieces that need Phil, Crystal or the Vercel dashboard. The server routes, metering and bundle are done, the app reads PDFs, slide decks and lecture audio, the free allowance is monthly at 5 builds, 2 courses (a standing total) and 2 mocks, and the Android bundle check passed. The server is not deployed and the production counter store (B6) is not confirmed, so the server must go out, with the Blob store, before this app build ships.

## Needs a ruling or a hand (read first)

1. **TRANSCRIBE_FREE_MINUTES_PER_MONTH is still blank.** I built the metering and left the constant unset on purpose. Until Phil sets `FREE_TRANSCRIBE_MINUTES_PER_MONTH` on the server, free accounts get a 503 "not switched on" from /v1/transcribe (nothing is spent), and Pro works and is counted. That fail closed choice was mine: the other option was uncapped free transcription, which spends real money with no limit. There is no app side constant for it; the app only shows the server's refusal in plain words. Phil's number goes in one place, the server environment.
2. **Courses.** The brief says a standing total, Phil's ruling said "refills monthly at those numbers". I kept courses as a standing total of 2 as the brief says, and every line of copy says so ("a total, not a monthly refill"). If Phil wants courses to refill monthly, it is a small change in `normalizeCounter` plus the copy.
3. **B6 production store is not confirmed.** I could not read the startup log, set environment variables or deploy from this session: the Vercel connection here sees only the Gathering Moss team (gm-commerce, skrybix-webapp, gathering-moss-finance, gathering-moss-marketplace), and cramjam-server is not visible to it. The last recorded state (SERVER_HOSTING_STATUS_2026-11-08) was IN MEMORY, which would reset the free counts on every cold start. Steps for whoever has the dashboard:
   * Add the Upstash Redis integration to the cramjam-server project (it sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which the server accepts, or set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`).
   * Create a **private** Vercel Blob store and connect it to the project (sets `BLOB_READ_WRITE_TOKEN`).
   * Set `FREE_MONTHLY_BUILD_LIMIT=5` (default is also 5), `FREE_TRANSCRIBE_MINUTES_PER_MONTH` (Phil's number), optionally `AI_TRANSCRIBE_MODEL` (default gpt-transcribe).
   * Deploy the branch. The bundle is now 18 parts (`api/_p0.js` to `api/_p17.js`) plus `api/handler.js` and `vercel.json`, not the one part file the 2026-11-08 notes describe, because the PDF reader is large (bundle 2.6 MB raw, gzipped and split). `vercel.json` also changed: `maxDuration` 60 to 300, because a long recording can take longer than 60 seconds to transcribe (300 is the Hobby maximum under fluid compute per the Vercel docs).
   * Confirm the startup log line reads "Store: durable (Upstash REST)". Report which store production runs.
4. **Server deploys before the app ships.** The server stays compatible with the live app: `source` on /v1/build is optional and the app's old requests behave exactly as before. I checked this in a test ("no source behaves exactly as before").
5. **Month seam, named not fixed.** The app counts months in the phone's local month, the server in UTC. Around a month boundary they can disagree by hours. Also, if the phone clock moves backward, the app keeps the stored month, so setting the date back never hands out a fresh allowance.
6. **Tier is client asserted.** The server trusts `source` and the transcribe `tier` and `durationSeconds`; there is no receipt check. A modified client could claim "boost" to skip the cap. That is what the brief specified, so I left it as is.
7. **Known mismatch, not fixed:** app `MAX_SYLLABUS_CHARS` is 40,000, server `maxSyllabusTextChars` is 30,000.
8. **Unconfirmed against a live service:** the Vercel Blob signed upload (`issueSignedToken` plus `presignUrl`, private store, PUT with the file's content type) is built from the package's own type definitions and tested with a stub storage; it has not run against a real store. The gpt-transcribe response shape comes from OpenAI's reference page: it showed a token based `usage` example and a duration based variant, and I could not confirm which gpt-transcribe returns, so the server uses the app reported duration and only trusts the provider's seconds if it sends them and they are longer. The expo-audio API was confirmed from the type definitions in expo-audio 58.0.11 (the version SDK 58 bundles), because the Expo docs page request needed approval that was not answered.

## What was built

### Server (cramjam-server)
* `POST /v1/upload`: signed Vercel Blob address for one new private pathname under the account's own hashed prefix (4.5 MB is the function body limit, 20 MiB only on a paid plan beta, per the Vercel docs fetched today). One route for documents and audio.
* `POST /v1/extract`: PDF (unpdf) and PPTX (jszip, includes speaker notes); 20 MB, 200 pages or slides; 200 with empty text and `reason` scanned or unreadable; 413 names the limit; 400 for unsupported kind, damaged or password locked files. Built by kind so a Word reader is one more case. Spends nothing.
* `POST /v1/transcribe`: gpt-transcribe through a new `transcribe` method on the `src/ai.ts` seam (same key and base URL, model from `AI_TRANSCRIBE_MODEL`); 25 MB, 60 minutes; mp3, mp4, m4a, wav, webm, mpeg, mpga. Free minute cap applied before the provider is called (402); minutes rounded up and counted only after a transcript comes back; silence, provider failure and refusals count nothing.
* Only a pathname issued to the signed in account is accepted, and the stored copy is deleted in the same request on success or failure. Neither route stores the file, text or transcript.
* B5: `source` optional on /v1/build; `freeBuilds` and `transcribeMinutes` in both stores and in the deletion sweep; free at the limit answers 402 before any AI call; pro uses the existing limit; boost is uncapped; no source is as before. `limitsFromEnv` gained `FREE_MONTHLY_BUILD_LIMIT`.
* Tests: 67 of 67 pass (was 42), typecheck clean. Real fixtures: a two page PDF, a picture only PDF and a two slide PPTX with notes in `test/fixtures`. The bundled function was loaded in Node and answered /health, and a bundled copy of the readers extracted both real fixtures.

### App (cramjam)
* PDF, PPTX, audio: `fromFile` routes PDFs and PPTX through upload and extract (shared by the syllabus screen); old .ppt and Keynote are still refused with "export as PDF or PPTX, or paste the text"; the Google Slides sentence is on the build and syllabus screens and the Files help card; the build screen has RECORD A LECTURE (speech sized mono AAC, 16 kHz, 32 kbps, stops at 45 minutes, about 11 MB) and PICK AN AUDIO FILE, with transcripts gathering in the draft. The "coming later" card is gone.
* Monthly counter (B1 to B4): `FREE_BUILDS_PER_MONTH` 5, `FREE_COURSES` 2, `FREE_MOCKS_PER_MONTH` 2 in `src/core/counter.ts`, one `normalizeCounter` rule used by load, the store, the three gates, entitlement and selectors. Old counters are stamped with the current month with counts carried. Two copies merge by newer month. `proUsage` and boosts are untouched.
* `source` sent on every build. Copy sweep (B7): paywall build, mock and course reasons, mock and course screens, allowance line ("N of 5 free Study Builds left this month"), delete warning, privacy notes, tour and help cards.
* Not changed: prices, product IDs, Pro caps, Finals Boost, ask metering, plan, mock assembly, syllabus parse cost, photo and paste inputs, deck sharing, eas.json.
* `app.json`: expo-audio plugin with background playback and recording off, microphone text, `RECORD_AUDIO` unblocked, `MODIFY_AUDIO_SETTINGS` blocked (the plugin adds it; the brief allows nothing beyond the existing set plus microphone, so it needs a real device check that recording still works), iOS buildNumber 8 to 9, Android versionCode 1 to 2.

## Verification

* App: `npm test` 166 of 166 (was 131, 8 files), `npm run typecheck` clean. A local Android prebuild merged the manifest as intended, and `expo export` produced a Hermes bundle containing ExpoAudio and the new copy.
* Server: `npm test` 67 of 67, `npm run typecheck` clean.
* Tests not run: nothing live. No test calls the real Blob store, the real transcription provider or a real device.

### Android Build (AAB), run 47671118619, branch input-breadth-free-tier, version_code 2

Passed. Full output of `scripts/android-verify.sh` (the three section markers were changed from triple hyphens to `==` in the script afterward, so the pasted lines show `==`; nothing else is edited):

```
AAB: cramjam-2.aab  size: 71743417 bytes  sha256: 1e006f71f806a8946d821ee96a59b10f5beed6919c5b292965dde74206f708e6
package:     com.gatheringmoss.cramjam
versionCode: 2
versionName: 1.0.0
debuggable:  no
== permissions
android.permission.ACCESS_NETWORK_STATE
android.permission.BIND_JOB_SERVICE
android.permission.CAMERA
android.permission.DUMP
android.permission.INTERNET
android.permission.POST_NOTIFICATIONS
android.permission.READ_APP_BADGE
android.permission.READ_EXTERNAL_STORAGE
android.permission.RECEIVE_BOOT_COMPLETED
android.permission.RECORD_AUDIO
android.permission.USE_BIOMETRIC
android.permission.USE_FINGERPRINT
android.permission.VIBRATE
android.permission.WAKE_LOCK
android.permission.WRITE_EXTERNAL_STORAGE
microphone:  RECORD_AUDIO present
== production JS
bundle:      base/assets/index.android.bundle (2907004 bytes), first bytes c61fbc03
dev mock:    absent
google sign in: web client ID is in the bundle
server base: present
expo-audio:  in the bundle
allowance copy: matches constants (builds five, mocks two, courses two)
course copy: matches constant
== signing

jar verified.

signature:   verified
Owner: CN=CramJam Android Upload, O=HydraCoreSystems
Valid from: Fri Dec 04 12:26:53 UTC 2026 until: Tue Apr 21 12:26:53 UTC 2054
	 SHA1: 18:4C:8E:61:F7:46:AF:C2:9A:6D:79:99:85:F9:42:CD:8A:5B:C3:CF
	 SHA256: 6B:3D:3B:7E:DC:AF:3F:75:E6:D8:29:8E:5C:22:90:B9:9C:87:61:11:1E:25:81:8C:65:EE:72:49:18:1E:F5:0F
AAB CHECK: PASS
```

AAB CHECK: PASS. Package com.gatheringmoss.cramjam, version code 2, not debuggable, dev mock absent, server address and Google client ID present, signature verified, microphone present, no permission beyond the existing set plus microphone, expo-audio in the bundle, allowance copy matching the constants. The AAB was built before the `==` heading edit and the same script otherwise; the artifact itself could not be downloaded here (the proxy blocks the artifact host), so it is in the run's artifacts only. The iOS build follows the standing route and was not run.

## Outstanding for Phil and Crystal (not done)

1. Crystal cold install acceptance.
2. A real course PDF and a real slide deck built end to end through the live server.
3. A real lecture recorded in a real room, including the 45 minute stop and the 60 minute split workaround.
4. The allowance visibly refilling across a month turn by changing the phone's date (and the phone clock moved back not handing out a fresh allowance).
5. Purchase and restore confirming pass.

## Desk items for Phil

* Rule the transcription minute number and set it on the server (see above); add it nowhere in the app.
* Rule whether courses should refill monthly.
* Play Console and App Store privacy and permission updates: microphone added; files and audio sent to the server for processing and not kept; Play data safety answers (audio and files processed, not stored, not shared).
* Merge the server PR first and deploy it, then the app PR, before any new app build branches (house build discipline).
