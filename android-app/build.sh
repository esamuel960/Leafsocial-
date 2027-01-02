#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
SDK_ROOT="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$SDK_ROOT/build-tools/35.0.0"
PLATFORM_JAR="$SDK_ROOT/platforms/android-35/android.jar"
OUT_DIR="$APP_DIR/build"
APK_OUT="${1:-$APP_DIR/../downloads/LeafSocial.apk}"
KEYSTORE="${LEAFSOCIAL_KEYSTORE:-$HOME/.android/leafsocial-release.jks}"
KEY_ALIAS="${LEAFSOCIAL_KEY_ALIAS:-leafsocial}"
PASS_FILE="$HOME/.android/leafsocial-keystore.pass"
if [ -n "${LEAFSOCIAL_STORE_PASS:-}" ]; then
  STORE_PASS="$LEAFSOCIAL_STORE_PASS"
elif [ -f "$PASS_FILE" ]; then
  STORE_PASS="$(cat "$PASS_FILE")"
else
  mkdir -p "$(dirname "$PASS_FILE")"
  STORE_PASS="$(openssl rand -hex 16)"
  printf '%s' "$STORE_PASS" > "$PASS_FILE"
  chmod 600 "$PASS_FILE"
fi

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/compiled_res" "$OUT_DIR/gen" "$OUT_DIR/classes" "$OUT_DIR/dex" "$(dirname "$APK_OUT")"

if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$(dirname "$KEYSTORE")"
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$STORE_PASS" -keypass "$STORE_PASS" \
    -dname "CN=LeafSocial, OU=Mobile, O=LeafSocial, L=Lagos, ST=LA, C=NG"
fi

echo "1) Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$APP_DIR/res" -o "$OUT_DIR/compiled_res/res.zip"

echo "2) Linking resources and generating R.java..."
"$BUILD_TOOLS/aapt2" link \
  -o "$OUT_DIR/unaligned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$APP_DIR/AndroidManifest.xml" \
  --java "$OUT_DIR/gen" \
  --auto-add-overlay \
  "$OUT_DIR/compiled_res/res.zip"

echo "3) Compiling Java sources..."
javac --release 11 -Xlint:deprecation \
  -cp "$PLATFORM_JAR" \
  -d "$OUT_DIR/classes" \
  $(find "$APP_DIR/src" "$OUT_DIR/gen" -name "*.java")

echo "4) Converting bytecode to DEX with d8..."
"$BUILD_TOOLS/d8" \
  --min-api 23 \
  --lib "$PLATFORM_JAR" \
  --output "$OUT_DIR/dex" \
  $(find "$OUT_DIR/classes" -name "*.class")

echo "5) Packaging classes.dex into APK..."
(cd "$OUT_DIR/dex" && zip -u -q "$OUT_DIR/unaligned.apk" classes.dex)

echo "6) Zipaligning APK..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT_DIR/unaligned.apk" "$OUT_DIR/aligned.apk"

echo "7) Signing APK (v1 + v2 + v3)..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$STORE_PASS" \
  --key-pass "pass:$STORE_PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$APK_OUT" \
  "$OUT_DIR/aligned.apk"

echo "8) Verifying APK signature..."
"$BUILD_TOOLS/apksigner" verify --verbose "$APK_OUT"
ls -lh "$APK_OUT"
sha256sum "$APK_OUT"
