# Solfeggio Studio 0.6.0

[**Launch Studio**](https://ekim-pl.github.io/solfeggio-studio/app/) · [Project overview](https://ekim-pl.github.io/solfeggio-studio/)

Mix nine tones in your browser and export a WAV or MP3. Use the project editor to add a weather bed, program drum patterns or automate a scene. Connect an M-VAVE FM-1 over USB MIDI to move a project to the instrument and check where its audio is playing.

**Start here** · [First loop](#make-a-loop) · [Offline setup](#use-studio-offline) · [Projects and USB MIDI](docs/sol-1.md) · [SOL-1 firmware](https://github.com/ekim-pl/solfeggio-fm1)

The browser edition runs entirely on your device. It stores presets locally, writes WAV directly and loads the MP3 encoder on demand. No account or installation is required.

For a REST API or native FFmpeg encoding, run the server edition in one Docker container. Both editions share the same mixer and JSON presets.

![Solfeggio Studio showing the waveform, frequency mixer, pitch controls and export settings](docs/images/studio.png)

## Use Studio offline

Open [Studio](https://ekim-pl.github.io/solfeggio-studio/app/) online and choose **Install app** or bookmark the app URL. Open the installed app while connected and wait for **Mixer and WAV ready offline**. For MP3, choose **Save MP3 offline (~35 MB)** and wait for **Ready offline · WAV and MP3**. See the [offline guide](docs/guide.md#install-and-use-offline).

## Run the server edition locally

From the repository root, start the application with Docker Compose v2.

```sh
docker compose up --build --detach --wait
```

Open **[http://localhost:8080](http://localhost:8080)**. Start with low preview volume and press **Play**. The first build needs internet access to fetch dependencies. The built container can run offline.

To stop the application, run `docker compose down`. To start it again without rebuilding, run `docker compose up -d`.

## Make a loop

1. Choose **Solo** for one frequency or **Mix** to select several. The channel sliders set the levels in both the preview and the file.
2. In **Pitch modulation**, use **Shared** for common settings or select a frequency to adjust it independently. Keep the same seed, duration and modulation settings to reproduce a pattern.
3. Choose a loop length and format, then select **Download**. For precise looping in an editor, choose WAV. Some players insert gaps when repeating MP3 files.
4. Open **Presets** to save the settings. Export a JSON backup before changing browsers, switching between local and hosted addresses, or clearing site data.

| Setting | Available values |
| --- | --- |
| Frequency (Hz) | 174, 285, 396, 417, 528, 639, 741, 852, 963 |
| Loop length | 10 seconds, 30 seconds, 1 minute or 5 minutes |
| Modulation | Off or ±0.1–10 Hz, four rates, seeds 1–9999 |
| MP3 | 128, 192 or 320 kbps |
| WAV | 16-bit PCM |
| Export sample rate | 48 kHz, mono (v1) or stereo (v2) |

## Cosmic tuning and preset banks

[Ten Studio presets](examples/Cosmic.bank.json) · [SOL-1 bank](examples/Cosmic.solbank) · [Neptune 528 preset](examples/Neptune-528.json)

In **Frequencies → All layers**, choose Solfeggio, Cosmic, Hybrid or Harmonic.
Changing this selector resets the pitch offsets and timbres on all nine tiles.
In **Layer tuning**, set a source per active tile, shift up to two octaves,
trim by ±1 or ±5 cents and choose Sine or Warm. Pan is in Stereo effects.
Tuned mixes use the stereo renderer even with effects off.

Cosmic uses 20 nominal pitches from [Hans Cousto's tables](https://planetware.de/octave/The_CoOc_Tuning.pdf).
Hybrid pairs a Solfeggio tone with the nearest octave of a fork. Harmonic
chooses the closest third, fourth, fifth or sixth in cents, leaving both
frequencies intact. Each pair shares one level and pan. **Neptune 528**
loads six fixed layers at 52.86, 105.72, 211.44, 422.88, 528 and 852 Hz.

Open **Presets → Import file** to load a single JSON preset or merge a bank.
Duplicate bank entries receive numbered names. An individual preset asks
before replacement. Use the download icon on a row for a single preset.
Tick rows for a subset or leave them unchecked to export the entire list.

- **Studio bank · JSON** keeps names, inactive layers, dial positions and export settings for up to 512 presets.
- **SOL-1 · .solbank** holds 32 user slots. Names U01–U32 reserve their original positions. Remaining presets fill the first free slots in list order. The first exported scene becomes the startup slot. The instrument stores effective settings. Studio reconstructs a Mix with numbered names when importing.

Importing into Presets only changes this browser's library. To replace the
device bank, first back it up via Studio Link, stop playback, choose Restore
bank and confirm on the FM-1 with SEL followed by SAVE. This replaces all
32 slots, including unused ones. For one preset, load it in Studio, send
the scene into RAM and save to one user slot instead. Tuned scenes require
updated SOL-1 firmware. Existing Solfeggio scenes keep their original format.

<a id="composer-053"></a>

## Composer 0.6.0

Open **SOL-1 · Composer → Projects · SLP1**. Choose **Compose from mixer** to bring your selected tones, tunings and effects into a new project with a starter beat. **Open Composer demo** loads 396 and 528 Hz at 80 BPM. Choose **Play mix**, edit the drum grid and play the on-screen keys or type the letters shown on them. No MIDI connection is required.

Program each of the nine tone tracks with its own length, division, gate and direction. **Overdub** records chords and solo lines into the selected pattern. Set the quantize grid, finish the take and use **Undo take** to retry. Arrange A–D in a chain of up to 16 parts and render the mix to WAV.

Choose **Open Nine Six** for the [120 BPM backing project](public/Nine-Six-120.slp). On a physical FM-1 running SOL-1 0.6.0, nine fixed tones and six drum tracks played with four live notes for [30 minutes in Drone without effects](https://github.com/ekim-pl/solfeggio-fm1/blob/v0.6.0/docs/validation.md#full-load-on-the-physical-fm-1). The keyboard track is free for your solo.

Choose **Open Nine Solo** for the [three-drum version](public/Nine-Solo-120.slp) with kick, snare and hi-hat. Both projects and the 80 BPM Composer demo work offline in the PWA.

The [Composer guide](docs/sol-1.md#composer-060) covers project exchange, solo and mute, keyboard controls and WAV export.

## Stereo and projects

Enable **Stereo effects** to place each tone in the mix, move it over time and add noise, delay or reverb. The browser and server use the same bundled WebAssembly engine for stereo loops. A checkout of the private Core repository is only needed to rebuild that module.

Open **SOL-1 → Projects · SLP1 → Open example** to explore the project editor without connecting an instrument. The project has its own mix and WAV renderer.

In **Editor → Keys**, choose **COS-20** to play the 20 Cosmic Octave pitches in ascending order from F3. **HYB-9** and **HAR-9** pair SOL-9 with the Hybrid or Harmonic tuning of each layer. **HYB-6** and **HAR-6** follow SOL-6. Set **Key index** (0–26) and **Octave** (−1 to +1), then use **Preview key** to hear the indicated frequencies. Index 18 is B4. The scale is stored in the SLP1 project. For SOL-1 0.4.0 and older, select SOL-9 or SOL-6 before sending the project.

For a hardware session, see the [connection and backup guide](docs/sol-1.md).

## Monitor SOL-1 on the FM-1

On firmware **0.6.0**, tap **GLO** to allow Studio Link. In a Web MIDI browser choose **SOL-1 → Connect** and grant SysEx access. With Live Sync off, select **FM-1 output → Refresh status**. The snapshot reports playback, the local or Bluetooth route, connection status, auto-connect, VIEW and DASH.

For Bluetooth headphones or a speaker, stop playback, lower MASTER and hold **GLO** on the instrument for 0.6 seconds. Turn **K2** right to scan, turn **SELECT** to browse, then press **SEL** to pair. The FM-1 sends the audio directly to the speaker. Studio reads status over USB and leaves pairing on the panel. [Read the full connection guide](docs/sol-1.md#check-the-fm-1-audio-output).

## Documentation

- [User guide](docs/guide.md) covers preview controls, per-tone settings, presets and troubleshooting.
- [HTTP API](docs/api.md) includes runnable curl examples and validation rules.
- [Architecture](docs/architecture.md) explains the shared TypeScript mixer, loop boundaries and MP3 timing tests.
- [Deployment](docs/deployment.md) covers Docker configuration, memory, HTTPS and operating limits.
- [Development and testing](CONTRIBUTING.md) covers native setup, test commands and CI.

## Run from source

Use Node.js 24, npm, FFmpeg with `libmp3lame` and ffprobe. The Docker setup above already includes the runtime tools.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Its development server also handles API calls. For a production build, run `npm run build` followed by `npm start`.

## Licensing

The project source is released under the [MIT License](LICENSE). Vite generates notices for bundled frontend dependencies in `dist/client/third-party-licenses.md` during the production build.

The browser edition uses the MIT-licensed ffmpeg.wasm wrapper and the unmodified single-threaded `@ffmpeg/core` 0.13.0 package ([GPL-2.0-or-later](docs/GPL-2.0.txt)). See the [upstream source and build scripts](https://github.com/ffmpegwasm/ffmpeg.wasm) and [browser dependency notices](https://ekim-pl.github.io/solfeggio-studio/app/third-party-licenses.md).
