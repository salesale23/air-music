# Third-party notices

Air is distributed under the Air Source-Available, Non-Commercial License (see [LICENSE.txt](LICENSE.txt)). It bundles or depends on the following third-party components, which remain under their own licenses.

## Bundled assets

| Component | License | Location |
|---|---|---|
| Inter typeface (The Inter Project Authors, https://github.com/rsms/inter) | SIL Open Font License 1.1 | `src/assets/fonts/InterVariable.woff2`, license: `src/assets/fonts/Inter-OFL.txt` |
| Kuromoji dictionary (Atilika Inc., https://www.atilika.org/) | Apache License 2.0 | `public/kuromoji/dict/`, `src-tauri/src/youtube/kuromoji/dict/`, license: `public/kuromoji/LICENSE-2.0.txt` |

## JavaScript / TypeScript dependencies

Bundled into the desktop app from `package.json` (versions as resolved in `package-lock.json`):

| Package | License |
|---|---|
| @braccato/parsers | MIT |
| @mingcute/react | Apache-2.0 |
| @solar-icons/react | MIT |
| @supabase/realtime-js | MIT |
| @tanstack/react-virtual | MIT |
| @tauri-apps/api | Apache-2.0 OR MIT |
| @tauri-apps/plugin-autostart | MIT OR Apache-2.0 |
| @tauri-apps/plugin-dialog | MIT OR Apache-2.0 |
| @tauri-apps/plugin-global-shortcut | MIT OR Apache-2.0 |
| @tauri-apps/plugin-notification | MIT OR Apache-2.0 |
| @tauri-apps/plugin-opener | MIT OR Apache-2.0 |
| @xhayper/discord-rpc | ISC |
| any-ascii | ISC |
| bgutils-js | MIT |
| clsx | MIT |
| fflate | MIT |
| framer-motion | MIT |
| googlevideo | MIT |
| hangul-romanization | MIT |
| hash-wasm | MIT |
| kuroshiro | MIT |
| kuroshiro-analyzer-kuromoji | MIT |
| lottie-web | MIT |
| meriyah | ISC |
| morphicons | MIT |
| music-metadata | MIT |
| next-themes | MIT |
| pinyin-pro | MIT |
| react | MIT |
| react-apple-emojis | MIT |
| react-dom | MIT |
| react-icons | MIT |
| react-router-dom | MIT |
| tailwind-merge | MIT |
| uqr | MIT |
| wanakana | MIT |
| youtubei.js | MIT |
| zustand | MIT |

Transitive dependencies are distributed under the licenses listed in their respective `package.json` files (predominantly MIT, ISC, Apache-2.0 and BSD).

Build-time tools (Vite, TypeScript, Tailwind CSS, Vitest, oxlint, Prettier, Tauri CLI and their dependencies) are not redistributed in the app; they are used under their own licenses.

## Rust crates

The backend in `src-tauri/` is built from the crates pinned in `src-tauri/Cargo.lock`. Each crate is used under the license stated in its own package metadata, mostly MIT, Apache-2.0 or MIT/Apache-2.0 dual licensing, with some MPL-2.0, BSD, ISC and Unicode-3.0 components. The full list of crates and versions is in `Cargo.lock`.

## Services and trademarks

- YouTube, YouTube Music and SoundCloud are trademarks of their respective owners. Air is not affiliated with, endorsed by or sponsored by them.
- Sign-in and cloud sync use Supabase and Discord. Their use is subject to their own terms.
