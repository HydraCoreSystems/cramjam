# Build 7 report (1.0.0 (7), com.gatheringmoss.cramjam)

TestFlight only. The App Store review submission and version 1.0 were not touched by this build.

## Change (one fix)

* src/services/intake.ts, `fromFile`: the picker type list is now the exported `FILE_PICKER_TYPES`, which adds
  `application/msword` and `application/vnd.openxmlformats-officedocument.wordprocessingml.document`. The `application/*`
  entry stays, but it resolves to nothing in expo-document-picker's iOS code, which is why Word files were grayed out.
* Word files are routed by mime type as well as by file name: the docx mime type or a `.docx` name goes to the docx reader,
  the legacy `application/msword` mime type or a `.doc` name gets the existing "needs a reader" message.
* src/core/docx.ts was not changed.
* Regression tests in src/services/intake.test.ts: the picker type list contains both Word mime types, and a Word file with
  no `.docx` ending is read by its mime type.
* app.json ios.buildNumber 6 to 7.

Commit 515f5db on branch claude/magical-noether-bk6mw3 (not merged to main, no PR).

## Tests and typecheck

* `npx tsc --noEmit`: clean, exit 0.
* `npx vitest run`: 4 files, 94 tests, all passed (92 before, plus 2 new).

## Build

Workflow: iOS Build and Upload, run 47099525573, ref claude/magical-noether-bk6mw3 at 515f5db, build_number=7, upload=true.
Every step succeeded. altool: "UPLOAD SUCCEEDED with no errors", Delivery UUID b936fc27-77a4-4a11-b1ee-9ab282631993.

## Binary gate (build 7), copied from the job log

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

* Build 7: id b936fc27-77a4-4a11-b1ee-9ab282631993, processingState VALID, expired false, usesNonExemptEncryption false (same
  answer as build 6, set by the asc "testflight" action, run 47102235051), uploaded 2026-12-03T04:04:23-08:00.
* TestFlight: internal group "CramJam Test" has all builds access, so build 7 is available to Crystal.
* Only the asc "testflight" action was run. Version 1.0 was read only: it showed WAITING_FOR_REVIEW with build 6 attached,
  and was not changed. No submission, subscription, price or in app purchase record was touched.

## Not done

* Device acceptance. The only proof is Crystal opening the picker on her phone on TestFlight build 7 and seeing her syllabus
  bright and selectable. Until she confirms that, the fix is not proven.
