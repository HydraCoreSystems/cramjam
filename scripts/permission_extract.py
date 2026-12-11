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
for n in sorted(names):
    print(n)
