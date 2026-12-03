# Build 6 report (1.0.0 (6), com.gatheringmoss.cramjam)

TestFlight only. Not submitted for review. Version 1.0 and its attached build 5 were not changed.

## Merge

* Merged claude/intelligent-carson-wr38fo (5fe16c1, "Read Word .docx syllabi on device via jszip"; report in
  docs/build-reports/docx-intake.md) into main. The branch was one commit on top of main 26e589f, so there were no conflicts.
* Merged through [PR #3](https://github.com/HydraCoreSystems/cramjam/pull/3) (merge commit cb6f067), which also carries the
  app.json bump of ios.buildNumber from 5 to 6 (version stays 1.0.0).

## Tests and typecheck (on the merged tree, before building)

* `npx tsc --noEmit`: clean, exit 0.
* `npx vitest run`: 4 files, 92 tests, all passed.

## Build

Workflow: iOS Build and Upload, run 47014053113, ref main at cb6f067, build_number=6, upload=true. Workflow file unchanged.
Xcode 27.2, npm ci from the lockfile, CFBundleVersion set to 6. Run concluded success. altool: "UPLOAD SUCCEEDED with no errors",
Delivery UUID ea8ba03f-c2e1-458b-a8d0-d1ce61119d97.

## Binary gate (build 6), copied from the job log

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

Import counts are identical to build 5 (8849 imports checked, 0 unresolved). The artifact zip could not be downloaded from
the build container, so the report text above was taken from the job log, as for build 5.

## App Store Connect record (app 6832270240)

* Build 6: id ea8ba03f-c2e1-458b-a8d0-d1ce61119d97, processingState VALID, expired false, uploaded 2026-12-02T18:08:08-08:00.
* Export compliance was unanswered after processing. The asc workflow "testflight" action set usesNonExemptEncryption false on
  build 6, the same answer as build 5 (run 47018139135). Only the build 6 record was changed.
* TestFlight: internal group "CramJam Test" (all builds access, 1 tester) lists builds [1, 2, 3, 4, 5, 6], so Crystal can install build 6.
* Store version 1.0: WAITING_FOR_REVIEW, build 5 attached, unchanged. Review submission 07da6b74 unchanged. Subscription and
  in app purchase records were not touched (only the asc "status" and "testflight" actions were run).

## Not done

* Device test of .docx import on the TestFlight build. That is for Crystal's install.
