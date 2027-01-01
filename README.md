# Air

Air is a desktop music player for Windows and Linux. It streams from YouTube Music, Spotify and SoundCloud, plays your local library, and keeps search, playlists, liked songs, synced lyrics with romanization, a mini player, Discord Rich Presence and a tray menu in one app.

## Download

Latest release: **1.3.3** — see [all releases](https://github.com/salesale23/air-music/releases/latest).

| Platform | Download |
|---|---|
| Windows (x64) | [Air_1.3.3_x64-setup.exe](https://github.com/salesale23/air-music/releases/latest/download/Air_1.3.3_x64-setup.exe) |
| Linux (x64) | [Air_1.3.3_amd64.AppImage](https://github.com/salesale23/air-music/releases/latest/download/Air_1.3.3_amd64.AppImage) |

Air updates itself from these releases (Windows and Linux), so you only need to install it once.

## Windows

Needs Windows 10 or 11 (x64). The WebView2 runtime it uses is already installed on both.

1. Download [Air_1.3.3_x64-setup.exe](https://github.com/salesale23/air-music/releases/latest/download/Air_1.3.3_x64-setup.exe) and run it.
2. If Windows SmartScreen shows **"Windows protected your PC"**, click **More info**, then **Run anyway**. The installer is not code-signed, so Windows shows this warning for an unrecognised app.
3. Follow the installer, then open Air from the Start menu or desktop shortcut.

## Linux

The AppImage runs on **glibc 2.35 or newer**. Install FUSE 2 to run it directly:

| Distro | Minimum version | Packages |
|---|---|---|
| Ubuntu | 22.04 | `sudo apt install libfuse2 libwebkit2gtk-4.1-0 libgtk-3-0` |
| Linux Mint | 21 | `sudo apt install libfuse2 libwebkit2gtk-4.1-0 libgtk-3-0` |
| Debian | 12 | `sudo apt install libfuse2 libwebkit2gtk-4.1-0 libgtk-3-0` |
| Fedora | 36 | `sudo dnf install fuse-libs webkit2gtk4.1 gtk3` |
| Arch Linux | rolling | `sudo pacman -S fuse2 webkit2gtk-4.1 gtk3` |

On Ubuntu 24.04+, Linux Mint 22+ and Debian 13+, the FUSE 2 package is called `libfuse2t64` instead of `libfuse2`.

**Tested:** Ubuntu and Linux Mint (Mint is Ubuntu-based). The other distros should work but have not been run yet.

### Run the AppImage

```bash
chmod +x Air_1.3.3_amd64.AppImage
./Air_1.3.3_amd64.AppImage
```

If FUSE 2 is not available, run it without FUSE:

```bash
chmod +x Air_1.3.3_amd64.AppImage
./Air_1.3.3_amd64.AppImage --appimage-extract-and-run
```

Optionally install `libayatana-appindicator3` (or `libappindicator-gtk3` on older distros) for the tray icon.

## License

Air is source-available under the **Air Source-Available, Non-Commercial License, Version 1.0 (2027)**. It is not open source. See [LICENSE.txt](LICENSE.txt) for the full terms and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party components. AI agents, bots and automated tools must also follow [AI_RULES.md](AI_RULES.md).
