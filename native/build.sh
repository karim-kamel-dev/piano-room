#!/usr/bin/env bash
# Builds the signed trial APK. Needs Android Build Tools 34, the platform android.jar, a JDK to run
# the tools, and a keystore. Everything the app ships is inside the APK: no network at runtime.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
BT=${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to Android Build Tools 34}
JAR=${ANDROID_JAR:?Set ANDROID_JAR to the platform android.jar}
KEY=${KEYSTORE_PATH:?Set KEYSTORE_PATH outside the project}
OUT=${1:-$ROOT/build/Piano-Room-trial.apk}
TEMP=$(mktemp -d); trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP"/{cls,dex,assets} "$(dirname "$OUT")"

fetch_aar() {
  local path=$1 hash=$2 target=$3
  curl --fail --silent --show-error --location --max-time 40 "https://dl.google.com/dl/android/maven2/$path" -o "$target"
  printf '%s  %s\n' "$hash" "$target" | sha256sum -c -
}
fetch_aar androidx/webkit/webkit/1.11.0/webkit-1.11.0.aar 4801af58afed7f7f88f5a0216d3f8cafb00473475eba44974e48f957179dd110 "$TEMP/webkit.aar"
fetch_aar androidx/core/core/1.1.0/core-1.1.0.aar 76c7cfbe596fe3c09a6983bf1c89e889299c08ac9a3b52ce5182a088d056647e "$TEMP/core.aar"
unzip -p "$TEMP/webkit.aar" classes.jar > "$TEMP/webkit.jar"
unzip -p "$TEMP/core.aar" classes.jar > "$TEMP/core.jar"
# WebKit's only reference to AndroidX Core is Pair, which calls ObjectsCompat.
(cd "$TEMP" && unzip -oq core.jar androidx/core/util/Pair.class androidx/core/util/ObjectsCompat.class \
  && zip -q core-pair.jar androidx/core/util/Pair.class androidx/core/util/ObjectsCompat.class)
DEPS="$TEMP/webkit.jar:$TEMP/core-pair.jar"

cp "$ROOT/build/index.html" "$TEMP/assets/index.html"
cp -R "$ROOT/build/packs" "$TEMP/assets/packs"

"$BT/aapt2" compile --dir "$ROOT/native/res" -o "$TEMP/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest "${MANIFEST_PATH:-$ROOT/native/AndroidManifest.xml}" \
  -A "$TEMP/assets" -o "$TEMP/assets.apk" "$TEMP/res.zip"
if command -v javac >/dev/null; then
  javac --release 8 -classpath "$JAR:$DEPS" -d "$TEMP/cls" "$ROOT/native/src/dev/karim/pianotrial/MainActivity.java"
else
  java -jar "${ECJ_JAR:?Install javac or set ECJ_JAR}" -source 8 -target 8 -bootclasspath "$JAR" \
    -classpath "$DEPS" -proc:none -d "$TEMP/cls" "$ROOT/native/src/dev/karim/pianotrial/MainActivity.java"
fi
(cd "$TEMP/cls" && zip -q -r "$TEMP/classes.jar" .)
"$BT/d8" --release --min-api 29 --lib "$JAR" --output "$TEMP/dex" "$TEMP/classes.jar" "$TEMP/webkit.jar" "$TEMP/core-pair.jar"
(cd "$TEMP/dex" && zip -q -0 "$TEMP/assets.apk" classes.dex)
"$BT/zipalign" -f 4 "$TEMP/assets.apk" "$TEMP/aligned.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias "${KEY_ALIAS:-piano}" --ks-pass env:KEYSTORE_PASSWORD \
  --key-pass env:KEY_PASSWORD --out "$OUT" "$TEMP/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$OUT"
if "$BT/aapt2" dump permissions "$OUT" | grep -q android.permission; then
  echo 'Unexpected permission declared'; exit 1
fi
echo "APK: $OUT"
ls -lh "$OUT"
