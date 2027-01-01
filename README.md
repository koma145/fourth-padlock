# Fourth Padlock

A first-person multiplayer survival horror game that runs in the browser, on desktop and phones. No install and no account.

Four keys are hidden in a dark building. Find them, open the four padlocks on the gate, and get out. Something in the building can see you, and it can hear you run.

## Play

Open the page, type a name, then create a room and share its 4-digit password or link. Up to 6 players.

- **Co-op**: everyone survives together against a computer-controlled creature. Works solo.
- **One against all**: one random player is secretly the creature. Alone, you hunt three computer players.

| | Desktop | Phone |
|---|---|---|
| Move / look | WASD / mouse | Left stick / drag |
| Use | E (Q for the second action) | On-screen button |
| Torch, crouch, run, jump | F, C, Shift, Space | Buttons |
| Creature | Click to attack, Q to scream | Attack, Scream |

## Run it yourself

It is a static site with no build step. Serve this folder with any web server, for example `node test/serve.mjs`, then open http://localhost:8123.

Rule tests: `node test/nav.mjs` and `node test/sim.mjs`.

## How it works

| File | Job |
|---|---|
| `js/layout.js` | Building data, collision, sight lines, pathfinding |
| `js/sim.js` | Rules and creature AI, run by the host's browser |
| `js/net.js` | Rooms: WebRTC first, public MQTT relay as a fallback |
| `js/textures.js` | `TextureFactory`: every surface painted on canvas |
| `js/world.js`, `js/actors.js` | Meshes, lights, reflections, creature, players |
| `js/audio.js` | All sound, synthesised with Web Audio |
| `js/main.js` | Rendering, controls, HUD, lobby |

Room traffic uses free public services (the PeerJS broker, and EMQX or HiveMQ public MQTT brokers). It contains only player names, positions and game actions, but it is not private, so do not use a real full name. If the host leaves, the match ends.

## Licence

MIT. Three.js and PeerJS are MIT licensed. Fonts are from Google Fonts under the SIL Open Font License.
