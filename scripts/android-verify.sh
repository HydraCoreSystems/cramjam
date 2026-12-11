#!/usr/bin/env bash
# Verifies a built Android App Bundle. Prints package, versionCode, versionName, the production JS
# check and the signing check. Exits 1 if anything is off. Never prints keystore secrets.
# Usage: android-verify.sh app-release.aab com.gatheringmoss.cramjam 1 1.0.0 path/to/bundletool.jar web-client-id
set -euo pipefail
AAB="$1"; WANT_PKG="$2"; WANT_CODE="$3"; WANT_NAME="$4"; BT="$5"; WANT_GCLIENT="$6"
FAIL=0
bt() { java -jar "$BT" "$@"; }
echo "AAB: $(basename "$AAB")  size: $(wc -c < "$AAB") bytes  sha256: $(sha256sum "$AAB" | cut -d' ' -f1)"

PKG="$(bt dump manifest --bundle "$AAB" --xpath /manifest/@package)"
CODE="$(bt dump manifest --bundle "$AAB" --xpath /manifest/@android:versionCode)"
NAME="$(bt dump manifest --bundle "$AAB" --xpath /manifest/@android:versionName)"
echo "package:     $PKG"; echo "versionCode: $CODE"; echo "versionName: $NAME"
[ "$PKG" = "$WANT_PKG" ]   || { echo "FAIL: package is not $WANT_PKG"; FAIL=1; }
[ "$CODE" = "$WANT_CODE" ] || { echo "FAIL: versionCode is not $WANT_CODE"; FAIL=1; }
[ "$NAME" = "$WANT_NAME" ] || { echo "FAIL: versionName is not $WANT_NAME"; FAIL=1; }

DEBUGGABLE="$(bt dump manifest --bundle "$AAB" --xpath /manifest/application/@android:debuggable 2>/dev/null || true)"
if [ "$DEBUGGABLE" = "true" ]; then echo "FAIL: bundle is debuggable"; FAIL=1; else echo "debuggable:  no"; fi

echo "== permissions"
MANIFEST="$(bt dump manifest --bundle "$AAB")"
# Only permissions the app REQUESTS (uses-permission entries) count. A component guarded by a permission, such as the
# profile installer receiver guarded by DUMP, is not a request, so it must not trip the gate.
REQUESTED="$(printf '%s\n' "$MANIFEST" | python3 "$(dirname "$0")/permission_extract.py")"
echo "requested permissions:"; printf '%s\n' "$REQUESTED"
echo "manifest lines that mention DUMP (shown once so the form is on record):"
printf '%s\n' "$MANIFEST" | grep -n "DUMP" || echo "  (none)"
# EVERY requested permission, in any namespace, must be on this list. Nothing else passes. Why each one stays, with the
# live code path that uses it:
#   INTERNET, ACCESS_NETWORK_STATE   server calls (src/services/apiFactory.ts) and the connection check before a build
#   CAMERA                           photo of notes and syllabus (src/services/intake.ts fromPhoto("camera"))
#   RECORD_AUDIO                     lecture recording (src/components/LectureRecorder.tsx)
#   POST_NOTIFICATIONS               study and exam reminders (src/services/notifications.ts)
#   RECEIVE_BOOT_COMPLETED           study reminders are scheduled with the system alarm service, which forgets them at a
#                                    restart; expo-notifications reschedules them from this receiver, and the app also
#                                    resyncs them at every launch (AppStore.init calls syncNotifications)
#   VIBRATE                          the vibration on a reminder notification (expo-notifications channel setup)
#   (WAKE_LOCK is NOT allowed and is blocked in app.json. The only source in the merged manifest was
#    firebase-messaging, which is used for push only. Finale sends and receives no push and requests no push token.
#    Its reminders use AlarmManager, which wakes the device without this permission, and the focus timer uses the
#    keep screen on window flag, which needs none. The gate below fails the build if it comes back.)
#   com.android.vending.BILLING      Google Play Billing for the plans and Boost packs (src/services/iap.ts)
#   <package>.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION   androidx's own signature permission, not a request to the user
# Removed and now failing the check if they come back: wake lock, legacy storage read and write (the photo library uses the system
# picker), cloud messaging (Finale sends no push), install referrer, every launcher badge permission, biometric,
# fingerprint, DUMP, overlay and audio settings.
GATE_OUT="$(printf '%s\n' "$MANIFEST" | python3 "$(dirname "$0")/permission_extract.py" --gate "$WANT_PKG" || true)"
if [ -n "$GATE_OUT" ]; then printf '%s\n' "$GATE_OUT"; FAIL=1; else echo "permissions: every requested permission is on the allowed list"; fi
if grep -qx "android.permission.RECORD_AUDIO" <<< "$REQUESTED"; then echo "microphone:  RECORD_AUDIO present"; else echo "FAIL: RECORD_AUDIO is missing (lecture recording needs it)"; FAIL=1; fi

echo "== production JS"
JS="$(unzip -Z1 "$AAB" | grep -E '^base/assets/(index\.android\.bundle|.*\.hbc)$' | head -n 1 || true)"
if [ -z "$JS" ]; then echo "FAIL: no JS bundle in base/assets"; FAIL=1; else
  # Never pipe into grep -q or head: they close the pipe early, and with pipefail that shows up as a false
  # failure (this failed runs 1 and 2 of the workflow). Use files or here-strings instead.
  TMP="$(mktemp -d)"
  unzip -p "$AAB" "$JS" > "$TMP/js.bin"
  SIZE="$(wc -c < "$TMP/js.bin")"
  MAGIC="$(od -An -tx1 -N4 "$TMP/js.bin" | tr -d " \n")"
  echo "bundle:      $JS ($SIZE bytes), first bytes $MAGIC"
  [ "$MAGIC" = "c61fbc03" ] || { echo "FAIL: not Hermes bytecode (expected c61fbc03)"; FAIL=1; }
  [ "$SIZE" -gt 500000 ] || { echo "FAIL: JS bundle is suspiciously small"; FAIL=1; }
  if grep -aq "DEV MOCK" "$TMP/js.bin"; then echo "FAIL: dev mock text found in the bundle"; FAIL=1; else echo "dev mock:    absent"; fi
  if grep -aqF "$WANT_GCLIENT" "$TMP/js.bin"; then echo "google sign in: web client ID is in the bundle"; else echo "FAIL: Google web client ID not found in the bundle"; FAIL=1; fi
  if grep -aq "cramjam-server.vercel.app" "$TMP/js.bin"; then echo "server base: present"; else echo "FAIL: SERVER_BASE not found in bundle"; FAIL=1; fi
  if grep -aq "ExpoAudio" "$TMP/js.bin"; then echo "expo-audio:  in the bundle"; else echo "FAIL: expo-audio is not in the bundle"; FAIL=1; fi
  # The allowance numbers the copy states must match the constants in src/core/counter.ts.
  REPO="$(cd "$(dirname "$0")/.." && pwd)"
  num() { sed -n "s/^export const $1 = \([0-9][0-9]*\);.*/\1/p" "$REPO/src/core/counter.ts"; }
  word() { case "$1" in 1) echo one;; 2) echo two;; 3) echo three;; 4) echo four;; 5) echo five;; 6) echo six;; 7) echo seven;; 8) echo eight;; 9) echo nine;; 10) echo ten;; *) echo "$1";; esac; }
  BW="$(word "$(num FREE_BUILDS_PER_MONTH)")"; MW="$(word "$(num FREE_MOCKS_PER_MONTH)")"; CW="$(word "$(num FREE_COURSES)")"
  PHRASE="You get $BW free Study Builds, $CW free courses and $MW free mock exams every month"
  if grep -aqF "$PHRASE" "$TMP/js.bin"; then echo "allowance copy: matches constants (builds $BW, mocks $MW, courses $CW)"; else echo "FAIL: allowance copy in the bundle does not match counter.ts ($PHRASE)"; FAIL=1; fi
  # The store products the paywall sells must be in the shipped bundle, and Play Billing must be allowed.
  for SKU in com.gatheringmoss.cramjam.monthly com.gatheringmoss.cramjam.annual com.gatheringmoss.cramjam.boost10; do
    if grep -aqF "$SKU" "$TMP/js.bin"; then echo "product id:  $SKU present"; else echo "FAIL: product id $SKU is not in the bundle"; FAIL=1; fi
  done
  # Prices come from the store only. No price may be typed into the app: no currency amount, no amount per period, and
  # none of the three plan amounts in any common form.
  PRICE_FAIL=0
  for PAT in '[$€£][ ]?[0-9]+[.,][0-9]{2}' '[0-9]+[.,][0-9]{2}[ ]?(/|per )[ ]?(mo|month|yr|year)' '(^|[^0-9.])(4[.,]99|29[.,]99|1[.,]99)([^0-9]|$)'; do
    if grep -aqE "$PAT" "$TMP/js.bin"; then echo "FAIL: a hard coded price matching $PAT is in the bundle"; FAIL=1; PRICE_FAIL=1; fi
  done
  if [ "$PRICE_FAIL" = 0 ]; then echo "prices:      no hard coded price strings found"; else echo "prices:      FAILED, see above"; fi
  if grep -aqF "/v1/entitlement" "$TMP/js.bin"; then echo "receipt check: /v1/entitlement call is in the bundle"; else echo "FAIL: receipt check call is not in the bundle"; FAIL=1; fi
  rm -rf "$TMP"
fi
BILLING_MANIFEST="$(bt dump manifest --bundle "$AAB" 2>/dev/null || true)"
if grep -qx "com.android.vending.BILLING" <<< "$(printf '%s\n' "$BILLING_MANIFEST" | python3 "$(dirname "$0")/permission_extract.py")"; then echo "billing:     com.android.vending.BILLING present"; else echo "FAIL: com.android.vending.BILLING is missing"; FAIL=1; fi

echo "== signing"
VOUT="$(jarsigner -verify "$AAB" 2>&1 || true)"
printf '%s\n' "$VOUT" | sed -n '1,3p'
if grep -q "jar verified" <<< "$VOUT"; then echo "signature:   verified"; else echo "FAIL: signature did not verify"; FAIL=1; fi
CERT="$(keytool -printcert -jarfile "$AAB" 2>/dev/null || true)"
printf '%s\n' "$CERT" | grep -E "Owner:|SHA1:|SHA256:|Valid from:" | sed -n '1,4p' || true
if grep -q "Android Debug" <<< "$CERT"; then echo "FAIL: signed with the debug key"; FAIL=1; fi

[ "$FAIL" = 0 ] && echo "AAB CHECK: PASS" || { echo "AAB CHECK: FAIL"; exit 1; }
