# Finale privacy text and declaration sweep, December 11 2026

Grounded in app head bbd4dac0cd2e72af4e6bd22d770470c67ce7fcb6 and server head eeaa44f836ccc35461122d3eb26ab9fb8d3b8fc8, files read: app src/core/telemetry.ts, links.ts, store.ts, api.ts; server src/app.ts, auth.ts, blob.ts, store.ts, ai.ts. Environment values were not read, so live provider, live limits, and whether Redis or Blob are wired in production are NOT proved here. Desk must confirm before publishing any sentence marked CONFIRM.

## Exact privacy page text to publish (desk owns the shop page)

Finale stores your courses, study sets, cards, answers, mistakes, mock reports, plans and settings on your device. Your sign in does not tie your courses or builds to our server.

When you ask Finale to make a study set, read a syllabus, transcribe a recording, or answer a tutor or Teach Back request, the text needed for that one job is sent over HTTPS to Finale's server and on to our AI service provider. A PDF, PowerPoint file, or audio recording you pick is uploaded to private temporary storage, read for that request, and deleted in the same request whether the job succeeds or fails. An upload that is never read is swept later; do not claim instant deletion for abandoned uploads. Photos are read on your device; only the text found in them can be sent, never the photo.

A finished study set is kept in a short lived server cache, keyed by a hash of your account and the exact material, course name and exam date, so a retry after a dropped connection returns the same set without a second count. In the code read, that cache expires on its own after 30 minutes. CONFIRM no environment change before publishing 30 minutes. Account deletion does not scan that cache; it expires on its own.

Our server holds your account identifier from Google or Apple (the subject claim, prefixed by provider), monthly counts, subscription and Boost records, and purchase ownership records. Purchase tokens are sent to our server so the purchase can be checked with Google Play or Apple. The code read does not store your email address; an email may be present inside the identity token your provider issues. CONFIRM provider token contents before making a stronger claim.

Finale sends first party analytics and crash reports to our own server, with no advertising tracker. An event is a fixed event name, a day, and at most a short tag. A random install identifier made on the device is used to count distinct installs; it is not your account. Crash reports carry a scrubbed, shortened message, a cleaned stack, app version, platform and day. In the code read, telemetry day keys expire after 400 days and the crash list, capped at the last 200, after 90 days.

Delete Everything removes courses, builds, source text, cards, answers, mistakes, plans, settings and the sign in from the device. Free allowance counts and purchases stay, so deleting cannot reset what was used or lose what was paid for. Delete Account first deletes the server entitlement and monthly count records found for the account, then wipes the device. It does not delete store purchases, purchase ownership records, telemetry, or the short lived build cache described above. NOTE TO DESK: that last sentence is the code truth and a defect to rule on, not copy to soften. Either fix server deletion to cover ownership keys, or publish it plainly.

## Links

src/core/links.ts at the head read still has Apple standard EULA for TERMS_URL on every platform, PRIVACY_URL https://gatheringmoss.shop/pages/cramjam-privacy-policy , SUPPORT_URL https://gatheringmoss.shop/pages/cramjam-support which the audit found 404. No Android terms or working support URL exists in source read, so no URL was invented in the patch. Desk must publish support and Android terms pages first, then Claude splits TERMS_URL by platform and verifies every link returns 200. Blocked on desk publication, not code.

## Declaration sweep dispositions

1. Photos collected: remove. Photos read on device, only text sent.
2. Ephemeral: do NOT keep an unqualified yes. Blob copy deleted in the same request in a finally block (server src/app.ts withUpload), remove() swallows failure, abandoned uploads swept only when a later upload for that account triggers sweep of files older than one hour. Generated build cached 1800 seconds by default in Redis when wired. Answer the cache plainly.
3. Email: auth.ts reads sub only, keys apple:<sub> or google:<sub>. No email stored in code read.
4. Sharing and processors: ai.ts defaults to https://api.openai.com/v1 unless AI_BASE_URL is set; Vercel, Vercel Blob, Upstash Redis in code. Live provider and terms on file still owed by desk. No service provider position is proved here.
5. Telemetry retention: 400 days events and distinct install HyperLogLogs, 90 days crash list capped 200 (server src/store.ts).
6. Deletion: entitlement and count keys only; ownership, cache, telemetry untouched. Flagged above.

## Code status at versionCode 12 (added by the builder)

Done in code: the terms link is split by platform in `src/core/links.ts`. iOS keeps Apple's standard terms. Android has no terms address yet, so the TERMS button is hidden on Android until the desk publishes the page and the address is set in `ANDROID_TERMS_URL`; the plan screen carries the subscription terms as plain text on both platforms. No address was invented. The free transcription residue string was replaced with wording that does not mention free minutes. The build cache is still 30 minutes. Delete Account still keeps purchase ownership on purpose (tested), and telemetry and the cache are not scanned by deletion: telemetry holds no account link, and the cache is keyed by a hash of the account and expires by itself, so the published text must say so.

Still the desk's: publish the privacy page text above, the support page (the current support address was found to return 404), the Android terms page, the Play listing copy and data safety form, the AI provider and processor terms, and confirm the environment items marked CONFIRM. `DECLARATIONS_VS_CODE.md` was never in this repository; this file is the record the builder had.
