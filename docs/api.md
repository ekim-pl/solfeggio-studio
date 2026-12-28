# HTTP API

[Back to Solfeggio Studio](../README.md)

All endpoints use GET. The examples below use the default local port. Audio requests return one finished file as an attachment. The browser keeps named presets locally. The API only needs rendering settings.

## Check the service

```sh
curl -fsS http://localhost:8080/healthz
curl -fsS http://localhost:8080/api/v1/frequencies
```

The health endpoint returns `{"status":"ok"}` when the HTTP process responds. It does not run an encoder. The frequencies endpoint returns the ordered channel list and export options.

```json
{
  "frequencies": [174, 285, 396, 417, 528, 639, 741, 852, 963],
  "durations": [10, 30, 60, 300],
  "bitrates": [128, 192, 320],
  "sampleRate": 48000
}
```

## Download a fixed tone

`GET /api/v1/loops/{hz}/{seconds}.{format}` renders one unmodulated channel at 100%. Use the exact integer values listed above. The format is lowercase `mp3` or `wav`.

```sh
curl -fsS 'http://localhost:8080/api/v1/loops/528/30.mp3?kbps=192' -o tone.mp3
curl -fsS 'http://localhost:8080/api/v1/loops/174/60.wav' -o tone.wav
```

## Render a mix

`GET /api/v1/mix/{seconds}.{format}` uses the same duration and format rules. Supply the following query parameters.

| Parameter | Required | Meaning |
| --- | --- | --- |
| `levels` | Yes | Nine comma-separated integers from 0 to 100 in the order returned by the frequencies endpoint. At least one must be positive. |
| `depth` | Yes | Integer from 0 to 100 in **tenths of a hertz**. Zero disables shared modulation. A value of 5 means ±0.5 Hz. |
| `stepMs` | Yes | Target interval in milliseconds. Use 500, 1000, 2000 or 5000. |
| `seed` | Yes | Integer from 1 to 9999. Required even when depth is zero. |
| `overrides` | No | URL-encoded JSON object keyed by frequency. Each value contains all three numeric fields `depth`, `stepMs` and `seed`. Maximum decoded length is 1024 characters. |
| `tuning` | No | JSON array of nine layer settings. Requires `fx` and uses stereo rendering. |
| `fx` | No | URL-encoded complete stereo settings object, at most 512 decoded characters. |
| `kbps` | No | MP3 bitrate for either audio endpoint. The API defaults to 128 and the UI starts at 192. Omit for WAV. |

Each tuning entry has integer `tone` (0 Solfeggio, 1 Hybrid, 2 Harmonic,
3–22 in the order of the forks array in [tuning.ts](../tuning.ts)), integer
`octave` from −2 to 2, `cents` in −5, −1, 0, 1, 5 and a boolean `warm`.
The original nine frequencies remain the keys for levels and overrides.

The following request sets a single 528 Hz channel to 80% with its own depth. The fifth position in `levels` corresponds to 528 Hz.

```sh
curl -fsSG 'http://localhost:8080/api/v1/mix/10.wav' \
  --data-urlencode 'levels=0,0,0,0,80,0,0,0,0' \
  --data-urlencode 'depth=0' \
  --data-urlencode 'stepMs=2000' \
  --data-urlencode 'seed=1' \
  --data-urlencode 'overrides={"528":{"depth":5,"stepMs":1000,"seed":12}}' \
  -o mix.wav
```

Unlisted tones inherit the shared settings. An override with `depth: 0` keeps a tone fixed even when shared modulation is enabled. The preset JSON format includes editing state such as `enabled`. Only the effective controls belong in an API request.

## Stereo export

Without `fx`, the result is mono. With `fx`, both WAV and MP3 are stereo.
All fields except `mode` are required. The nine pan values follow the same order as levels
and 50 is centre. Pan, motion, speed, noise, color, delay, feedback, reverb
and decay accept integers 0–100. The hardware session index (0–5) and fade
(0–30 seconds) are validated but do not change export duration.

```json
{"pan":[50,50,50,50,50,50,50,50,50],"motion":0,"speed":40,"noise":0,"color":50,"delay":0,"feedback":35,"reverb":0,"decay":55,"session":0,"fade":5}
```

Stereo files start 20 ms into the render. The encoder blends the continuing
effect tails into those first 20 ms at the end of the file. This keeps the
exact frame count and smooths the wrap. Live preview leaves effects running
continuously. For sample-aligned repeats use WAV.

## Responses

| Status | Meaning | Client action |
| --- | --- | --- |
| 200 | JSON or an audio attachment | Use the returned content type and filename. |
| 400 | Invalid export settings | Check the duration, format, levels and modulation fields. |
| 404 | Unknown API route | Check the version and path. |
| 429 | Both encoder slots are busy | Honor `Retry-After: 3` before retrying. |
| 503 | The encoder failed or timed out | Retry later and check server logs if the error persists. |

Error bodies are JSON, for example `{"error":"Invalid export settings."}`. Audio responses include `Content-Length`, `Content-Disposition` and `Cache-Control: public, max-age=86400`. MP3 uses `audio/mpeg` and WAV uses `audio/wav`. Use the full path and query string as the cache key. Different settings can produce the same suggested filename.

The optional `fx.mode` accepts `classic`, `drone`, `evolve` and `random`.
Omitting the field keeps the original Classic behavior. Random uses the existing
shared and per-frequency seed values, including when pitch depth is zero.
