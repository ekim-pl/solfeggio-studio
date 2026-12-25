# Solfeggio Studio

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

## Stereo and projects

Enable **Stereo effects** to place each tone in the mix, move it over time and add noise, delay or reverb. The browser and server use the same bundled WebAssembly engine for stereo loops. A checkout of the private Core repository is only needed to rebuild that module.

Open **SOL-1 → Projects · SLP1 → Open example** to explore the project editor without connecting an instrument. The project has its own mix and WAV renderer. For a hardware session, see the [connection and backup guide](docs/sol-1.md).

## Monitor SOL-1 on the FM-1

On firmware **0.3.4-dev**, tap **GLO** to allow Studio Link. In a Web MIDI browser choose **SOL-1 → Connect** and grant SysEx access. With Live Sync off, select **FM-1 output → Refresh status**. The snapshot reports playback, the local or Bluetooth route, connection status, auto-connect, VIEW and DASH.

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
