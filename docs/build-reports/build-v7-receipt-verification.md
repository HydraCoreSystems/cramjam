# Build report: receipt verification (versionCode 7, iOS build 12)

Supersedes aab-v6, which stays unsubmitted, as v5 was before it. Nothing is submitted to any store.

## Changed
- The app sends each purchase to the server (POST /v1/entitlement) with the store's own token: the Play purchase token on Android, the StoreKit 2 signed transaction on iOS. The server answers what the account holds, and the app takes its Pro date and Boost count from that answer.
- A purchase the store does not confirm is taken back. A subscription keeps its local access if the server cannot be reached and is checked again at launch, restore and the paywall. A Boost that cannot be checked throws, so the transaction is not finished and the store hands it back instead of consuming it with nothing credited.
- Launch, Restore (settings) and Restore (paywall) also verify the active subscriptions.
- Build: the workflow now also produces a sideload APK (assembleRelease, same tree, same signing, same versionCode) as a separate artifact named finale-apk-N, with an apk-verify.txt (signature, package, versionCode, sha256). The AAB artifact and the release workflow are unchanged.

## Kept on purpose
Product ids, prices, free tier (5 builds, 2 courses, 2 mocks, monthly refill), the Finale rename, UI text, eas.json.

## Depends on
Server PR receipt-verification must be merged and deployed first. Android Pro and Boost are checked server side only once GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is set on the Vercel project and the service account is granted in Play Console. Until then Android accounts stay on the free allowance on the server.
