# Deployment and operations

[Back to Solfeggio Studio](../README.md)

## Docker Compose

Run these commands from the repository root with Docker and Compose v2.

```sh
docker compose config --quiet
docker compose up --build --detach --wait
docker compose ps
curl -fsS http://127.0.0.1:8080/healthz
```

Use `docker compose logs -f studio` to follow logs. Rebuild after source changes with the same `up` command. Run `docker compose down` to remove the container and its Compose network. No preset database or persistent volume needs migration.

The default [Compose configuration](../compose.yaml) publishes the service on the local computer. Copy [.env.example](../.env.example) to `.env` to change the host port or interface. For instance, setting `HOST_PORT=8181` makes the app available at `http://localhost:8181`. Recreate the service to apply changes.

| Variable | Default | Scope |
| --- | --- | --- |
| `BIND_ADDRESS` | `127.0.0.1` | Host interface published by Compose |
| `HOST_PORT` | `8080` | Host port published by Compose |
| `PORT` | `8080` | Internal Node.js port when running directly or with a custom container configuration |

The Compose mapping always targets container port 8080. Change the host port with `HOST_PORT`. Changing the address or port also changes the browser origin. Export presets first if you need them at the new address.

## Standalone container

The [Dockerfile](../Dockerfile) builds the frontend and server with Node.js 24 and installs FFmpeg in a Debian runtime. It checks for libmp3lame at build time. The process runs as the unprivileged `node` user and listens on all interfaces inside the container.

```sh
docker build -t solfeggio-studio:local .
docker run --rm --init --read-only --tmpfs /tmp:size=96m,mode=1777 \
  -p 127.0.0.1:8080:8080 solfeggio-studio:local
```

The same image can run on a Linux container platform with a writable temporary directory. Route the site root and API paths to the same process. A static site host alone cannot run the FFmpeg export service.

## Operating limits

- Each process allows two concurrent encoders. Excess requests return HTTP 429 with a three-second retry interval. This limit is local to the process.
- FFmpeg has a 45-second timeout. The browser allows 60 seconds for an export request. Allow sufficient time for the request and download at your proxy.
- A five-minute WAV occupies about 28.8 MB in mono or 57.6 MB in stereo. Completed files are read into memory. Budget for concurrent files, FFmpeg processes, Node.js and responses in transit. Compose mounts a 96 MiB temporary filesystem and makes the rest of the container read-only. For two concurrent five-minute stereo WAV exports, increase the temporary filesystem to at least 128 MiB before starting the container.
- The health check probes `/healthz`. For an end-to-end check, download a short file using the [API examples](api.md) and inspect it with ffprobe.

## Remote access

Use HTTPS for hosted instances. Browser preview relies on AudioWorklet, which needs a secure context such as localhost or HTTPS. The application has no built-in sign-in or per-user request quota. A public endpoint allows visitors to use the encoders. Configure access controls and request limits at the reverse proxy if needed.

Export URLs contain rendering settings. Proxy logs or public caches may retain those URLs. Keep the full query string in cache keys and avoid adding private data to requests. No tunnel, token, preset file or hosting account is required by the repository.

## GitHub Pages

The [landing page](https://ekim-pl.github.io/solfeggio-studio/) links to the [browser edition](https://ekim-pl.github.io/solfeggio-studio/app/). The static deployment includes the single-threaded WebAssembly encoder. Serve the whole directory over HTTPS with the `application/wasm` MIME type. No API, CDN dependency or cross-origin isolation headers are needed.

Run `npm ci` and `npm run build:pages` to build both pages in `dist/pages`. Use `npx vite preview --config landing/vite.config.ts` to preview them locally. Run `npx playwright install chromium` and `npm run test:pages` to test the build. Set `PAGES_URL` to the deployed landing page URL to test a live site.

The [Pages workflow](../.github/workflows/pages.yml) builds, tests and publishes on pushes to main. For a fork, select GitHub Actions as the Pages source, update the repository links and adjust the base paths in `landing/vite.config.ts` and the `build:pages` script in `package.json`.

### Offline support

The Pages build runs `scripts/build-pwa.mjs` after Vite. Deploy the complete output including `app/sw.js`, the manifest and icons. Keep the trailing slash on the app URL. The service worker controls only the app directory. It caches the versioned app shell and stores the optional MP3 encoder separately. Do not configure immutable caching on `sw.js` or `index.html`. Use HTTPS or localhost. The Pages test disables the HTTP cache and simulates a disconnected browser for both export formats.
