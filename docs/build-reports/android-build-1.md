# Android build 1 report (com.gatheringmoss.cramjam, versionName 1.0.0, versionCode 1)

Status: code and workflow done and checked. The signed AAB has NOT been built yet. This session's sandbox cannot reach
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
6. Sign in with Apple on Android: the module loads and does nothing; the existing screen already shows a plain message instead of
   the button, and everything already built still opens and studies.

## Decision for Phil: Android selling is OFF
`ANDROID_SALES_ENABLED = false` in src/core/entitlement.ts. Reason: the only account is Sign in with Apple, so an Android student
cannot start a Study Build. Selling Pro or a Boost there would sell something unusable. With the flag off, the Android paywall shows
the existing "purchases are on iPhone and iPad" note. To switch it on, set the flag true once the server accepts an Android sign in.
The billing code and tests are already in place. Android therefore ships study only (free tier material import and studying,
no new generation) until that is solved. This needs Lotus's server work and Phil's call.

## Play Console products to create (when the console side is set up)
| Product ID | Type | Notes | Price |
|---|---|---|---|
| com.gatheringmoss.cramjam.monthly | Subscription, one auto renewing base plan, 1 month | | not in the codebase, see below |
| com.gatheringmoss.cramjam.annual | Subscription, one auto renewing base plan, 1 year | iOS shows a free trial on this one; add a matching free trial offer if wanted | not in the codebase, see below |
| com.gatheringmoss.cramjam.boost10 | One time (managed) product, consumable, adds 10 Study Builds | | not in the codebase, see below |

Prices: the app reads real prices from the store at runtime, so no price is stored in the code, and no document in the repo has
them. I did not guess. Copy the three iOS prices from App Store Connect so the platforms match.
Play product IDs only allow lowercase letters, digits, underscores and periods; these qualify.
Selling stays off until the flag above is flipped, so the products are not needed for the first upload.

## Checks run in this session
* `npx tsc --noEmit`: clean, exit 0.
* `npx vitest run`: 4 files, 106 tests, all passed (101 before, 5 new for Google Play purchases and the sales flag).
* `npx expo export --platform android`: production JS bundles to Hermes bytecode (entry-....hbc, 3.5MB), so the Android JS compiles.
* android-build.yml parses as YAML; android-verify.sh passes `bash -n`. Neither has run yet; expect a first run fix or two.

## To produce the AAB
1. Set the four repository secrets: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD
   (upload key; Google Play App Signing keeps the final key). Values are set by Phil outside chat.
2. Run "Android Build (AAB)" with version_code 1.
3. Paste the artifact's android-verify.txt under "AAB check output" below.

## AAB check output
Not run yet.
