# Piano Room

An offline instrument for Android: six sampled sounds played on wide keys, with ready chords for the
key and a take you can record and save as a WAV. No account, no network permission, no ads. Every
sample ships inside the APK.

<img width="390" height="866" alt="Piano Room on a phone: the six sounds across the top, the ready chords for C major, and one octave of wide keys" src="docs/screenshots/01-keys-six-sounds.png">

**Status: experimental, incomplete.** It is a trial build of a small instrument for a phone, not a
finished app. What works and what does not is written below instead of hidden.

## What it does

- **Six sounds from real recordings.** Grand is the Salamander Grand Piano (30 root notes, 6
  velocity layers). Dark is the same grand voiced dark: filtered, softer attack, more room. Electric
  is a 1977 Rhodes Mark I Stage 73 (15 roots, 5 velocity layers). Bass, bass guitar and acoustic
  guitar come from the MuseScore_General soundfont (one velocity layer each, with the dynamics
  rebuilt from level and a velocity-driven filter). Bass and bass guitar sound an octave below the
  keys.
- **One octave of wide keys.** Eight white keys on screen, C to C, each wide enough for a fingertip.
  Octave minus and plus move the range, so the same shape is the same phrase an octave higher.
- **Any key, major or minor.** Twelve keys and two modes; the ready chords follow the key and the
  keys are labelled with their note name.
- **Six ready chords for the key.** Each chord button plays a triad plus the octave of its root,
  struck as one, with a strum for the acoustic guitar and a bass voicing for the two bass sounds.
- **Touch plays dynamics.** Pressing near the top of a key is the softest strike, near the bottom
  edge the hardest. The touch control sets the curve.
- **Sustain.** A latch that holds the notes after you lift your finger.
- **Six controls** in a sheet over the keys: volume, tone (dark to bright), body, reverb amount, room
  size, touch sensitivity. Each sound keeps its own settings, and they survive a restart.
- **Record and save.** Record what you play, then save it as a stereo 16-bit WAV at the device
  sample rate into the phone's Downloads. No storage permission, no share sheet. Recording stops at
  three minutes.

## What it cannot do

- No MIDI or external keyboard input. It plays from the touch screen only.
- One take at a time, up to three minutes, and no editing of it afterwards: no trimming, no overdub,
  no multi-track.
- No metronome and no backing track.
- One octave on screen at a time, not a full keyboard.
- The interface is Arabic only.
- Nothing is uploaded or shared: the WAV goes to Downloads, and the app has no network permission.

## Install

Download `Piano-Room-trial.apk` from the latest release and open it from Downloads.
Android 10 or later. It installs beside other apps and needs no permissions.

## Build

The page is plain ES modules bundled into one HTML file by esbuild; the APK is a WebView shell.

```bash
npm ci
npm run build # build/index.html + build/packs
node test/browser.mjs # audio + record checks in headless Chrome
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
web/engine.js   sample bank, note voices, filters, reverb, limiter
web/app.js      keys, key and mode, ready chords, controls, recording, WAV writing
web/recorder.js AudioWorklet that captures the finished mix
web/packs/      sample bank + manifest per instrument
native/         WebView shell, MediaStore WAV bridge, APK build script
test/           headless Chrome checks
tools/          sample bank tools that build the packs from the source recordings
```

## Licence

MIT, see [LICENSE](LICENSE). The samples are third-party and keep their own licences, listed in
[THIRD-PARTY.md](THIRD-PARTY.md).
