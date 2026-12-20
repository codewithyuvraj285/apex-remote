# APEX RUN — Mobile-Controlled 3D Racing Game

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

## Known first-version limits

- PeerJS's default public broker is used for free signaling. It is a convenience dependency and may be rate-limited or unavailable.
- Direct peer-to-peer WebRTC can fail on symmetric NATs, corporate networks, or restrictive firewalls without TURN. The UI reports failures instead of claiming a false connection.
- This is a procedural low-poly sports car and traffic scene (no external paid models/assets).
- Mobile controller requires internet access to reach the hosted page and signaling broker. On the same Wi-Fi, local hosting is possible, but phone browsers generally require HTTPS for PWA installation and some APIs.
- For production hardening, configure a trusted TURN server, pin CDN dependencies locally, add telemetry messages, and run browser-device QA across target devices.
