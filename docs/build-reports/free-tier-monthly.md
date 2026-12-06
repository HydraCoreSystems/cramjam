# Free tier monthly allowance (split out of the input breadth batch)

Ruled by Phil on December 5, 2026: BUILDS_PER_MONTH 5, COURSES 2, MOCKS_PER_MONTH 2. The allowance refills monthly.

## What this build carries
- Constants in src/core/counter.ts: FREE_BUILDS_PER_MONTH 5, FREE_COURSES 2, FREE_MOCKS_PER_MONTH 2.
- Monthly refill kept on the device. Builds and mocks reset on a later local month. Courses stay a standing total of 2 and do not refill. An old counter without a month is stamped with the current month and its counts are kept. A clock moved back keeps the stored month.
- In app copy matches: build, course, mock and paywall screens, the Settings delete warning, the tour and help card.
- BuildRequest may carry an optional `source` (free, pro or boost). The live server ignores it today.
- android-verify.sh now fails if the allowance copy in the bundle does not match the constants.
- versionCode 2, iOS buildNumber 9.

## What this build does not carry
PDF, slide deck and lecture audio intake, the microphone permission, and expo-audio. Those stay on the full branch (PR 11).

## Server
The refill does not need the server. The server side free build backstop does: set FREE_MONTHLY_BUILD_LIMIT to 5 in the cramjam-server environment and deploy the server branch (PR 1) with a durable store. Until then the app enforces the allowance on the device only. This session cannot reach that Vercel project.

## Tests
App tests and typecheck pass. eas.json untouched. No secrets in the repo.
