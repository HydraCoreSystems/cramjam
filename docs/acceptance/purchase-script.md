> Superseded by android-cold-install.md for the Android pass. The steps below are kept for the iOS purchase check only and name an older build report; use build-v16-audit.md for what the current build contains.

# Purchase script (license tester, no real charge)

Needs first, set by the desk: the server has GOOGLE_PLAY_SERVICE_ACCOUNT_JSON, the service account is granted in Play Console, and the phone's Google account is a license tester. Without these, Android Pro and Boost cannot be confirmed by the server and a Boost purchase will not credit (the store hands it back and refunds after three days).

Use the current build named in docs/build-reports/build-v16-audit.md installed from a Play testing track, not the sideload APK, because Play Billing needs a Play installed copy.

| # | Step | Expected |
|---|------|----------|
| 1 | Open the paywall from the allowance limit or Settings | Prices come from Play. Annual shows FREE TRIAL INCLUDED when the account is eligible. |
| 2 | Buy Monthly | Pro turns on. Settings shows Pro. After force stop and reopen, still Pro. A second build counts against Pro, not the free 5. |
| 3 | Cancel in Play, wait for the test renewal window | Pro lasts to the expiry Play reports, then drops to free. |
| 4 | Buy Annual with the trial | Trial purchase succeeds, Pro on, no charge. |
| 5 | Buy Finals Boost | Study Builds left rises by 10. After a cold start the number is the same. |
| 6 | Uninstall, reinstall, sign in, Restore Purchases | Pro returns. Study data does not, because it lives only on the phone (known gap). |
| 7 | Tap buy, then cancel in the Play sheet | Back on the paywall, message says nothing was charged, nothing changed. |
| 8 | Store failure: airplane mode, open the paywall | The cannot reach Google Play message with TRY AGAIN. Nothing charged. |
| 9 | After step 2, cold start, check entitlement | GET /v1/entitlement for the account answers tier pro. |

Only Phil's hand: nothing, if the desk can run this. If the desk cannot, the one step that needs his phone is step 5 (one license tester Boost tap).
