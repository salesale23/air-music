# Air

Air is a desktop music player for Windows and Linux. It streams from YouTube Music and SoundCloud, plays your local library, and keeps everything in one place: search, playlists, liked songs, synced lyrics with romanization, a mini player, Discord Rich Presence and a tray menu.

The app is built with [Tauri 2](https://tauri.app): the UI is React 19 + TypeScript + Vite, the backend is Rust.

## Features

- YouTube Music and SoundCloud search, artists, albums, playlists, radio and playback
- Local files with metadata, cover art and library management
- Synced, word-level and romanized lyrics (Japanese, Korean, Chinese, pinyin, romaji)
- Queue, shuffle, repeat, saved likes and offline cache
- Mini player overlay, global shortcuts, tray controls and Discord Rich Presence
- 18 interface languages, light/dark themes
- Signed auto-updates from GitHub Releases

## Requirements

- [Node.js](https://nodejs.org/) 20 or newer and npm
- [Rust](https://rustup.rs/) stable with Cargo
- Windows: WebView2 runtime (already installed on Windows 10/11)
- Linux: `libwebkit2gtk-4.1`, `libgtk-3`, `libfuse2` (FUSE 2, only to run the AppImage directly), and the usual Tauri build packages (`build-essential`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`, `libasound2-dev`)

## Development

```bash
npm install
npm run dev          # UI dev server on http://localhost:5173
```

In a second terminal:

```bash
cd src-tauri
cargo build
cargo run            # starts Air against the dev server (debug build loads localhost:5173)
```

Useful scripts:

| Command | What it does |
|---|---|
| `npm run build` | Builds the YouTube worker bundle and the production UI into `dist/` |
| `npm run build:worker` | Rebuilds `src-tauri/src/youtube/worker.js` from `src/tauri/youtube-worker/` |
| `npm run typecheck` | TypeScript check |
| `npm test` | Vitest unit tests |
| `npm run tauri build` | Builds the release app and installer |

## Packaging

```bash
npm run tauri build                                  # Windows: NSIS installer
npm run tauri build -- --bundles appimage            # Linux: AppImage
```

- Windows output: `src-tauri/target/release/bundle/nsis/Air_<version>_x64-setup.exe`
- Linux output: `src-tauri/target/release/bundle/appimage/Air_<version>_amd64.AppImage`

Release builds also produce the updater artifacts (`.sig` files and the AppImage `.tar.gz`) because `bundle.createUpdaterArtifacts` is enabled. Signing needs the updater private key in the `TAURI_SIGNING_PRIVATE_KEY` environment variable (a file path or the key itself) and, if the key has a password, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. The key is not part of this repository.

Linux builds can also use `src-tauri/tauri.linux.conf.json`, which selects the AppImage target and bundles the GStreamer plugins Air needs.

## Auto-updates

Air checks `https://github.com/salesale23/air-music/releases/latest/download/latest.json` for a newer signed release. Updates are verified with the public key in `src-tauri/tauri.conf.json` before they are installed. A release is published by uploading the installer, AppImage, their `.sig` files and `latest.json` to a GitHub Release.

## Project structure

| Path | What it is |
|---|---|
| `src/` | React UI: features, shared components, stores, API clients |
| `src/tauri/` | Bridge to the Rust backend (`window.airElectron`) and the YouTube worker page |
| `packages/` | Workspace packages: `@air/ytmusic`, `@air/soundcloud`, `@air/shared` |
| `public/` | Static assets and the kuromoji dictionaries |
| `src-tauri/` | Rust backend: commands, window/overlay, storage, auth, playback helpers, updater |
| `docs/` | User-facing help documents (FAQ, privacy, terms, storage, translation) |

## License

Air is source-available under the **Air Source-Available, Non-Commercial License, Version 1.0 (2027)**. It is not open source. See [LICENSE.txt](LICENSE.txt) for the full terms and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party components. AI agents, bots and automated tools must also follow [AI_RULES.md](AI_RULES.md).
