# Third-party material

## Piano samples — Salamander Grand Piano V3

Alexander Holm, released under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
Source: <https://archive.org/details/SalamanderGrandPianoV3> (Ogg Vorbis edition).

The app uses 30 root notes at 6 of the 16 recorded velocity layers, mono, trimmed to
6–10 seconds and re-encoded as Ogg Vorbis.

## Electric piano samples — jRhodes3c

Jeffrey Learman, released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Source: <https://github.com/sfzinstruments/jlearman.jRhodes3c> (1977 Rhodes Mark I Stage 73).

15 root notes at up to 5 velocity layers, looped samples extended to about 4 seconds,
mono, re-encoded as Ogg Vorbis.

## Bass, bass guitar and acoustic guitar — MuseScore_General

Presets "Acoustic Bass", "Fingered Bass" and "Steel String Guitar" from the
[MuseScore_General](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/) SoundFont,
released under the MIT licence. Each preset's samples were extracted with `tools/make_pack.py`,
trimmed, peak-normalised and re-encoded as Ogg Vorbis.

These three are single-velocity-layer banks: the app restores dynamics with level and a
velocity-driven low-pass rather than recorded layers.

## Typeface — IBM Plex Sans Arabic

SIL Open Font License 1.1, <https://github.com/IBM/plex>.

## AndroidX WebKit

Apache License 2.0. Used only at build time for `WebViewAssetLoader`; the app declares no
permissions and makes no network requests.
