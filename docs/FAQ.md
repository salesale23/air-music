# FAQ and known issues

Answers to the questions that come up most. Still stuck? Air keeps no telemetry, so nothing is sent automatically. Paste the details from the error screen into a message in our Discord: <https://discord.gg/Wj4vgmwNWB>.

## Tracks don't play ("Track unavailable", "track failed")

Air plays music from your device straight from YouTube Music, Spotify, and SoundCloud (tried in that order — see "Spotify songs play in full" below). A track only shows as unavailable if every source fails it, which usually means the sources are blocked or throttled on your network or in your region.

1. Open <https://music.youtube.com>, check a song on Spotify, and open <https://soundcloud.com> in a normal browser on the same computer and network and play a song there.
2. If none of those work either, the problem is your connection: turn on a VPN, or sign in to your YouTube account in **Settings -> YouTube**, and try again.
3. If those sources work in the browser but Air doesn't on the latest version, send us the error details in Discord with your Air version.

## Playlist import fails

Imports read the playlist from the source (Spotify, Apple Music, Deezer, SoundCloud, YouTube) and match every track from your device. Make sure both the source site and <https://music.youtube.com> open in your browser, use a VPN if they don't, and check that the playlist is public.

## Which operating systems does Air support?

Windows 10/11 (NSIS installer) and Linux x86_64 (AppImage, for Debian/Ubuntu and Arch-based distributions; the AppImage needs FUSE 2, see the release notes). The Linux build is new and has not been verified on every distribution yet. macOS is not supported. If Windows SmartScreen warns about an unsigned installer, that's expected for an unsigned app — only continue if you got the installer from us.

## I can't sign in / register ("too many attempts")

Sign-in and sign-up are rate-limited to stop abuse. If you are locked out, wait a bit and try again, and check you are using the right email, username or password. If your code expired, ask for a new one on the sign-in screen.

## Spotify songs play in full

Air never plays Spotify's 30-second previews or ad audio. Playback tries sources in order — YouTube Music (only a match within 2 seconds of the right length counts), then Spotify, identified by its own catalogue metadata and played in full from a matching full-length source, then SoundCloud — and only reports "Track Unavailable" if none of them can play the full song. No Spotify account or Premium is needed.

## Exporting playlists

Right-click a playlist or Liked Songs -> **Export**. You can save real audio files as a numbered .zip, an encrypted .air file (password-free; any Air can import it, old plain .txt files still import too), or copies of only your own local files. Exported files contain no account details.

## Lyrics show romanized text that looks wrong

Romanized lyrics are marked **Buggy** and are off by default. Turn them on only if you want to try them; the warning explains why they can be wrong.

## Where does Air keep my data, and what does it send?

See [Privacy](./PRIVACY.md), [Terms](./TERMS.md) and [Storage](./STORAGE.md).

## How do I delete my account?

**Settings -> Account -> Delete account**, type your username to confirm. See the [Privacy page](./PRIVACY.md) for exactly what is deleted and its current limits.

## Languages

Air is available in @LANGUAGES@