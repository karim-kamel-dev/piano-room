# Piano Room

An offline touch piano for Android. Three sampled keyboards — grand, dark and electric piano —
played with ten fingers, with tone controls, and a take you can record and save as a WAV.

No account, no network permission, no ads. The whole instrument ships inside the APK.

## What it does

- **Three instruments from real recordings.** Grand is the Salamander Grand Piano (30 root notes,
  6 velocity layers). Dark is the same grand voiced dark: filtered, softer attack, more room.
  Electric is a 1977 Rhodes Mark I Stage 73 (15 roots, 5 velocity layers).
- **Touch plays dynamics.** Where you press the key decides how hard the note is: the top of a key
  is the softest strike, the bottom edge the hardest. The sensitivity control sets the curve.
- **Six controls**: volume, tone (dark ↔ bright), body, reverb amount, room size, touch sensitivity.
  Each instrument keeps its own settings, and they survive a restart.
- **Two octaves on screen** with octave shift, sustain latch, and glissando by dragging a finger
  across the keys.
- **Record and save.** Record what you play, then save it as a 44.1/48 kHz stereo 16-bit WAV into
  the phone's Downloads. No storage permission, no share sheet.

## Install

Download `Piano-Room-trial.apk` from the latest release and open it from Downloads.
Android 10 or later. It installs beside other apps and needs no permissions.

## Build

The page is plain ES modules bundled into one HTML file by esbuild; the APK is a WebView shell.

```bash
npm ci
npm run build                     # build/index.html + build/packs
node test/browser.mjs             # audio + record checks in headless Chrome
```

Then assemble the APK with Android Build Tools 34:

```bash
ANDROID_BUILD_TOOLS=$ANDROID_HOME/build-tools/34.0.0 \
ANDROID_JAR=$ANDROID_HOME/platforms/android-34/android.jar \
KEYSTORE_PATH=/path/to/keystore.p12 KEYSTORE_PASSWORD=... KEY_PASSWORD=... \
bash native/build.sh
```

`native/build.sh` refuses to finish if the APK declares any permission, and prints the signer
certificate so a build can be checked against the published one.

## Layout

```
web/engine.js     sample bank, note voices, filters, reverb, limiter
web/app.js        keyboard, controls, recording, WAV writing
web/recorder.js   AudioWorklet that captures the finished mix
web/packs/        sample bank + manifest per instrument
native/           WebView shell, MediaStore WAV bridge, APK build script
test/             headless Chrome checks
```

Samples and licences: see [THIRD-PARTY.md](THIRD-PARTY.md). Code: MIT.
