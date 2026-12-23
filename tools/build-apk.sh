#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
APK="android/app/build/outputs/apk/debug/app-debug.apk"

echo "1/5 Running unit tests (Vitest)"
npm test

echo "2/5 Building production web bundle + ONNX worker"
npm run build

echo "3/5 Syncing web bundle into Android assets"
npx cap copy android

echo "4/5 Compiling Android APK (Gradle)"
rm -f "$APK"
(cd android && ./gradlew assembleDebug)
[ -f "$APK" ] || { echo "FAIL: gradle produced no APK"; exit 1; }

echo "5/5 Verifying APK payload & zero leaked secrets"
fail=0
diff -q <(unzip -p "$APK" "assets/public/index.html") "dist/index.html" >/dev/null || { echo "FAIL: stale index.html"; fail=1; }
diff -q <(unzip -p "$APK" "assets/public/models/yolo26n_640.onnx") "dist/models/yolo26n_640.onnx" >/dev/null || { echo "FAIL: missing yolo26n_640.onnx"; fail=1; }

leaked=$(unzip -p "$APK" "assets/public/assets/"*.js 2>/dev/null | grep -cE 'AIzaSy[A-Za-z0-9_-]{30}|sk-proj-[A-Za-z0-9]{20}' || true)
[ "$leaked" = "0" ] || { echo "FAIL: API key found in APK JS"; fail=1; }

[ "$fail" = "0" ] || exit 1
SIZE_MB=$(python3 -c "import os; print(f'{os.path.getsize(\"$APK\")/1048576:.2f}')")
echo "APK VERIFIED OK: $SIZE_MB MB -> $ROOT/$APK"
