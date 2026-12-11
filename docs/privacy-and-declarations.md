# Finale v13 privacy and store declarations

## Privacy page copy

Finale stores your courses, source material, study sets, answers, mock reports and settings on your device. When you request a Study Build, syllabus reading, transcription, Tutor or Teach Back answer, the input needed for the job goes over HTTPS to Finale's server and, where the feature requires it, to its AI or transcription provider. Photos are read on your device. Only the extracted text is sent when you request a server feature.

Finale keeps a durable server request record with the generated study set for 7 days. The record uses a hashed account and request identifier and a hash of the material, class and exam date. It enables a retry of the same request. A separate content cache lasts up to 30 minutes. The server stores monthly counts separately from the generated set. The request record does not include a separate copy of the source text. A generated set may include short quotes from that text.

Files and audio picked for server processing go to private temporary storage. Finale attempts to delete them when the processing request ends, including on failure. Failed deletions and uploads that never reach processing can leave a copy in temporary storage. The current cleanup runs when that account requests another upload and attempts to sweep uploads older than one hour. A signed upload link expires after 10 minutes. Its expiry does not delete the uploaded file.

Finale's server stores the account identifier from Google or Apple, monthly counts, subscription and Boost records, and purchase ownership records. Finale uses the provider's subject identifier and does not store the email claim. A provider identity token may contain an email address. Finale sends purchase tokens to its server for validation with Google Play or Apple.

Finale uses first-party product analytics and crash reports. Product events use a fixed event name, day, and optional short tag. A random installation identifier counts distinct installs. Crash reports carry a scrubbed message, cleaned stack, app version, platform and day. The code configures expiry at 400 days for event day keys and 90 days for a crash list capped at 200 entries.

Delete Everything clears the study data and sign-in from this device and preserves allowance counts and purchases. Delete Account also removes the server entitlement, monthly count records, study-set cache, request records and spend markers for the account. Store purchases, purchase ownership records and installation-based analytics are retained.

## Publication and declarations

- Use the same 7-day request record and 30-minute cache terms in Play Data safety, App Store privacy labels and the privacy page. Declare source text, uploaded documents and audio as processed where applicable. Photos are read on-device.
- List hosting, private file storage, Redis, AI and transcription processors using the production providers confirmed by the desk. Code supports Vercel, Vercel Blob, Upstash Redis and a configurable AI provider.
- Describe available recording features without promising free transcription or Tutor access.
- Confirm production upload cleanup and provider retention before representing a 7-day maximum on all material. The current opportunistic Blob sweep alone does not prove a maximum for failed or abandoned uploads.
- Publish and verify the configured privacy and support pages before starting the signed bundle workflow.
