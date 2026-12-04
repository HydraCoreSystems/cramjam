# Android build 1 report (com.gatheringmoss.cramjam, versionName 1.0.0, versionCode 1)

Status: code and workflow done and checked, Google sign in included. The Google button is a plain CramJam button labeled "SIGN IN WITH GOOGLE", not Google's branded button; swap it if Play review asks.

Status detail: The signed AAB has NOT been built yet. This session's sandbox cannot reach
Google's Maven or the Android SDK, and the upload keystore is Phil's secret, so the AAB is built by the GitHub Actions
workflow "Android Build (AAB)". Nothing was uploaded to Google Play and nothing was submitted anywhere. iOS was not touched
(build 8, branch claude/clever-einstein-mt86b5, is in review; this branch only adds to it).

## Base
Branched from claude/clever-einstein-mt86b5 at a262a15 (build 8 report), the latest tree. app.json ios.buildNumber stays 8.
This branch carries build 7 and 8 app changes because PR for build 8 is not merged yet.

## Changes
1. app.json: android.versionCode 1, RECORD_AUDIO blocked (the app never records). Package name was already com.gatheringmoss.cramjam.
2. .github/workflows/android-build.yml (manual): npm ci, set versionCode in app.json BEFORE prebuild, clean Android prebuild,
   signed `bundleRelease` with no Gradle build cache, then scripts/android-verify.sh, then the AAB and check output are kept as a
   workflow artifact for 30 days. No upload step exists.
3. scripts/android-verify.sh: package, versionCode, versionName, not debuggable, no RECORD_AUDIO, Hermes JS bundle present
   (magic c61fbc03, size floor), no "DEV MOCK" text, SERVER_BASE present, jarsigner verifies, not the debug key.
4. Play billing in src/services/iap.ts, same product IDs (they live only in src/core/entitlement.ts, placement test still green).
   Subscriptions start with the base plan offer token read from the catalog; the boost is a consumable; store names in the
   paywall and settings copy are per platform (iOS text unchanged).
5. Entitlement on Android (src/core/entitlement.ts): Play reports no expiry date. An active, purchased, unsuspended subscription
   with a purchase token grants Pro for 3 days, renewed by every launch and restore query, and ends when Play lists nothing active.
   Pending Play purchases grant nothing and are not finished. Boosts are credited once per purchase token.
6. Sign in: Apple stays iOS only and cannot break Android. Android gets Google sign in, see the section below.

## Google sign in on Android (Phil's ruling) and selling
* Android signs in with Google through @react-native-google-signin/google-signin 17.0.0 (Credential Manager). The Google ID token goes in
  the same Bearer slot as Apple's token on iOS (src/services/googleAuth.ts, selected by src/services/account.ts). Stale tokens renew silently.
  Apple sign in is unchanged and iOS only. The sign in screen shows a Google button on Android and says so plainly if the build has no client ID.
* iOS isolation: the Google library is excluded from iOS autolinking (package.json expo.autolinking.ios and apple exclude lists).
  `expo-modules-autolinking resolve --platform apple` lists no google-signin; Android lists it. No config plugin was added, so app.json,
  Info.plist and the Podfile for iOS are unchanged. The iOS bundle still exports.
* ANDROID_SALES_ENABLED is now true. Same product IDs as iOS.
* The web client ID is baked in at build time from repository variable GOOGLE_WEB_CLIENT_ID. The workflow fails if it is missing, and the
  verifier checks the ID is in the bundle.
* Account parity is only half done. Same sign in slot and same server routes, but Apple and Google give different user IDs and nothing
  links them, so one person on both platforms is two accounts (see "Server" below). A server decision, not a client one.
* Small shared text change: the expired sign in message now says "Sign in again" instead of naming Apple.

## Console side and secrets side items (for the desk to run in parallel)
Google Cloud Console (one project for all of these):
1. OAuth consent screen: set up for CramJam (app name, support email, privacy policy https://gatheringmoss.shop/pages/cramjam-privacy-policy),
   scopes openid, email, profile only, and publish it to Production. If it stays in Testing, only listed test users can sign in.
2. Create an OAuth client of type Web application. Its client ID (NNN-xxx.apps.googleusercontent.com) is the value of GOOGLE_WEB_CLIENT_ID.
   It is public, not a secret. Hand the same ID to Lotus as the audience to accept.
3. Create an OAuth client of type Android: package com.gatheringmoss.cramjam plus the SHA-1 of the UPLOAD key.
4. Create a second Android OAuth client: same package plus the SHA-1 of the Play app signing key. Google shows it in Play Console under
   App integrity once the app exists and Play App Signing is on. Play re-signs the app, so users on the Play build need this one.
   (A third Android client with the debug or test key SHA-1 only if a sideloaded test build is wanted.)
GitHub (HydraCoreSystems/cramjam, Settings, Secrets and variables, Actions):
5. Secrets: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD (the upload keystore; if none exists,
   create one with keytool and back it up somewhere safe, losing it means a Play key reset request). Values are set outside chat.
6. Variable (not secret): GOOGLE_WEB_CLIENT_ID.
7. The SHA-1 of the upload key (for item 3) comes from `keytool -list -v -keystore <file>`.
Server (Lotus):
8. Accept Google ID tokens: iss https://accounts.google.com, audience the Web client ID, Google JWKS. Details in docs/SERVER_CONTRACT.md.
9. Decide how Apple and Google sign ins become one account, if the same person should be one account on both platforms. Needs a shared
   key such as verified email; the Apple client currently requests none.
Play Console (after the 72 hour window, not touched here):
10. Create the app, turn on Play App Signing, first upload of the AAB, internal testing track with Phil and testers added.
11. Create the three products listed below with the same prices as App Store Connect; add license testers to test purchases.
12. Data safety form: the app sends study text to the server, and Google sign in gives the server an account ID and email address.
13. Account deletion: Play requires an in app path and a web link for apps with accounts. CramJam has no delete account endpoint yet, so
    this needs Lotus's server work before review.
14. Terms link: the paywall's Terms of Use button points to Apple's standard EULA. That reads wrong on Android; point it to CramJam's own terms page.

## Play Console products to create (when the console side is set up)
| Product ID | Type | Notes | Price |
|---|---|---|---|
| com.gatheringmoss.cramjam.monthly | Subscription, one auto renewing base plan, 1 month | | not in the codebase, see below |
| com.gatheringmoss.cramjam.annual | Subscription, one auto renewing base plan, 1 year | iOS shows a free trial on this one; add a matching free trial offer if wanted | not in the codebase, see below |
| com.gatheringmoss.cramjam.boost10 | One time (managed) product, consumable, adds 10 Study Builds | | not in the codebase, see below |

Prices: the app reads real prices from the store at runtime, so no price is stored in the code, and no document in the repo has
them. I did not guess. Copy the three iOS prices from App Store Connect so the platforms match.
Play product IDs only allow lowercase letters, digits, underscores and periods; these qualify.
Selling is on in this build, so create these before testing purchases on the internal track.

## Checks run in this session
* `npx tsc --noEmit`: clean, exit 0.
* `npx vitest run`: 4 files, 106 tests, all passed (101 before, 5 new for Google Play purchases and the sales flag).
* `npx expo export` for android and ios both succeed. With a test client ID set, the Android bundle contains it.
* `npx eslint .` reports 17 problems, none in files this branch touched (scripts/asc.mjs and two test files already had them).
* `npx expo export --platform android`: production JS bundles to Hermes bytecode (entry-....hbc, 3.5MB), so the Android JS compiles.
* android-build.yml parses as YAML; android-verify.sh passes `bash -n`. Neither has run yet; expect a first run fix or two.

## To produce the AAB
1. Set the repository variable GOOGLE_WEB_CLIENT_ID and the four repository secrets: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD
   (upload key; Google Play App Signing keeps the final key). Values are set by Phil outside chat.
2. Run "Android Build (AAB)" with version_code 1.
3. Paste the artifact's android-verify.txt under "AAB check output" below.

## AAB check output

### Run 1 (Dec 4, 2026, main at 4d1a154, version_code 1): build passed, verify step failed on a script bug
Run: https://github.com/HydraCoreSystems/cramjam/actions/runs/47340524329. Steps 1 to 12 passed (including the Google client ID check, clean prebuild, signed bundleRelease).
Step 13 "Verify the AAB" exited 1. Cause: scripts/android-verify.sh line 41, `echo "$VOUT" | head -n 3` under `set -o pipefail` raised a broken pipe, so the script died right after
"jar verified." and before the certificate check and the PASS line. Not a problem with the app. Fixed in the follow up PR (extract the JS once and grep the file, no early closing pipes).
The artifact cramjam-android-1 (cramjam-1.aab plus android-verify.txt, kept 30 days) was uploaded; the AAB is signed and verified by jarsigner. The text below is what the step printed.

```
AAB: cramjam-1.aab  size: 69430092 bytes  sha256: daf6d52c83d80957b6ace342932b44d7afac5e0a932ebc4718a76660b5a94f68
package:     com.gatheringmoss.cramjam
versionCode: 1
versionName: 1.0.0
debuggable:  no
--- permissions
android.permission.ACCESS_NETWORK_STATE
android.permission.BIND_JOB_SERVICE
android.permission.CAMERA
android.permission.DUMP
android.permission.INTERNET
android.permission.POST_NOTIFICATIONS
android.permission.READ_APP_BADGE
android.permission.READ_EXTERNAL_STORAGE
android.permission.RECEIVE_BOOT_COMPLETED
android.permission.SYSTEM_ALERT_WINDOW
android.permission.USE_BIOMETRIC
android.permission.USE_FINGERPRINT
android.permission.VIBRATE
android.permission.WAKE_LOCK
android.permission.WRITE_EXTERNAL_STORAGE
android:permission
--- production JS
bundle:      base/assets/index.android.bundle (2864408 bytes), first bytes c61fbc03
dev mock:    absent
google sign in: web client ID is in the bundle
server base: present
--- signing
jar verified.
scripts/android-verify.sh: line 41: echo: write error: Broken pipe
##[error]Process completed with exit code 1.
```

Run warnings: Node 20 was used and many packages require Node 22.13 or newer (npm EBADENGINE, the build still passed); GitHub flags setup-java v4 and the Node 20 action runtime as deprecated.
Permission flags for Phil: SYSTEM_ALERT_WINDOW (draw over other apps) was in the manifest; the follow up PR blocks it and the verifier now fails if it returns. READ_EXTERNAL_STORAGE and
WRITE_EXTERNAL_STORAGE come from Expo's file libraries and are ignored on newer Android; left as is because blocking them could not be tested without a device.
The follow up PR also moves the workflow to Node 22. A rerun is needed after it merges; its output replaces this section's "run 1" note with a PASS and the upload certificate fingerprints.

## Server pieces (added after Phil's account linking ruling)
Accounts stay separate across platforms. No linking, no email request on iOS.
The server code was not reachable from this session (no server repo, no CramJam project in the Gathering Moss Vercel team, the host is
blocked from the sandbox), so the two server items are drop in reference code plus the app side, not edits to the live server.
* server-reference/identity.ts: verifies Apple and Google ID tokens (RS256 against each issuer's published keys, issuer, audience, expiry,
  key rotation). Google: iss accounts.google.com, aud = the Web client ID. Account key apple:<sub> or google:<sub>.
* server-reference/account.ts: DELETE /v1/account handler, 204 / 401 / 500, idempotent. The record store behind it is an interface because
  the server's data model was not visible.
* App side (live in this branch): api.deleteAccount, store.deleteAccount (server first, then device; nothing deleted if the server fails),
  and a DELETE MY ACCOUNT button in Settings for signed in students.
* Tests: 119 pass in total (106 before). 3 new state layer tests for deletion, 10 new server reference tests (tokens signed with generated
  keys, wrong audience, expiry, bad signature, key rotation, delete 204/401/500/405). Typecheck clean.
Not verified: nothing here has run against the real server or real Google tokens.

## Build 9 instructions scope (walkthrough and help), added on this branch
Platform correct: Android names Google and Google Play, iOS keeps Apple and the App Store. The five tour screens are provider neutral, as written.
Files changed or added:
* src/core/tourCopy.ts (new): all walkthrough and help copy in one place. Provider named only in the "WHY SIGN IN SHOWS UP" card.
* src/app/welcome.tsx (new): five screens, NEXT, START on the last, SKIP on screens 2 to 5. Finishing or skipping sets the flag and returns to Home.
* src/app/help.tsx (new): seven cards from Card and Note, REPLAY THE TOUR in card 1 (routes to /welcome), SUPPORT_URL button in card 7.
* src/core/selectors.ts: showTour(state), true only when the saved state has loaded, the flag is unseen, and there are no courses and no builds.
* src/core/store.ts: Settings.tourSeen, default false. Old saved state loads the default through the existing settings merge; no migration.
* src/app/index.tsx: auto opens /welcome from the empty Home state when showTour is true; HOW IT WORKS ghost button on the empty Home card.
* src/app/settings.tsx: new HOW CRAMJAM WORKS section (REPLAY THE TOUR, ANSWERS TO COMMON QUESTIONS); the sign in heading now says Google or Apple per platform (it said Apple on Android).
* src/app/course.tsx: the CLEAR button is now labeled REMOVE THIS FILE, PASTE INSTEAD, because the help copy tells students to tap that.
* src/services/intake.ts: two file error hints no longer suggest exporting to PDF (PDFs cannot be read); they now say save a copy as .docx or text.
* src/core/tour.test.ts (new): 12 tests.
Tests: typecheck clean, 131 of 131 pass (119 before, 12 new): the selector truth table (new device true; seen false; any course false; any build false; not loaded false), a settings
round trip and a pre build 9 saved state loading the flag default, seven help cards in order on both platforms, free allowance numbers held to counter.ts (3 builds, 1 course, 1 mock),
Google only on Android and Apple only on iOS, no em dashes. Android and iOS bundles both export. ESLint: 0 errors.
Limits: the "render check" runs on the help card model that the screen maps over, not on a rendered screen, because the project has no React Native renderer in its test setup.
Copy note: the final wording of the free allowance card names no numbers, so there is nothing to mismatch; the test guards any later edit. The "grayed out" card describes
the system file picker; the picker accepts text, images, PDF, Word and a wide "application" family, so only other kinds are grayed.
iOS build 8: the branch claude/clever-einstein-mt86b5 is unchanged at a262a15, and app.json iOS keys are untouched. This work is on claude/android-build-1 only; the iOS build that picks it up is Phil's call.

## Google OAuth facts received (Dec 4) and build run status
* OAuth lives in the existing Skrybix Google Cloud project for now (consent screen published, CramJam, scopes openid, email, profile). A dedicated project later changes only the IDs.
* The Web client ID is read from the GOOGLE_WEB_CLIENT_ID repository variable at build time (workflow env EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) and from the server's GOOGLE_WEB_CLIENT_ID environment variable on the server side. It is not written into any source file, so it cannot drift. No code change was needed.
* The Android OAuth client (package plus upload key SHA-1) needs no ID in the app. Google matches it by package and signing key. A second Android client for the Play app signing key is still needed before Play builds can sign in.
* The Web client secret is not used by this design. The app and the token check need only the client ID.
* From this session: the repository variable could not be set and the workflow could not be run (the session's GitHub access blocks Actions paths, and a dispatch returned 404; the workflow file exists only on this branch, and GitHub only lists dispatchable workflows from the default branch).
* AAB check output: see run 1 below.

### Run 2 (Dec 4, 2026, main at 5ff02ee, version_code 1): build passed, verify step failed again on the same kind of script bug
Run: https://github.com/HydraCoreSystems/cramjam/actions/runs/47343922052. Steps 1 to 12 passed again. Step 13 "Verify the AAB" exited 1. Cause: `printf ... | grep -q "jar verified"` under `set -o pipefail`.
grep -q stops reading as soon as it matches, printf then hits a broken pipe, and the pipeline reports failure, so a signature that did verify was reported as "FAIL: signature did not verify".
The earlier local test used output too small to trigger it. Every remaining pipe into grep -q is replaced with a here-string, and the local test now feeds 20000 line signer output, a bad permission and a debug key.
Everything else the verifier printed this time was good, including the upload certificate. The text below is what the step printed (the first line of the failure is a script artifact, see above).

```
AAB: cramjam-1.aab  size: 69430096 bytes  sha256: 2aec57e70797019b9247e0691a1080e810287fce3f9d250868dfb0f938a42545
package:     com.gatheringmoss.cramjam
versionCode: 1
versionName: 1.0.0
debuggable:  no
--- permissions
android.permission.ACCESS_NETWORK_STATE
android.permission.BIND_JOB_SERVICE
android.permission.CAMERA
android.permission.DUMP
android.permission.INTERNET
android.permission.POST_NOTIFICATIONS
android.permission.READ_APP_BADGE
android.permission.READ_EXTERNAL_STORAGE
android.permission.RECEIVE_BOOT_COMPLETED
android.permission.USE_BIOMETRIC
android.permission.USE_FINGERPRINT
android.permission.VIBRATE
android.permission.WAKE_LOCK
android.permission.WRITE_EXTERNAL_STORAGE
--- production JS
bundle:      base/assets/index.android.bundle (2864408 bytes), first bytes c61fbc03
dev mock:    absent
google sign in: web client ID is in the bundle
server base: present
--- signing
jar verified.
scripts/android-verify.sh: line 50: printf: Broken pipe
scripts/android-verify.sh: line 50: printf: write error: Broken pipe
FAIL: signature did not verify
Owner: CN=CramJam Android Upload, O=HydraCoreSystems
Valid from: Fri Dec 04 12:26:53 UTC 2026 until: Tue Apr 21 12:26:53 UTC 2054
	 SHA1: 18:4C:8E:61:F7:46:AF:C2:9A:6D:79:99:85:F9:42:CD:8A:5B:C3:CF
	 SHA256: 6B:3D:3B:7E:DC:AF:3F:75:E6:D8:29:8E:5C:22:90:B9:9C:87:61:11:1E:25:81:8C:65:EE:72:49:18:1E:F5:0F
AAB CHECK: FAIL
```

Upload certificate (use the SHA1 for the Google OAuth Android client and for Play Console's upload key check): SHA1 18:4C:8E:61:F7:46:AF:C2:9A:6D:79:99:85:F9:42:CD:8A:5B:C3:CF.
SYSTEM_ALERT_WINDOW is gone from the manifest now. Run 3, below, is the passing run.

### Run 3 (Dec 4, 2026, main at 1af90a2, version_code 1): PASS
Run: https://github.com/HydraCoreSystems/cramjam/actions/runs/47347817815, conclusion success, all steps passed.
Artifact: cramjam-android-1 on the run page (cramjam-1.aab plus android-verify.txt, 68,720,829 bytes zipped, expires 2027-01-03).
The AAB is signed with the upload key (CN=CramJam Android Upload). Its SHA1 matches the one registered on the "CramJam Android Upload Key" OAuth client (desk check, Dec 4).
Run warnings: GitHub deprecation notices for setup-java v4 and for the Node 20 runtime of the actions used (checkout, setup-java, setup-node, upload-artifact v4). Nothing failed.

```
AAB: cramjam-1.aab  size: 69430105 bytes  sha256: dc6804faa4d1bb9468dc54c0780c0bbfefa192264aac0fb655e1ae81eafb3d3b
package:     com.gatheringmoss.cramjam
versionCode: 1
versionName: 1.0.0
debuggable:  no
--- permissions
android.permission.ACCESS_NETWORK_STATE
android.permission.BIND_JOB_SERVICE
android.permission.CAMERA
android.permission.DUMP
android.permission.INTERNET
android.permission.POST_NOTIFICATIONS
android.permission.READ_APP_BADGE
android.permission.READ_EXTERNAL_STORAGE
android.permission.RECEIVE_BOOT_COMPLETED
android.permission.USE_BIOMETRIC
android.permission.USE_FINGERPRINT
android.permission.VIBRATE
android.permission.WAKE_LOCK
android.permission.WRITE_EXTERNAL_STORAGE
--- production JS
bundle:      base/assets/index.android.bundle (2864408 bytes), first bytes c61fbc03
dev mock:    absent
google sign in: web client ID is in the bundle
server base: present
--- signing
jar verified.
signature:   verified
Owner: CN=CramJam Android Upload, O=HydraCoreSystems
Valid from: Fri Dec 04 12:26:53 UTC 2026 until: Tue Apr 21 12:26:53 UTC 2054
	 SHA1: 18:4C:8E:61:F7:46:AF:C2:9A:6D:79:99:85:F9:42:CD:8A:5B:C3:CF
	 SHA256: 6B:3D:3B:7E:DC:AF:3F:75:E6:D8:29:8E:5C:22:90:B9:9C:87:61:11:1E:25:81:8C:65:EE:72:49:18:1E:F5:0F
AAB CHECK: PASS
```

Still needed before Play Console: the Play app signing key's OAuth client (after Play App Signing is on), the three products, server Google token support, the account deletion endpoint and its public web page.

