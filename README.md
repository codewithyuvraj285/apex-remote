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

1. Open the game on a laptop, choose **Connect phone** and scan the QR code.
2. Start the race from the laptop or the phone (accelerator = OK, left/right = move highlight, brake = back).
3. Phone: arrows, steering wheel or slide steering (the steering icon cycles through the three; slide = finger position is the steering). Portrait phones/iPhones with rotation lock work too: the pad turns sideways by itself. One phone controls one car only. The phone vibrates (Android) and plays engine, nitro, skid and crash sounds from its own speaker; the speaker icon turns both off, nitro, handbrake, brake, accelerator, camera, pause. A restart button appears when paused or when the race ends.
4. Race 6 km with three checkpoints.
5. Remote lock: the padlock button on the phone keeps the controls fixed to the phone, even if the phone is rotated. Tap again to unlock.

Keyboard: `A/D` or arrows to steer, `W/↑` accelerate, `S/↓` brake, `Shift` nitro, `Space` handbrake, `C` camera, `P`/`Esc` pause.

## 2 or 3 players (split screen)

1. On the laptop, open the game and choose **2 Players** or **3 Players** (no phone needs to be connected first).
2. Each player scans their own QR code with their own phone.
3. On each phone choose a car and colour, then press **Ready**. The race starts when everyone is ready.
4. First to 6 km wins. Traffic hits slow you down instead of ending the race. The others get 40 seconds to finish.

Keyboard during a race: Player 1 `WASD` + `Shift` + `Space`; Player 2 arrows + `Enter` + `/`; Player 3 `IJKL` + `U` + `O`.

Code: `versus.html`, `js/versus.js`, `css/versus.css`.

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

## Code map

- `js/track.js`: track layout (edit `SEGMENTS` to change corners, `RACE_LENGTH` for race distance).
- `js/world.js`: sky, road, scenery, gantries, car meshes.
- `js/carmodel.js`: traffic car geometry.
- `js/showcars.js`: the three detailed textured cars (Vesta, Riviera Open, Marauder): geometry, materials, canvas textures.
- `js/game.js`: driving physics, traffic, cinematic camera, menus.
- `js/audio.js`: synthesised sound effects.

## Crashes and cinematics
- A close overtake cuts to a random slow-motion angle (side, front, drone, low, roadside). Not used in the hood camera.
- A hard hit (closing speed of 16 m/s or more, `HARD_HIT` in `js/fx.js`) destroys the car that was struck. In single player you survive two hard hits; the third, or a head-on hit at nitro speed, destroys your car. Taps cost 5% health.
- Wrecks can take out other traffic. In multiplayer, a car rammed hard is destroyed and repaired after about 2.6 seconds.
