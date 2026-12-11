#!/usr/bin/env python3
"""Reads a bundletool manifest dump on stdin and prints one requested permission name per line.

Only uses-permission style elements count as a request. A component guarded by a permission
(android:permission on a receiver, for example the profile installer's DUMP guard) is not the app
asking for that permission, so it is not printed here.
"""
import sys
import xml.etree.ElementTree as ET

ANDROID = "{http://schemas.android.com/apk/res/android}"
text = sys.stdin.read()
start = text.find("<manifest")
names = set()
try:
    root = ET.fromstring(text[start:] if start >= 0 else text)
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag in ("uses-permission", "uses-permission-sdk-23", "uses-permission-sdk-m"):
            n = el.attrib.get(ANDROID + "name") or el.attrib.get("name") or el.attrib.get("android:name")
            if n:
                names.add(n)
except ET.ParseError as e:
    sys.stderr.write("permission_extract: manifest is not valid XML: %s\n" % e)
    sys.exit(2)
ALLOWED = [
    "android.permission.ACCESS_NETWORK_STATE", "android.permission.CAMERA", "android.permission.INTERNET",
    "android.permission.POST_NOTIFICATIONS", "android.permission.RECEIVE_BOOT_COMPLETED", "android.permission.RECORD_AUDIO",
    "android.permission.VIBRATE", "android.permission.WAKE_LOCK", "com.android.vending.BILLING",
]
if len(sys.argv) >= 3 and sys.argv[1] == "--gate":
    # Every requested permission, in any namespace, must be on the list. One line per offender, exit 1 if any.
    allowed = set(ALLOWED) | {sys.argv[2] + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"}
    bad = [n for n in sorted(names) if n not in allowed]
    for n in bad:
        print("FAIL: requested permission %s is not on the allowed list" % n)
    sys.exit(1 if bad else 0)
for n in sorted(names):
    print(n)
