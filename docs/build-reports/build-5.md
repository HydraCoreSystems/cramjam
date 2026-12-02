# Build 5 report (1.0.0 (5), com.gatheringmoss.cramjam)

Workflow: iOS Build and Upload, run 46897330241, branch claude/dazzling-brown-dlvke9, build_number=5, upload=true. Workflow file unchanged. Xcode 27.2, npm ci from the lockfile.

## Captured exception text

NOT CAPTURED. This was prepared from a Linux container with no iPhone, simulator or device console, so the
uncaught exception name and reason were never read from a device. What is on file instead:

* TestFlight log for build 4: uncaught Objective C exception inside a React Native TurboModule void method
  invocation (RCTTurboModule.mm lines 544 and 547), about 0.2 s after launch.
* `npx tsc --noEmit` on main at 3e76e28 (build 4):

```
src/state/AppProvider.tsx(15,9): error TS2552: Cannot find name 'appStorage'. Did you mean 'AppStore'?
src/state/AppProvider.tsx(17,28): error TS2552: Cannot find name 'appStorage'. Did you mean 'AppStore'?
src/state/AppProvider.tsx(17,68): error TS2552: Cannot find name 'appStorage'. Did you mean 'AppStore'?
```

## Root cause (inferred, not device confirmed)

Commit 3e76e28 (remove the dev mock) deleted `import { appStorage } from "../lib/storage"` from AppProvider.tsx,
but realDeps() still uses appStorage. Metro does not typecheck and the workflow has no typecheck step, so build 4
shipped an unbound identifier. The first render of AppProvider (useMemo -> realDeps) throws a ReferenceError. In a
release build an uncaught JS error is reported through the ExceptionsManager TurboModule, whose reportException is a
void method, and that raises the native exception seen at RCTTurboModule.mm 544/547. This explains the "void method"
and "0.2 s after launch" facts. It is NOT any of the suspected native modules (SecureStore, sqlite, notifications, iap).
Build 4 is the first build without the mock short circuit, which is why earlier builds did not show it.

## Fix

* Restored the appStorage import (root cause).
* Fail soft: storage.get/getString, keychain.get and AppStore.init reads fall back to empty or signed out;
  notification handler install is try/caught; AppProvider startup (init, IAP listener, Pro refresh) is try/caught;
  root layout exports an expo-router ErrorBoundary so a render error shows a retry screen.
* Test added: init with every storage, keychain and sign in read throwing leaves a ready, signed out, empty app.
* tsc clean, 83 vitest tests pass.

## Not done

* Cold start repro on a device (fresh install and build 2 era data). Neither case was run.
* Recommendation: add `npm run typecheck` to the build workflow. Not changed here because the workflow was to stay unchanged.

## Binary gate (build 5), copied from the job log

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

Upload: altool "UPLOAD SUCCEEDED with no errors".
