# Finale server contract (client side is built, server is Lotus's)

Base URL lives in one place: `SERVER_BASE` in `src/core/links.ts` (https://cramjam-server.vercel.app).
Every call is JSON over POST. Once the student has signed in with Apple, every call carries
`Authorization: Bearer <Apple identity token>`. The client refreshes the token and retries once on 401.
Calls time out on the client; a timeout or network failure shows the honest "could not reach the server" state and spends nothing.

## POST /v1/build
Request: `{ fingerprint, text, courseName, examDate, source }` (`examDate` is an ISO date string or null). `source` is `"free"`, `"pro"` or `"boost"`: where the app drew this build from, taken from its own gate. The server treats it as optional, so an older app that omits it is limited exactly as before.
One call is one Study Build. With `source: "free"`, the server answers 402 before any AI call once the account's free builds this month (UTC) reach `FREE_MONTHLY_BUILD_LIMIT` (5, the same number as the app's `FREE_BUILDS_PER_MONTH`). `pro` uses `MONTHLY_BUILD_LIMIT`, `boost` has no cap, and no `source` is limited as it always was. The tier is asserted by the app; the server does not check receipts. The server counts months in UTC and the app in the phone's local month, so around a month boundary the two can differ by hours. That seam is named, not fixed. The client spends a build only after it has received and validated a usable response.
Response (the client is lenient about key names and kind aliases, see `src/core/build.ts`):
- `title`
- `summary`: sections of text, or one string
- `cards`: `[{ front, back, topic, source }]`
- `questions`: `[{ kind, topic, prompt, answer, reason, source, options?, pairs? }]`
  - `kind`: mcq, tf, short, fill, match. mcq needs `options` and the answer must be one of them. match needs `pairs: [{ left, right }]`.
  - `source`: a pointer to the exact place in the material: string, or `{ label, quote, start, end }`.
- `facts`: `[{ kind: formula|date|definition|name|fact, label, value, source }]`
- `likely`: `[{ topic, prompt, outline, source }]`. The app always labels these as predictions.
Questions without a prompt or answer, or an mcq whose answer is not among its options, are dropped. A response with nothing usable is treated as a bad response and spends nothing.

## POST /v1/syllabus
Request: `{ text }`. Response: `{ items: [ { kind, label, date, weight, detail } ], courseName? }`.
`kind` is one of exam, quiz, assignment, grading, material, officeHours, topic, note (common aliases are mapped). `date` is ISO or null. `weight` is a percent number or null.
The client shows every item on an editable confirmation screen, saves only on confirm, and never spends a build here, on either tier.
Note for Lotus: the contract has no course name field. The client accepts an optional `courseName` and otherwise guesses from the text, and the student can edit it.

## POST /v1/ask
Request: `{ mode, question, chunks }`, `mode` is teachback, tutor, or simpler. `chunks` are the most relevant passages from the student's own builds, picked on device.
Response: `{ answer, sourcePointers }`. Empty answers are treated as bad responses. When the endpoint cannot be reached the app says so and shows nothing else. There is no local grading or tutoring.

## File and audio input (build batch of December 2026)
Function bodies on Vercel stop at 4.5 MB (a 20 MiB body is a paid plan beta), far under the file limits, so files never travel through a Finale route. The flow is three calls, and every one of them returns the same text the other inputs do, into the same draft:
1. `POST /v1/upload` with `{ kind: "document" | "audio", filename, size }`. Answers `{ uploadUrl, pathname, expiresInSeconds, maxBytes }`: a short lived signed Vercel Blob address for exactly one new private pathname under the account's own prefix. 400 for a kind the server does not read, 413 over the limit, 503 when storage is not configured. One route serves documents and audio.
2. The app `PUT`s the file bytes straight to `uploadUrl`.
3. `POST /v1/extract` or `POST /v1/transcribe` with that `pathname`. The server accepts only a pathname it issued to the signed in account, reads the stored copy into memory, processes it, and deletes the stored copy in the same request, success or failure. Neither route stores the file, the text or the transcript.

### POST /v1/extract
Request `{ pathname, filename }`. PDF and PPTX (the route is built by kind, so a Word reader is one more case). Limits: 20 MB, 200 pages or slides. PPTX text includes speaker notes.
Answers 200 `{ text, kind: "pdf" | "pptx", units }` where `units` is pages or slides. A file with no text layer, or one that could not be read, answers 200 with `text: ""` and `reason: "scanned" | "unreadable"` (the app shows a plain failure and steers to photos or paste; it never shows an empty success). 413 over a limit (the limit is named), 400 unsupported kind, damaged file or password locked PDF. Spends nothing on either tier.

### POST /v1/transcribe
Request `{ pathname, filename, durationSeconds, tier: "free" | "pro" }`. Formats mp3, mp4, m4a, wav, webm, mpeg, mpga. Limits per call: 25 MB and 60 minutes. Model from `AI_TRANSCRIBE_MODEL` (default `gpt-transcribe`), same key and base URL as the other AI calls.
Answers 200 `{ text, durationSeconds }`. 413 over the length limit, 400 unsupported format or no speech found, 502 provider failure, 402 when a free account's minutes this month plus this recording would pass `FREE_TRANSCRIBE_MINUTES_PER_MONTH`. The 402 is decided before the provider is called. Rounded up minutes are added to the account's monthly `transcribeMinutes` only after a transcript comes back, so a failure, a refusal or silence counts nothing. Pro is counted, never capped. `durationSeconds` and `tier` are asserted by the app (the provider's own duration is used when it reports a longer one). While `FREE_TRANSCRIBE_MINUTES_PER_MONTH` is unset, free transcription answers 503 and Pro still works.

## Monthly counts the server keeps
Per account per UTC month: `builds`, `asks`, `freeBuilds`, `transcribeMinutes`. All four are removed by `DELETE /v1/account`. A successful build adds one to `builds`, and one to `freeBuilds` when `source` is `free`.

## Status codes the client understands
401/403 sign in again. 402/429 allowance reached. 400 and 413 carry plain words in `{ error }` that the app shows as they are. Any other non 2xx is a server problem. All of them spend nothing.

## Privacy copy
The app says plainly, where material is picked, that the text of a syllabus or study material is sent to Finale's server for generation. It also says that files picked for reading (PDF, PowerPoint) and audio recorded or picked for transcription are sent to the server for that one job and are temporary, with deletion attempted after processing. The build request record and generated set are retained for 7 days, with a separate content cache lasting up to 30 minutes. That statement appears on the Study Build screen, the syllabus screen and in Settings, and in the Files help card.

## Dev mock
`src/dev/mockServer.ts` answers all three endpoints only when `__DEV__` and `EXPO_PUBLIC_MOCK_GENERATION=1`. The guard is inline in `src/services/apiFactory.ts`, and a production Hermes bundle contains none of the mock.

## Sign in on Android (added with the Android build)
Android signs in with Google. The Google ID token goes in the same Authorization Bearer slot the Apple identity token uses on iOS.
The server must accept both:
* Apple: iss https://appleid.apple.com, audience the iOS bundle ID.
* Google: iss https://accounts.google.com, audience the OAuth Web client ID (the repository variable GOOGLE_WEB_CLIENT_ID), keys from Google's published JWKS. Google ID tokens last about an hour; the client renews them silently.
Decision (Phil): accounts stay separate across platforms. The account key is `apple:<sub>` or `google:<sub>`. No linking, and the iOS app does not request email.
Reference code that verifies both tokens: `server-reference/identity.ts` (no dependencies, tested).

## DELETE /v1/account
Required by Google Play (and good practice on iOS). Bearer token as on every other call. Deletes the account and everything the server holds for it.
* 204: deleted, or already gone (idempotent). The app also treats 404 as done.
* 401/403: bad or expired token. The app tells the student to sign in again and deletes nothing.
* 5xx or unreachable: the app deletes nothing locally and says so.
On 204 the app wipes the device. It keeps the local build counter and purchases, so deleting cannot reset the free allowance or lose what was paid for.
Reference handler: `server-reference/account.ts`. It needs an `AccountStore.deleteAccount(accountKey)` wired to the server's real records.
A public web page for account deletion is also needed for the Play listing (see the build report).
