# Privacy Policy

Last updated: December 2026. Air is for users aged 18 or older; some content is explicit. This page describes the code in this repository. What a provider does with data it receives is governed by that provider's own policy.

## Short version

- **No telemetry, analytics or crash reporting.** Air has no code that sends any. The error screen's details are only copied to your clipboard when you click "Copy error details".
- **Air keeps no copy of the music catalog.** It reads YouTube Music, Spotify, and SoundCloud directly from your device.
- **Your own audio files never leave your PC.** Not the files, not their names or paths.
- **No hardware or device identifier** is collected. Ids the app makes are random.

## Your account (Supabase)

Accounts are handled by [Supabase](https://supabase.com), the app's only account system. When you sign up or sign in, Supabase receives and stores:

- your **email address** and a **password hash** (Air never sees your plain password stored by Supabase; it only sends it over the connection to sign in);
- your **username** and **display name**, and profile fields you edit (avatar, bio, visibility settings);
- if you sign in with **Google** or **Discord**: your provider profile information that Supabase receives from them (such as your name, email and avatar) and the linked provider identity;
- your **IP address** and **login timestamps** in Supabase's standard auth logs, which Supabase keeps to operate and secure the service.

Supabase sends **verification codes by email** (Gmail/SMTP) when you confirm your email, reset a password, or ask for a new code. Those codes go to the email address you entered.

Air's own features sit on Supabase too. Depending on what you use, the app sends Supabase your session token, app version and OS family, and:

| Data | When |
| --- | --- |
| Liked songs, saved albums/artists/playlists (title, artist, cover URL, duration) | Liking or saving |
| Playlists: title, description, visibility, cover, tracks and order | Editing playlists |
| **Play events**: track id, listening time, finished/skipped, loops, seeks, source (playlist/album/radio), session ids | When a track has played at least 3 seconds, on switch/stop/close |
| Lyrics lookups: the track id (title/artist/duration when you search or report manually) | When a track starts, when searching/reporting lyrics |
| Search text | To find people and public playlists |

Why: to sign you in, keep your library in sync, show history and recommendations, and show other people the public parts of your profile when you choose to.

### Shared Air sessions

Shared Air lets one person host a live session and others join with an invite code. It uses Supabase Realtime (Broadcast and Presence) on a private channel named after the invite code. No database table is involved: messages are relayed live and Air keeps no copy of the session after it ends.

- **What is relayed:** the display name and avatar URL each person enters, the invite code (as the channel name), the host's current song and upcoming queue (title, artists, duration, cover URL, track id), which guest added each song, and whether the host is playing or paused and how far into the song they are.
- **What is never sent:** audio, and anything about your local files (their names, paths or tags). Only catalogue songs can be added to a Shared Air queue.
- **How guests hear it:** each guest's Air plays the host's song on its own device from the song info and position it receives, and nothing about a guest's playback (such as volume or position corrections) is sent back.
- **Who can see it:** the channel is private, so only signed-in Air users can read or send on it, and only people who have the invite code can join. Everyone in the session can see the names, avatars and songs listed above. The connection to Supabase is encrypted in transit, but this is not end-to-end encryption between people: display names and state messages are not signed, so a member of the session could show others a name or a song that the host did not send. Requests to add or remove songs are signed and checked by the host, and guests cannot remove songs they did not add or change what the host is playing.

## Music sources (from your device)

| Service | What it receives | When |
| --- | --- | --- |
| **YouTube Music / Google** | visitor data, search queries, pages you open, audio requests, and (only if you sign in to YouTube) your account activity on Google's side | Searching and playing |
| **SoundCloud** | your search query, pasted links, stream requests | Searching and playing |
| **Spotify** | searches by title/artist for discovery and matching; metadata-only playback identification (no preview or ad audio is ever fetched, played or exported); playback tries YouTube Music, then Spotify (catalogue metadata + a full-length match), then SoundCloud. No Spotify account or Premium is required | When a Spotify track is searched, played or exported |
| **Lyrics providers** (LRCLIB, LrcMux, NetEase, ChartLyrics, Lyrics.ovh, Genius) | track title, artist and duration to find lyrics | When lyrics load for a track with no saved copy |

Your YouTube sign-in tokens, if you use them, stay on your PC (encrypted with your OS keychain when available) and are never sent to Supabase.

## Discord Rich Presence

If it is on (it is on by default; turn it off in **Settings -> Discord**), Air sends your local Discord app the track title, artist, album, cover and playback position, and a "Listen on Air" link. For your own local files it sends title and artist only.

## Fonts (Google Fonts)

At launch Air loads fonts from Google Fonts, which sees your IP address and user agent.

## What stays on your PC

Your local music files and their copies, cached audio (limited, cleared from Settings), settings, themes, shortcuts, search history, and your encrypted session are stored only on this device. **Settings -> Storage -> Clear cache** removes cached audio, covers, lyrics and metadata; it never deletes your account, your local files, or your sign-in.

## Deleting your account and data

In **Settings -> Account -> Delete account**, type your username to confirm. Air then asks Supabase to delete your account and its data, signs you out on this PC, and you cannot sign back in with it.

Deleting goes through Air's delete-account function on Supabase, which was checked live and is deployed: an unauthenticated request to it is refused with "Unauthorized", as expected. If deletion ever fails, the app shows an error and nothing is deleted. Clearing the cache on this PC removes only local caches; your account data on Supabase is removed only by deleting the account itself.

## Contact

Questions, requests or complaints: email airmusictaste@gmail.com or use our Discord at <https://discord.gg/wke57b6BNz>.