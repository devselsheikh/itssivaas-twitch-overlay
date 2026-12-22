# ITSSIVAAS — The Mammoth Twitch Overlay

A complete, locally hosted Twitch stream package built for **ITSSIVAAS**, known in PMA as **The Mammoth**.

It includes a transparent gameplay HUD, full-screen stream scenes, live Twitch chat and alerts, Spotify now-playing and song requests, local TTS, a browser-based control dashboard, and Windows launch tools. The supported Mammoth presentation uses midnight navy, ultraviolet, electric cyan, warm ivory, and the supplied channel portrait. It makes no featured-streamer claim.

![Current ITSSIVAAS gameplay overlay](mammoth-gameplay-current.png)

## What is included

- Minimal transparent 1920×1080 gameplay overlay with only the webcam frame, toggleable chat, and toggleable alerts
- Starting Soon, Just Chatting, BRB, and Ending scenes
- Twitch chat, commands, subscriptions, gifted subscriptions, bits, raids, and channel-point messages
- Spotify now-playing, playback controls, queue, and song requests
- Local TTS with a bundled generated voice library and Windows fallback
- Alert audio and animated alert presentation
- Live control dashboard for testing and manual adjustments
- Polls, radio captions, location slates, replay markers, and stream reports
- One-click Windows setup, start, stop, restart, preview, and console controls
- Local-only credential storage excluded from Git

## Requirements

- Windows 10 or 11
- [Node.js LTS](https://nodejs.org/)
- OBS Studio
- A Twitch account and Twitch developer application
- Optional: Spotify Premium for playback control and song requests

## Quick start

1. Download or clone this repository into a permanent folder.
2. Double-click `FIRST-TIME-SETUP.cmd` once.
3. Configure Twitch and, optionally, Spotify using the instructions below.
4. Double-click `START-OVERLAY.cmd` before streaming.
5. Open the live dashboard at <http://127.0.0.1:8099/>.
6. Add the browser-source URLs from the OBS table below.

The Windows control menu can start, stop, or restart the server; open the dashboard; preview the gameplay source; and open the themed live console.

For the expanded walkthrough and troubleshooting notes, see [SETUP.md](SETUP.md).

## Twitch setup

1. Open the [Twitch Developer Console](https://dev.twitch.tv/console/apps) and register an application named `ITSSIVAAS Overlay Bot`.
2. Add this exact OAuth redirect URL:

   ```text
   http://localhost:8098/twitch/callback
   ```

3. Select the Chat Bot category, then copy the app's Client ID and Client Secret.
4. Open a terminal in this repository and run:

   ```powershell
   npm run setup:twitch
   ```

5. Use `itssivaas` as the channel and authorize while signed into the **itssivaas broadcaster account**. This gives the local EventSub connection permission to receive chat, followers, subscriptions, bits, raids, and channel-point redemptions.
6. Open the authorization URL printed by the setup script and approve every requested permission.
7. Restart the overlay and verify the connection at <http://127.0.0.1:8099/api/twitch/status>.

The setup script creates `private/twitch-config.json`. This file is ignored by Git and must never be committed or shared.

### Supported chat features

The EventSub WebSocket bridge handles normal chat, followers, bits, subscriptions, gifted subscriptions, raids, and channel-point redemptions. Existing command logic includes commands such as:

```text
!commands  !doorcheck  !alpha  !bravo  !songrequest  !queue  !watch
```

If Twitch was connected with an older version of this package, run `npm run setup:twitch` again. The previous IRC authorization does not contain the current EventSub chat and follower permissions.

## Spotify setup

1. Create an application in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Name it `ITSSIVAAS Stream Overlay` and add this exact redirect URI:

   ```text
   http://127.0.0.1:8099/spotify/callback
   ```

3. Stop the overlay, then run:

   ```powershell
   npm run setup:spotify
   ```

4. Enter the Client ID and Client Secret when prompted.
5. Start the overlay and authorize Spotify from the live dashboard.
6. Keep an active Spotify playback device available while streaming.

Spotify credentials and refresh tokens are saved only in `private/spotify-credentials.json`, which is excluded from Git. The app never receives the Spotify account password.

## OBS browser sources

Create each source at **1920×1080** and **60 FPS**.

| Scene | Browser source URL | Recommended setting |
|---|---|---|
| Gameplay | `http://127.0.0.1:8099/gameplay.html` | Keep active so chat and timed elements remain connected |
| Starting Soon | `http://127.0.0.1:8099/starting-street.html` | Shutdown when hidden is safe |
| Just Chatting | `http://127.0.0.1:8099/just-chatting.html` | Shutdown when hidden is safe |
| BRB | `http://127.0.0.1:8099/brb.html` | Shutdown when hidden is safe |
| Ending | `http://127.0.0.1:8099/ending.html` | Shutdown when hidden is safe |
| Chat only | `http://127.0.0.1:8099/chat-widget.html` | Optional standalone widget |
| Alerts only | `http://127.0.0.1:8099/alerts.html` | Optional standalone widget |
| Webcam only | `http://127.0.0.1:8099/webcam.html` | Optional standalone webcam frame and latest Twitch activity |

The gameplay source intentionally has **no top identity bar, clocks, bodycam panel, stat meter, door-check meter, impound total, or economy total**. The clean source contains only the webcam frame and the event layers you choose to enable.

Use URL parameters to toggle the integrated layers:

| Layout | URL |
|---|---|
| Webcam + chat + alerts | `http://127.0.0.1:8099/gameplay.html` |
| Webcam + alerts, no chat | `http://127.0.0.1:8099/gameplay.html?chat=0` |
| Webcam + chat, no alerts | `http://127.0.0.1:8099/gameplay.html?alerts=0` |
| Webcam only | `http://127.0.0.1:8099/gameplay.html?chat=0&alerts=0` |
| Chat + alerts, no webcam | `http://127.0.0.1:8099/gameplay.html?webcam=0` |
| Alerts only in gameplay canvas | `http://127.0.0.1:8099/gameplay.html?webcam=0&chat=0` |
| Completely clean gameplay canvas | `http://127.0.0.1:8099/gameplay.html?webcam=0&chat=0&alerts=0` |

The gameplay page already contains its intended integrated chat and alert presentation. Do not add duplicate copies of the same alert or gameplay source to an active scene, or events and audio may fire more than once.

After changing files, open the OBS Browser Source properties and click **Refresh cache of current page**.

## Running the overlay

### Recommended Windows launcher

Run:

```text
START-OVERLAY.cmd
```

This opens the Mammoth control menu with the following actions:

1. Start overlay
2. Stop overlay
3. Restart overlay
4. Open live control dashboard
5. Open gameplay source
6. Open live console

### Terminal alternative

```powershell
npm install
npm start
```

The server listens locally on port `8099`.

## Live control and testing

Open <http://127.0.0.1:8099/> while the server is running. The dashboard can test alerts and TTS, control Spotify, adjust supported counters, publish polls and captions, create replay markers, and inspect service health.

Before the first stream:

1. Send a normal Twitch message and confirm it appears once.
2. Run `!commands` and confirm the bot replies once.
3. Test a subscription/alert presentation from Live Control.
4. Test TTS and confirm the generated voice or Windows fallback plays.
5. Play a Spotify track and allow up to five seconds for Now Playing to update.
6. If using `!doorcheck`, have two different accounts confirm it and verify the tally changes.
7. Confirm only one overlay server and one copy of each active browser source are running.

## Branding

The active package is designed around **ITSSIVAAS // THE MAMMOTH**. To replace the portrait everywhere, overwrite:

```text
public/assets/brand/itssivaas-avatar.png
```

Keep the same filename and use a large square PNG with a transparent background. Refresh the OBS browser-source cache afterward.

Some older ArabWest experiments remain in the repository as reference material. The supported ITSSIVAAS scenes are the URLs listed in the OBS table; legacy previews and unused pages should not be added to the live scene collection without being rebranded first.

## Project structure

```text
assets/                     Shared media and generated audio
brand/                      Source branding assets
private/                    Local credentials and example configs
public/                     OBS browser sources, styles, and client scripts
public/assets/brand/        Active ITSSIVAAS branding
scripts/                    OAuth setup, audio, and TTS utilities
server.mjs                  Local HTTP, events, Spotify, alerts, and state server
twitch-bridge.mjs           Twitch chat and event bridge
feature-director.mjs        Interactive stream features
OVERLAY-CONTROL.cmd         Windows process and preview control menu
```

## Troubleshooting

| Problem | Fix |
|---|---|
| Port 8099 is already in use | Stop the older overlay window or use the control menu's restart option |
| Twitch authentication fails | Run `npm run setup:twitch` again and authorize the intended bot account |
| Chat, followers, or alerts do not appear | Run `npm run setup:twitch` again as `itssivaas`, approve all permissions, restart the overlay, then check `/api/twitch/status` |
| Bot reads chat but cannot reply | Reauthorize Twitch and check that the authorized account is not banned or timed out |
| Commands or alerts fire twice | Remove duplicate browser sources and confirm only one server is running |
| Spotify is blank | Start playback, select an active device, and reconnect from Live Control |
| OBS shows an old design | Use **Refresh cache of current page** in the source properties |
| TTS model is unavailable | The package falls back to Windows speech; check the live console for details |

Useful status endpoints:

- Overall health: <http://127.0.0.1:8099/api/health>
- Twitch: <http://127.0.0.1:8099/api/twitch/status>
- Spotify: <http://127.0.0.1:8099/api/spotify/status>
- TTS: <http://127.0.0.1:8099/api/tts/status>

## Security

- Never commit or send generated files from `private/`.
- Never paste Client Secrets, OAuth tokens, or refresh tokens into chat or screenshots.
- Only `.example.json` templates belong in Git.
- Before sharing a copied folder, remove generated private JSON files.
- The server is designed to run locally; do not expose port `8099` directly to the internet.

## License and third-party services

No open-source license is currently granted for this repository. Treat the project and its custom media as private, all-rights-reserved material unless the owner adds a license.

Twitch and Spotify integrations are subject to their respective developer terms. Bundled third-party libraries retain their own licenses.
