# Build 8 report (1.0.0 (8), com.gatheringmoss.cramjam)

TestFlight only. No review submission, store version, or product record was changed by this build.

## Base
Branch claude/clever-einstein-mt86b5 = PR 6's branch (claude/magical-noether-bk6mw3, 1824137) merged in. src/services/intake.ts
FILE_PICKER_TYPES contains both "application/msword" and "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
(verified in the source before building; covered by the regression test in src/services/intake.test.ts). PR 6 itself was not merged.

## Changes
1. Syllabus text is view only once it came from a file or photo (src/app/course.tsx, `syllabusTextLocked`). The box is not editable;
   the student can choose another file to replace it or tap CLEAR to start over / paste their own.
2. Course Name box is filled from the syllabus: the server's top-level courseName (or a "course" item), else a header guess
   (`guessCourseName`, now also reads lower-case codes and "BIO 201 ... Syllabus" lines). Still editable.
3. Weekly topics get a calendar date field (YYYY-MM-DD, validated like other dates, optional, no countdown); shown on the course page.
   Note: the date is only pre-filled if the /v1/syllabus server returns a date for topic items; otherwise the student types it.

## Tests and typecheck
* `npx tsc --noEmit`: clean, exit 0.
* `npx vitest run`: 4 files, 101 tests, all passed.

## Build
Workflow iOS Build and Upload, run 47108069883, ref claude/clever-einstein-mt86b5 at 60777660e85b, build_number=8, upload=true: success.
altool: UPLOAD SUCCEEDED with no errors, Delivery UUID a5968f83-4296-495f-b939-8da9a90a7efa.

## Binary gate (build 8), copied from the job log

```
Binary gate for CramJam.ipa
App: CramJam.app
SDK stubs: /Applications/Xcode_27.2.app/Contents/Developer/Platforms/iPhoneOS.platform/Developer/SDKs/iPhoneOS27.2.sdk (854855 exported symbols)
Mach-O binaries checked: 10

  CramJam: 3009 imports, 66 libraries loaded
  Frameworks/ExpoFileSystem.framework/ExpoFileSystem: 788 imports, 36 libraries loaded
  Frameworks/ExpoFont.framework/ExpoFont: 352 imports, 32 libraries loaded
  Frameworks/ExpoModulesCore.framework/ExpoModulesCore: 1862 imports, 41 libraries loaded
  Frameworks/ExpoModulesJSI.framework/ExpoModulesJSI: 499 imports, 14 libraries loaded
  Frameworks/ExpoModulesWorklets.framework/ExpoModulesWorklets: 133 imports, 29 libraries loaded
  Frameworks/ExpoPrint.framework/ExpoPrint: 315 imports, 30 libraries loaded
  Frameworks/React.framework/React: 1123 imports, 37 libraries loaded
  Frameworks/ReactNativeDependencies.framework/ReactNativeDependencies: 443 imports, 8 libraries loaded
  Frameworks/hermesvm.framework/hermesvm: 325 imports, 5 libraries loaded

Imports checked: 8849
Unresolved: 0

Named pairs:
  ExpoModulesCore -> _OBJC_CLASS_$_RCTStatusBarAppearance: resolved in Frameworks/React.framework/React
  ExpoFileSystem imports setProperty(_:encodingWith:) [crash symbol]: True
  ExpoModulesJSI exports it: True
  ExpoFileSystem -> ExpoModulesJSI imports resolved: 29

GATE: PASS
```

## App Store Connect record (app 6832270240)
```
Build 7: id b936fc27-77a4-4a11-b1ee-9ab282631993, processing VALID, usesNonExemptEncryption false, expired false, uploaded 2026-12-03T04:04:23-08:00
Build 8: id a5968f83-4296-495f-b939-8da9a90a7efa, processing VALID, usesNonExemptEncryption false, expired false, uploaded 2026-12-03T05:02:02-08:00
Export compliance on build 8: usesNonExemptEncryption false, the same answer as build 7
Group "CramJam Test" already has build 8 (all builds true)
Review submission 07da6b74-566d-41e0-bdd1-4a087a6e8bcb: state COMPLETE, submitted 2026-11-24T23:26:42.603Z, 5 items
Store version 1.0: id 1a8237bc-9f57-41dc-a245-b5553aabf4e4, state WAITING_FOR_REVIEW, attached build 7
TestFlight group "CramJam Test": internal, all builds true, 1 testers, builds [1, 2, 3, 4, 5, 6, 7]
```
Build 8: id a5968f83-4296-495f-b939-8da9a90a7efa, processing VALID, expired false, uploaded 2026-12-03T05:02:02-08:00. Export compliance
was unanswered after processing; the asc "testflight" action set usesNonExemptEncryption false (same answer as build 7). Group
"CramJam Test" has all-builds access, so build 8 is available to its tester (its explicit build list printed [1..7] and does not name 8).
