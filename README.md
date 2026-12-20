# APEX RUN — Premium Redline Edition — Mobile-Controlled 3D Racing Game

A single-player browser racing game. The desktop browser renders the Three.js scene and simulates driving; a phone is a lightweight touch gamepad. The phone never renders the 3D world.

## Run locally

Use a local HTTP server (not `file://`):

```bash
python -m http.server 8080
```

Open `http://localhost:8080` on the laptop. For phone pairing on the same Wi-Fi, the phone must be able to reach the laptop's LAN address and the site must be served over HTTPS or localhost for browser secure-context features. PeerJS's public signaling broker is used to exchange connection metadata; after negotiation, control packets travel over a direct WebRTC DataChannel.

> GitHub Pages deployment is HTTPS and works as the public game host. PeerJS's public cloud signaling service is a free third-party dependency, not a guaranteed SLA. If it is down, pairing will report an error; gameplay and keyboard controls still work. Some restrictive networks/firewalls may block direct WebRTC, and this first version does not bundle a TURN relay. A TURN service can be added later through PeerJS configuration for difficult NATs, but public TURN relays should not be assumed free or reliable.

## Play

1. Start the game in a laptop/desktop browser.
2. Select **Connect Phone**. The game creates a PeerJS session and displays a QR code when signaling is ready.
3. Scan the QR code using the phone camera. Open the controller page in the mobile browser.
4. Wait for **CONNECTED** on the phone and **PHONE CONNECTED** on the game screen.
5. Hold the steering, throttle, brake, or nitro controls. The Pause button pauses/resumes the game.

Keyboard fallback: `A/D` or `←/→` to steer, `W/↑` to accelerate, `S/↓` to brake, `Shift` for nitro, `P` or `Esc` to pause.

## GitHub Pages deployment

1. Create a GitHub repository and upload the contents of this folder to its `main` branch (keep the folder contents at repository root).
2. In **Settings → Pages**, set the source to **GitHub Actions**. The included `.github/workflows/pages.yml` deploys on every push to `main`.
3. Wait for the Pages workflow to finish. Your game URL is `https://YOUR-USERNAME.github.io/REPOSITORY/`.
4. Open that URL on a laptop/TV browser. The QR code automatically includes the matching `controller.html` route and current session ID.

## Architecture

- `index.html` + `js/game.js`: Three.js rendering, arcade driving, traffic, collision, HUD, menus.
- `controller.html` + `js/controller.js`: touch-only gamepad; multitouch pointer controls; 20 Hz input packets.
- `js/network.js`: host-side PeerJS/WebRTC connection manager.
- `sw.js` + `manifest.webmanifest`: installable controller shell and basic same-origin asset cache.
- `.github/workflows/pages.yml`: static GitHub Pages deployment.

## Runtime and compatibility notes

- PeerJS's default public broker is used for free signaling. It is a convenience dependency and may be rate-limited or unavailable.
- Direct peer-to-peer WebRTC can fail on symmetric NATs, corporate networks, or restrictive firewalls without TURN. The UI reports failures instead of claiming a false connection.
- The supplied GMC Sierra GLB is loaded as the player vehicle; a built-in procedural vehicle is used only as a fallback if the model asset fails to load.
- Mobile controller requires internet access to reach the hosted page and signaling broker. On the same Wi-Fi, local hosting is possible, but phone browsers generally require HTTPS for PWA installation and some APIs.
- For production hardening, configure a trusted TURN server, pin CDN dependencies locally, and run browser-device QA across target devices. This package has passed JavaScript syntax checks; a real phone-to-laptop pairing session has not been physically tested in this environment.


## Upgrade notes
- Player vehicle: supplied `assets/gmc_sierra.glb` model (with a procedural fallback if the model cannot load).
- Visuals: refreshed cockpit HUD, road markings, roadside scenery, chase camera, and polished menus.
- Remote: redesigned for landscape orientation; portrait view shows a rotate prompt. Some browsers only permit orientation lock after a user gesture, so rotate the phone manually if the browser does not lock automatically.
- Audio: synthesized engine tone and collision effect using Web Audio; tap **START ENGINE** to enable audio.
- The game requires internet for its CDN-hosted Three.js/PeerJS/QR/font assets and free WebRTC signaling. The phone sends inputs directly to the game over WebRTC after pairing.


## Premium Redline UI update
- Added the supplied APEX RUN car artwork as the branded loading-screen visual.
- Loading progress waits for the GMC Sierra GLB model request to complete before showing 100% and revealing the game menu.
- Added a premium red/black racing HUD and matching landscape mobile cockpit styling.
- Mobile controller requests landscape orientation where the browser/device supports it; portrait mode displays a rotate prompt.


## Startup flow update
- Opening the page shows the menu and QR pairing immediately; no loading overlay appears on entry.
- Three.js and GLTFLoader are dynamically imported only after START RACE is pressed.
- The game world and GMC Sierra GLB load at that point; progress reaches 100% only after the model loads or the built-in fallback is ready.
- The large GLB is no longer part of service-worker installation precache, keeping first page install lighter. Runtime caching stores it after fetch.
- Phone pairing starts immediately on page entry, independently of the 3D engine.


## APEX identity and console remote
- Product name and browser titles simplified to APEX.
- The supplied APEX artwork is used on the phone controller header at compact size.
- The phone controller is redesigned as a landscape console-style gamepad with directional pad, live speed display, nitro, pause, brake and throttle face buttons.
- The supplied GMC Sierra GLB is the player car. The procedural car generator is retained only for AI traffic; the player no longer has a procedural body underneath the GLB.
