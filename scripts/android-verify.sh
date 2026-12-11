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
# The microphone is now part of the app (lecture recording), so RECORD_AUDIO must be present. Nothing else may be added
# beyond the set every earlier build carried.
# Why each one stays: INTERNET and ACCESS_NETWORK_STATE reach the server; CAMERA photographs notes; RECORD_AUDIO records a
# lecture; POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED, VIBRATE and BIND_JOB_SERVICE belong to study reminders (reminders are
# rescheduled after a restart); WAKE_LOCK keeps a recording going with the screen off; READ_EXTERNAL_STORAGE is asked for by
# the photo picker's library permission call on older Android. Biometric, fingerprint, legacy write storage, launcher
# badge and DUMP were removed in versionCode 10 and now fail the check if they come back.
ALLOWED="ACCESS_NETWORK_STATE BIND_JOB_SERVICE CAMERA INTERNET POST_NOTIFICATIONS READ_EXTERNAL_STORAGE RECEIVE_BOOT_COMPLETED RECORD_AUDIO VIBRATE WAKE_LOCK"
if grep -qx "android.permission.RECORD_AUDIO" <<< "$REQUESTED"; then echo "microphone:  RECORD_AUDIO present"; else echo "FAIL: RECORD_AUDIO is missing (lecture recording needs it)"; FAIL=1; fi
for BAD in SYSTEM_ALERT_WINDOW MODIFY_AUDIO_SETTINGS FOREGROUND_SERVICE USE_BIOMETRIC USE_FINGERPRINT WRITE_EXTERNAL_STORAGE READ_APP_BADGE DUMP; do
  if grep -qx "android.permission.$BAD" <<< "$REQUESTED"; then echo "FAIL: $BAD is requested"; FAIL=1; fi
done
PERMS="$(printf '%s\n' "$REQUESTED" | grep '^android\.permission\.' | sed 's/android\.permission\.//' | sort -u)"
for P in $PERMS; do
  case " $ALLOWED " in *" $P "*) ;; *) echo "FAIL: permission $P is beyond the existing set plus microphone"; FAIL=1 ;; esac
done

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
  # Prices come from the store only. No price may be typed into the app.
  for PRICE in '$4.99' '$29.99' '$1.99' '4.99/' '29.99/'; do
    if grep -aqF "$PRICE" "$TMP/js.bin"; then echo "FAIL: a hard coded price ($PRICE) is in the bundle"; FAIL=1; fi
  done
  echo "prices:      no hard coded price strings found"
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
