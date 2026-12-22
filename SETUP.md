# ITSSIVAAS Twitch Overlay — Setup

This package runs locally on the streaming PC. It does not upload credentials anywhere. Twitch and Spotify secrets are stored only in the ignored `private` folder.

The included visual identity is customized for **ITSSIVAAS**, known in PMA as **THE MAMMOTH**. Replace `public/assets/brand/itssivaas-avatar.png` with a larger transparent portrait later while keeping the filename to upgrade all appearances at once.

## 1. Install locally

1. Install the current **Node.js LTS** release from `https://nodejs.org/`.
2. Extract this entire folder to a permanent location, such as `C:\Stream\itssivaas-overlay`.
3. Double-click `FIRST-TIME-SETUP.cmd`. It installs the local packages.
4. Do not move individual files out of the folder.

## 2. Create and connect the Twitch application

1. Sign in at `https://dev.twitch.tv/console/apps` with the account that owns the bot application.
2. Select **Register Your Application**.
3. Name it `ITSSIVAAS Overlay Bot`.
4. Add this exact OAuth Redirect URL: `http://localhost:8098/twitch/callback`.
5. Choose **Chat Bot** (or the closest available category), create the app, and open **Manage**.
6. Copy the Client ID and create/copy the Client Secret. Never send either value in chat or screenshots.
7. Open a terminal in the overlay folder and run `npm run setup:twitch`.
8. Enter channel `itssivaas` and use `itssivaas` as the bot username.
9. Paste the Client ID and Client Secret when prompted, open the printed authorization URL, and approve every permission while signed into the **itssivaas broadcaster account**.
10. A private `private/twitch-config.json` file is created automatically. Restart the overlay.

The local Twitch EventSub WebSocket bridge receives live chat, followers, commands, bits, subscriptions, gifted subscriptions, raids, and channel-point redemptions. Commands such as `!doorcheck`, `!alpha`, `!bravo`, `!songrequest`, `!queue`, and `!watch` use the existing overlay logic.

If Twitch was authorized with an older version of the package, run `npm run setup:twitch` again. The old IRC token does not include the current EventSub chat and follower permissions.

Check the connection at `http://127.0.0.1:8099/api/twitch/status`.

## 3. Create and connect the Spotify application

1. Sign in at `https://developer.spotify.com/dashboard` and create an app named `ITSSIVAAS Stream Overlay`.
2. In the app settings add this exact Redirect URI: `http://127.0.0.1:8099/spotify/callback`.
3. Copy the Client ID and Client Secret.
4. Stop the overlay if it is running.
5. In the overlay folder run `npm run setup:spotify` and enter both values.
6. Start the overlay, open `http://127.0.0.1:8099/`, and use the Spotify connect/authorize button.
7. Keep Spotify Desktop open with an active playback device. Playback control and chat song requests require Spotify Premium.

The requested scopes are current-track reading, playback-state reading, and playback control. The app never receives the Spotify account password.

## 4. Start it every stream

1. Double-click `START-OVERLAY.cmd`.
2. Leave the server window open while streaming.
3. Open Live Control at `http://127.0.0.1:8099/`.
4. Confirm Twitch at `http://127.0.0.1:8099/api/twitch/status` and Spotify in Live Control.

## 5. Add OBS Browser Sources

Create Browser Sources at **1920 × 1080, 60 FPS**. Enable **Shutdown source when not visible** only for scene-specific screens; leave it disabled for gameplay so chat and timed elements stay connected.

- Gameplay: `http://127.0.0.1:8099/gameplay.html`
- Gameplay without webcam: `http://127.0.0.1:8099/gameplay.html?webcam=0`
- Webcam only: `http://127.0.0.1:8099/webcam.html`
- Twitch chat only: `http://127.0.0.1:8099/chat-widget.html`
- Alerts only: `http://127.0.0.1:8099/alerts.html`
- Starting Soon: `http://127.0.0.1:8099/starting-street.html`
- Just Chatting: `http://127.0.0.1:8099/just-chatting.html`
- BRB: `http://127.0.0.1:8099/brb.html`
- Ending: `http://127.0.0.1:8099/ending.html`
- Optional promo card: `http://127.0.0.1:8099/creator-code-west.html` (replace its offer artwork/text before using it on this channel)

Use OBS **Refresh cache of current page** after updating package files.

## 6. Test before going live

1. Send a normal Twitch chat message; it should appear in the gameplay chat stack.
2. Have two different accounts send `!doorcheck`; the second confirmation should update the tally.
3. Run `!commands` and confirm the bot replies once.
4. Play a Spotify track and wait up to five seconds for Now Playing.
5. Use Live Control to test one alert, TTS, and each counter.
6. Confirm there is only one copy of each browser source in the active OBS scene to prevent duplicate alerts/audio.

## Troubleshooting

- **Port already in use:** close the older overlay command window, then start this package again.
- **Twitch authentication failed:** run `npm run setup:twitch` again and authorize the correct account.
- **Bot reads chat but cannot reply:** ensure the bot is not banned/timeouted and was authorized with chat scopes.
- **Spotify configured but blank:** start playback on Spotify Desktop, select a device, then reconnect from Live Control.
- **Commands respond twice:** remove duplicate gameplay/browser sources and make sure only one overlay server is running.
- **OBS shows an old layout:** right-click the Browser Source, open Properties, and select **Refresh cache of current page**.

## Security

Never share the `private` folder. Before sending this package to anyone else, delete that folder’s generated JSON files and keep only the `.example.json` templates.
