# Storage

Where Air keeps data on the device, and what "Clear cache" removes. All paths below are under Electron's userData folder. Some internal names still use a legacy prefix from before the Air rebrand; they are kept so existing installs keep their data.

| OS | userData |
| --- | --- |
Air supports Windows and Linux x86_64 (macOS is not supported).

| OS | app data |
| --- | --- |
| Windows | %APPDATA%\com.air.music (sessions, local-cache, state) and %LOCALAPPDATA%\com.air.music (EBWebView, EBWebViewWorker, saved-tracks, local-tracks) |
| Linux | ~/.local/share/com.air.music (everything: sessions, local-cache, state, EBWebView, EBWebViewWorker, saved-tracks, local-tracks) |

## On this PC

- **IndexedDB database** (internal name air_db_v1): cached audio blobs (limited to 3 GB by default, changeable in Settings), track metadata, lyrics, and cached artist pages.
- **local-tracks/**: copies of music files you import, their artwork, and an index. These are your files; "Clear cache" never deletes them.
- **auth/**: your sign-in sessions, encrypted with your OS keychain when available.
- **Settings and small state** in localStorage: player settings, appearance, shortcuts, overlay, Discord Rich Presence settings, YouTube preferences, search history, language and theme.
- **Liked songs from the old Electron app**: after you sign in, Air reads the old app's cache file (`%APPDATA%\\@air\\client\\air-local-cache.json` on Windows, `~/.config/@air/client/air-local-cache.json` on Linux; `$XDG_CONFIG_HOME` is honoured) and merges any liked songs you do not already have. The old file is only read; it is never changed, moved or deleted, and nothing is merged into a signed-out (local) library.
- **Start with Windows / Launch at startup**: when enabled in Settings -> Appearance, Air adds an entry to your sign-in startup list for the current user (Windows sign-in list; on Linux ~/.config/autostart/air.desktop). Turning the setting off removes that entry.
- **Low quality mode**: saved in localStorage (`air_low_quality_v1`). It only changes how Air looks while it is on; your theme and other appearance settings are kept.
- **Playlist pictures**: pictures you choose for a playlist are saved only on this PC, in the IndexedDB database `air_playlist_covers_v1`, and are never uploaded. While a picture is set it replaces the playlist's regular cover on this device; removing it brings the regular cover back.
- **Playlist genres**: the genres you pick for playlists are saved only on this PC, in localStorage (`air_playlist_genres_v1`), and are never uploaded. The Library genre filter reads this same list.

Your account, library and playlists also live on Supabase (see [Privacy](./PRIVACY.md)); clearing cache here never deletes account data.

## What "Clear cache" removes

From **Settings -> Storage** you can clear, separately or together: cached audio and track metadata, cover artwork, saved lyrics, and other metadata (artist pages, search caches). It also clears the webview HTTP cache (WebView2 on Windows, WebKitGTK on Linux). It never removes your sign-in sessions, settings, language/theme, or your local music files.