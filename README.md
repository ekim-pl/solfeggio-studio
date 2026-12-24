# Solfeggio Studio

[Try the interactive frequency preview](https://ekim-pl.github.io/solfeggio-studio/)

Mix up to nine sine tones in your browser, preview a repeating loop, and download it as MP3 or WAV. Each tone can stay at a fixed frequency or follow its own repeatable pitch modulation pattern.

Solfeggio Studio runs in one Docker container. The browser handles live playback and stores presets locally. The Node.js server renders exports with FFmpeg. No account, external API, database or cloud provider is required.

![Solfeggio Studio showing the waveform, frequency mixer, pitch controls and export settings](docs/images/studio.png)

## Run locally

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

## Stereo and SOL-1 Studio Link (development)

The full app works without hardware or MIDI. Space adds per-tone pan, motion,
noise, delay and reverb. The [four motion modes](docs/guide.md#motion-modes-and-the-fm-1) require matching SOL-1 firmware for hardware transfer. Stereo presets use JSON v2. Live preview and the
export server use the same local WebAssembly renderer from solfeggio-core.
Changing a stereo mix restarts the preview. Seeking remains available for
the original v1 player. Session duration and fade are FM-1 transport settings.
They do not change the length of an exported loop. To refresh the module,
build it with `make -C ../solfeggio-core parity` then run
`node scripts/update-core.mjs` and `npm test`.

On HTTPS or localhost in a Web MIDI browser, connect one SOL-1 FM-1 by USB.
Press GLO on the FM-1 to enable Link. Choose SOL-1 → Connect to request SysEx
access. The handshake reads the device version without replacing your mix.

- Read from FM-1 replaces your current mix. Save your changes first. Send
  replaces the device's RAM scene. Save on the stopped FM-1 to keep it.
- With v2, read or send once to choose a starting mix, then optionally enable
  Live Sync. It continues when the dialog closes. Reopen SOL-1 to disconnect.
  A conflict stops sync. Save your edits, reconnect and choose the direction.
  In browsers with Web Locks, tabs in the same profile at the same origin
  queue their MIDI requests so only one waits for a reply at a time. This
  does not coordinate different origins, other applications or profiles.
  Use a single editor when Web Locks are unavailable.
  Turn Link off with GLO when finished. Older v1 devices allow manual base
  scene transfer only. Solo becomes a single active layer at 100%. Use JSON
  to retain preset names, disabled controls and local export settings.
- With Live Sync off, Backup bank downloads all 32 user slots to a .solbank
  file. Restore bank stages the complete bank with playback stopped. Within
  20 seconds use SEL then SAVE on the FM-1 to replace all slots, or HOME to
  cancel. The current RAM mix stays active. Load a restored slot with PRESET
  and SEL. Bank files exclude device preferences and Studio presets.
- Download diagnostics requests one read-only JSON report with Live Sync off.
  This optional v2 extension needs SOL-1 build 92F1CF3D or compatible firmware
  implementing solfeggio-core 16f6a16 INFO schema 1. Older devices can time out.
  Reports contain build and flash type, playback counters and USB statistics.
  No device serial, scene, bank or preference contents are included. A target
  report may come from an emulator. Label the test setup separately.
- Download session report saves one PLAY interval. Use build F55E9A03
  or a compatible build with the optional v2 RUN command (schema 1).
  Turn off Live Sync after the trial, keep Link enabled and download before
  the next PLAY. A snapshot taken during playback has `playing: true`.
  The JSON records active frames, block counts for layer and USB capture
  activity, per-effect peak times and error deltas. A recent scene request
  covers up to 172 blocks. This measures traffic, without identifying a client.
  Downloading either report is read-only. Neither requires sending a mix.

The landing page has no hardware panel. Run `npm test` then
`npm run test:link` with Playwright Chromium installed to exercise
both protocol versions, Live Sync, backup, restore and conflicting edits in two Studio instances with simulated ports.
