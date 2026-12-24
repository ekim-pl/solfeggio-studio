# Development and testing

[Project overview](README.md) · [Architecture](docs/architecture.md) · [API](docs/api.md)

## Local development

Use Node.js 24 (see [.nvmrc](.nvmrc)), npm and a local FFmpeg installation with libmp3lame and ffprobe. Use the committed npm lockfile.

```sh
node --version
ffmpeg -version
ffprobe -version
npm ci
npm run dev
```

Vite prints a local URL and routes both `/api/` and `/healthz` to Hono. For a production build, run `npm run build` and then `npm start` from the repository root. By default the production server listens on port 8080. If Compose already uses that port, stop it or start Node with `PORT=8181 npm start`.

## Verify changes

| Command | What it checks |
| --- | --- |
| `npm test` | TypeScript, production build, API validation, decoded MP3 and WAV, loop boundaries, mixer settings, presets and concurrent exports |
| `npm run check:mp3` | MP3 duration when FFmpeg writes to a file or a pipe |
| `npm run test:ui` | Chromium playback controls, mixer, presets, JSON round trips, downloads and five viewport sizes |

The UI test expects a running application. Install Chromium once with `npx playwright install chromium`. On Linux hosts that also need system libraries, use `npx playwright install --with-deps chromium`. Set `CHROME_PATH` to select an existing executable. Use `APP_URL` to change the default test address of `http://127.0.0.1:8080`.

### Reproduce the container checks

```sh
npm ci
npx playwright install chromium
docker compose up --build --detach --wait
docker compose exec -T -e APP_URL=http://127.0.0.1:8080 studio node --test tests/audio.test.mjs
npm run test:ui
docker compose down
```

The API suite deliberately occupies both encoder slots. Use an isolated test instance without concurrent downloads. The browser suite writes screenshots to the system temporary directory. To refresh the documentation, inspect `solfeggio-1280.png` and `solf-channel-1280.png` and copy them to `docs/images/studio.png` and `docs/images/mixer.png` respectively.

[GitHub Actions](.github/workflows/ci.yml) runs the container and browser checks on pull requests, pushes to main and manual dispatch. It does not publish an image or deploy the service.

## Pull requests

- Explain the observable change and how you tested it. Include a screenshot for visible changes.
- Keep interface text, accessibility labels, API errors and documentation in English. Preserve user-entered preset names.
- Update the [API reference](docs/api.md) for request changes. When editing preset fields, test importing earlier JSON files.
- Keep local configuration, credentials, personal presets, generated audio and build artifacts out of commits.
