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

echo "--- permissions"
bt dump manifest --bundle "$AAB" | grep -o 'android.permission[A-Za-z_.]*' | sort -u
if bt dump manifest --bundle "$AAB" | grep -q 'android.permission.RECORD_AUDIO'; then echo "FAIL: RECORD_AUDIO is present"; FAIL=1; fi

echo "--- production JS"
JS="$(unzip -Z1 "$AAB" | grep -E '^base/assets/(index\.android\.bundle|.*\.hbc)$' | head -n 1 || true)"
if [ -z "$JS" ]; then echo "FAIL: no JS bundle in base/assets"; FAIL=1; else
  SIZE="$(unzip -p "$AAB" "$JS" | wc -c)"
  MAGIC="$(unzip -p "$AAB" "$JS" | head -c 4 | xxd -p)"
  echo "bundle:      $JS ($SIZE bytes), first bytes $MAGIC"
  [ "$MAGIC" = "c61fbc03" ] || { echo "FAIL: not Hermes bytecode (expected c61fbc03)"; FAIL=1; }
  [ "$SIZE" -gt 500000 ] || { echo "FAIL: JS bundle is suspiciously small"; FAIL=1; }
  if unzip -p "$AAB" "$JS" | grep -aq "DEV MOCK"; then echo "FAIL: dev mock text found in the bundle"; FAIL=1; else echo "dev mock:    absent"; fi
  if unzip -p "$AAB" "$JS" | grep -aqF "$WANT_GCLIENT"; then echo "google sign in: web client ID is in the bundle"; else echo "FAIL: Google web client ID not found in the bundle"; FAIL=1; fi
  if unzip -p "$AAB" "$JS" | grep -aq "cramjam-server.vercel.app"; then echo "server base: present"; else echo "FAIL: SERVER_BASE not found in bundle"; FAIL=1; fi
fi

echo "--- signing"
VOUT="$(jarsigner -verify "$AAB" 2>&1 || true)"
echo "$VOUT" | head -n 3
echo "$VOUT" | grep -q "jar verified" || { echo "FAIL: signature did not verify"; FAIL=1; }
CERT="$(keytool -printcert -jarfile "$AAB" 2>/dev/null || true)"
echo "$CERT" | grep -E "Owner:|SHA256:|Valid from:" | head -n 3
echo "$CERT" | grep -q "Android Debug" && { echo "FAIL: signed with the debug key"; FAIL=1; }

[ "$FAIL" = 0 ] && echo "AAB CHECK: PASS" || { echo "AAB CHECK: FAIL"; exit 1; }
