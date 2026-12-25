# Architecture and audio pipeline

[Back to Solfeggio Studio](../README.md)

## Browser edition

The Pages build uses the same React interface, presets and AudioWorklet. [A worker](../web/render.worker.ts) runs the shared mixer in one-second blocks and writes mono or interleaved stereo PCM16 into a WAV buffer. It transfers ownership to the browser without copying the entire file. A five-minute WAV takes about 28.8 MB for mono and 57.6 MB for stereo.

The app shell includes the small SOL-1 renderer and example project. Only the MP3 encoder is deferred. Stereo preview and export instantiate the bundled module through [renderer.ts](../renderer.ts). Each stream has its own state. The browser worker and API share a 20 ms boundary blend for stereo loops. The [project editor](sol-1.md) uses a separate 44.1 kHz rendering path for SLP1 files.

For MP3, [the export module](../web/browserExport.ts) loads the single-threaded ffmpeg.wasm core from the same origin. It encodes the WAV into a seekable virtual file with a Xing header. Cancel and completion both release worker resources. The browser can cache the versioned assets. No mix settings or samples are sent to a server.

## Server edition

A single Node.js process serves the built React application and the Hono API from the same origin. Vite mounts the same API during development. Preview runs in the browser. Downloading a loop sends a description of the sound to the server, which renders it on demand.

```mermaid
flowchart LR
  UI[React controls] -->|Studio settings| Presets[(Browser storage)]
  Presets -->|Load| UI
  UI -->|Mix and duration| Preview[AudioWorklet]
  Preview --> Speakers
  UI -->|GET with render parameters| API[Hono and Zod]
  API --> PCM[TypeScript mono or WASM stereo]
  PCM -->|Float32 PCM| Encoder[FFmpeg]
  Encoder --> Temp[(Temporary MP3 or WAV)]
  Temp -->|Attachment| UI
```

| Module | Responsibility |
| --- | --- |
| [settings.ts](../settings.ts) | Frequency order, lengths, bitrates, amplitude and sample rate |
| [presets.ts](../presets.ts) | Zod schemas, default state and conversion from stored settings to a renderable mix |
| [mix.ts](../mix.ts) | Channel gains, per-tone pitch, sample generation and mix request serialization |
| [web/App.tsx](../web/App.tsx) | Mixer, modulation controls and downloads |
| [web/Player.tsx](../web/Player.tsx) and [web/preview.ts](../web/preview.ts) | AudioContext, preview gain, playhead and AudioWorklet processor |
| [web/Presets.tsx](../web/Presets.tsx) | Local storage and JSON import and export |
| [api/app.ts](../api/app.ts) and [api/server.ts](../api/server.ts) | HTTP routes, validation, FFmpeg lifecycle and static files |

## From a preset to audio

A version 1 preset holds a name and a complete editable `Studio` object. It preserves muted channels, channel ordering and the position of disabled depth sliders. The browser validates imported files against `presetSchema`.

`audioMix` maps the active tones to a fixed nine-element array. Each number is a percentage. Solo sets its one active channel to 100. Inactive channels receive zero. Disabled controls become zero depth, while enabled overrides take precedence over shared controls. A single full-level, fixed tone without stereo effects can use the shorter [loop endpoint](api.md).

The mono mixer skips silent channels. Each channel at 100% has a nominal peak amplitude of 0.125. When levels total more than 600%, proportional scaling keeps the sum of peak amplitudes at or below 0.75. This preserves relative levels without clipping. Preview volume is applied separately.

## Why the signal repeats

The mixer evaluates samples by frame index. Rendering a block after a seek gives the same samples as rendering from the beginning and keeping that block. At 48 kHz, a 30-second loop has 1,440,000 frames. A fixed 528 Hz tone completes 15,840 cycles in that interval. The next frame is the first frame of the next cycle, so the file needs no duplicate endpoint.

For modulation, each channel combines the selected seed with its base frequency to initialize a deterministic sequence. The mixer removes the mean offset and scales the sequence to the requested maximum deviation. Smooth interpolation connects the last offset back to the first. Integrating this curve gives the phase correction at any time. The zero mean makes the total phase correction over a loop zero, so both pitch and phase meet at the boundary.

The browser uses the audio device's sample rate. The AudioWorklet crossfades changes over approximately 20 ms and applies an end fade for a single preview pass. It never writes these transitions to exports. The canvas is a visual illustration of the selection.

## Encoding and verification

1. Hono validates [request parameters](api.md) before allocating one of two encoder slots.
2. Node renders blocks of up to 16,384 frames at 48 kHz and pipes mono or interleaved stereo float PCM to FFmpeg with backpressure.
3. FFmpeg encodes 16-bit PCM WAV or constant-bitrate MP3 using libmp3lame. Each task writes to a unique temporary directory.
4. The server waits for FFmpeg, reads the finished file, checks its size and removes the directory in a cleanup block. It returns the file as an attachment. The browser creates a temporary download URL and revokes it after use.

A seekable MP3 output lets FFmpeg finalize [Xing/LAME metadata](https://ffmpeg.org/ffmpeg-formats.html) including encoder delay. This matters when a decoder determines how many samples to keep. To compare file output with direct stdout, run `npm run check:mp3` with FFmpeg on the host.

The following reference run used FFmpeg 6.1.1 with silent 16-bit PCM, 48 kHz mono and 128 kbps MP3. Both results were decoded from files.

| Duration | Expected frames | File output | Piped output | Extra time when piped |
| ---: | ---: | ---: | ---: | ---: |
| 10 s | 480,000 | 480,000 | 481,536 | 32 ms |
| 30 s | 1,440,000 | 1,440,000 | 1,441,152 | 24 ms |
| 60 s | 2,880,000 | 2,880,000 | 2,881,152 | 24 ms |

This diagnostic measures duration only. The [audio tests](../tests/audio.test.mjs) also check frequency, amplitude, seam continuity, reproducibility, overrides and agreement between the preview mixer and decoded files. Playback software still determines whether MP3 repeats without a pause.

## Design choices

An early design considered pre-rendering nine tones at three lengths. At 128 kbps those 27 MP3 files would occupy about 14.4 MB plus headers. Per-channel levels, modulation and seeds make a full static catalog impractical. Rendering on demand keeps the application portable. HTTP caches may reuse completed responses for a day.

For substantially longer files, measure peak memory and encoder latency before increasing the limits. A queue and temporary object storage would allow jobs to outlive a browser session. The current service uses synchronous HTTP requests and needs neither component.
