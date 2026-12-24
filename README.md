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
| Export sample rate | 48 kHz, mono |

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

## Optional SOL-1 Studio Link (development)

The full app works without MIDI. For manual transfer with the SOL-1 prototype,
use HTTPS or localhost and a browser with Web MIDI SysEx. Connect one FM-1
running SOL-1, press GLO on the device to enable Link, then choose SOL-1 →
Connect. Only Connect requests MIDI permission. The initial handshake reads
the device state without changing the open mix. Closing the dialog disconnects.

- Read from FM-1 replaces your current mix. Save unsaved work first.
- Send to FM-1 replaces the device's current RAM scene. To keep it, stop and
  press SAVE on the FM-1. Turn Link off with GLO when finished.
- Transfers carry active layers, levels, effective pitch controls and duration.
  Solo becomes one active layer at 100%. Disabled depth dials, preset names
  and export options are not part of this protocol. Use JSON for full backups.

This prototype uses protocol 1 and manual transfer only. The standalone landing
page has no hardware panel. Run `npm test` and then `node scripts/link-smoke.mjs`
with Playwright Chromium installed to test without a device.
