# Kaos Ortamı

A Turkish-language Three.js arena FPS. The game includes 50-wave solo and co-op survival, plus nine rounds of team Versus for two to five players.

## Play

On Windows, double-click [Play.cmd](Play.cmd). It looks for the local Codex Node runtime and falls back to Node on PATH. Keep the terminal open while hosting. You can also use Node.js 22 or later.

```sh
node server.js
```

Open [the local game](http://127.0.0.1:8080/) in a WebGL 2 browser. The server prints the local network addresses. Use the one that matches your Wi-Fi or Ethernet connection on friends’ devices. Have everyone open the same server, then choose **Arkadaşlarınla Oyna**. The host selects **Grup Oluştur** and shares the six-digit number. Friends select **Gruba Katıl**. The host controls the mode. In Versus each player can choose a team. A match needs a player on each side.

The default listener binds to all network interfaces on port 8080. Set the HOST environment variable to 127.0.0.1 for local-only play, or change PORT to use another port. Use Ctrl+C in the hosting terminal to stop it. A second launch opens the existing server. There is no public matchmaking service. For remote connections everyone needs access to the same hosted instance with WebSocket support. Room data lives in memory.

## Controls

| Input | Action |
|---|---|
| WASD / Shift | Move / sprint. Sprinting widens the field of view and lowers the weapon. |
| Space | Jump. You keep takeoff momentum and can steer slightly in the air. |
| Ctrl | Hold to crouch. This lowers your hitbox, reduces movement speed and steadies firearm aim. |
| Mouse | Play and Resume request Pointer Lock for unlimited turns. When an embedded preview denies capture, hold the right button and drag to look, or use the left and right arrows to turn. Reposition the mouse between drags. Middle-drag turns without aiming. |
| Left click | Punch, swing or fire. Hold for repeated attacks. |
| Q | Kick for 52 damage and a strong directional push. Fists deal 22 damage. |
| Shift + Space, then Q | Hold sprint, jump and press Q in midair to launch a 104 damage dropkick. Allow space for the landing slide and 1.05 seconds of recovery. |
| Y | Inspect the equipped weapon. Attacking, reloading, aiming, kicking or switching interrupts inspection. |
| Right click | Aim with firearms. Raise the shield with a melee weapon in Versus from round two. |
| R | Reload from unlimited reserves. A fresh left click also reloads an empty magazine. |
| Wheel or E | Switch between your melee and ranged slots |
| B | Toggle the weapon shop during the 10-second break |
| Escape / gear icon | Settings. Solo pauses while settings are open. Multiplayer and shop timers keep running. |

Touch controls use the left side for movement and right side for looking. Hold the plus to attack. The on-screen controls also support kick, swap, reload and aim or block. Landscape orientation gives the widest view.

## Rules

- Choose Kor, Ada or Pars from **Karakter**. A player who skips selection gets a random character for the session. Preferences are stored locally in the browser.
- Each new survival match starts with fists. Clearing wave one alone earns 164 credits. The first bat costs 340. Rewards increase with kill count, enemy type and wave number. Purchases replace the previous weapon in that slot. Each new wave restores health and magazines and brings back fallen teammates.
- The bat, hammer, sledgehammer and katana cost 340 / 600 / 1,250 / 2,700 credits. The pistol, heavy pistol, Uzi, shotgun, AK-47 and sniper cost 2,950 / 4,350 / 6,300 / 8,500 / 11,500 / 15,500 credits. With every solo kill credited, you can save up for a pistol after wave 10. Buying each upgrade in order puts the sniper within reach after wave 46.
- Walkers arrive in wave 1, Runners in wave 3 and Brutes in wave 5. Leapers join at wave 6. Sidestep after the crouch because the leap follows the original aim. Exploders join at wave 9. Their warning lasts 0.81 seconds, shortened to at most 0.31 seconds by a killing hit. Move outside the 4.85 m blast radius. Lava extinguishes the fuse.
- Melee head hits deal 1.4× damage to zombies and ranged head hits deal 2×. Torso hits deal normal damage and limbs take 0.7×. A lethal head hit detaches the head.
- A direct sledgehammer, katana, heavy pistol, shotgun, AK-47 or sniper hit can detach an arm or leg immediately. Other weapons take two hits to the same limb, three for Exploders and four for Brutes. One missing leg slows movement and prevents new pounces. Losing both legs kills the zombie. Detached parts tumble and disappear five seconds after first ground contact.
- Hitmarkers are white for body hits, gold for headshots, cyan for a detached part and red for kills. A red glow also indicates a lethal headshot or limb hit. Below 25 HP the edges pulse and the heartbeat accelerates. The brighter red side shows the direction of the attacker.
- A regular floor kill leaves a body for 10 seconds after the 0.85-second collapse, followed by an 0.8-second sink. The timer continues across wave transitions. Lava deaths keep the separate skeletal burn effect.
- The grating holes are visual. Crossing the outer rim causes a fall into lava. A well-timed kick works in all modes.
- Versus uses fists, bat, hammer, sledgehammer and katana in rounds one to five. Rounds six through nine pair a pistol, Uzi, shotgun and AK-47 respectively with melee weapons. Switch to melee for the shield. Blocks last up to 1.48 seconds with a 3.28-second cooldown from activation. Release before raising the shield again. An attack outside the front arc bypasses it. The most round wins after nine rounds takes the match. If both teams fall together, the round can end in a draw.

## Assets and modules

[build_assets.py](build_assets.py) generates all 27 GLBs. The checked-in models are ready to use. Run [Build-Assets.ps1](Build-Assets.ps1) in PowerShell to detect Blender and rebuild them headlessly. It also accepts individual names, for example `./Build-Assets.ps1 kor kor_arms`. Tested with Blender 5.3.1. [build_actors.py](build_actors.py) imports the four supplied archives from `yenı_modeller/` (the ASCII spelling `yeni_modeller/` also works). Extraction and temporary texture files stay under .work. Keep the original ZIPs for rebuilding. Run `./Build-Assets.ps1 walker runner brute exploder leaper` to update just the zombie variants. [build_undead.py](build_undead.py) creates the meshes and motion clips and writes matching glTF joint samples into src/poses. Keep these files together with their matching GLBs when deploying.

| Slot | Source | Game adaptation |
|---|---|---|
| Kor | the-chicken-man.zip | Chicken head and suit, boots |
| Ada | adriana-ilma-animated.zip | Fitted field uniform, boots and detachable weapons in place of the fixed pistol |
| Pars | animated-older-man-with-beard-wearing-short.zip | Textured bearded survivor |
| Walker, Runner, Brute, Exploder, Leaper | zombie-game-ready-lowpoly-psx-ps2.zip | Five independent sets of movement and attack animations built from source/Zombie.fbx |

The importer keeps the original human skeletons and a source action alongside the Blender gameplay clips. It limits skin influences to four per vertex, reduces texture sizes, retains a subset of Ada's facial morphs and excludes the scene cameras and unused geometry. The originals remain intact in their archives. The game clones each skeleton independently, even when multiple players choose the same character. The first-person view uses the selected survivor's arm geometry and materials on the weapon and kick rig. The world characters face +Z in glTF and the renderer applies the actor heading at runtime. The title illustration is a separate generated image. All sound effects are synthesized using Web Audio.

| Module | Responsibility |
|---|---|
| src/main.js | Screen transitions, simulation clock and event routing |
| src/simulation.js | Shared match rules, combat, wave and round state |
| src/physics.js, src/locomotion.js | Fixed-step contacts, capsule raycasts, air control, crouch, kick contact and recovery |
| src/weapons.js, src/zombies.js | Balancing tables, purchases, enemy spawns and AI |
| src/hitboxes.js, src/poses, src/undead.js, src/loose-part.js | Animated hit volumes, local reactions, detachable skins and tumbling parts |
| src/effects.js, src/bloom.js | Bounded impact particles, ballistic props, decals, smoke and HDR bloom |
| src/assets.js, src/characters.js | GLB loading, lighting, animation mixers, impact response and burn effect |
| src/pose.js, src/view-arms.js, src/viewmodel.js | Full-body pose and inverse kinematics, first-person limbs, grip sockets and weapon animation |
| src/arena.js, src/renderer.js | Instanced environment, shaders, lobby staging, world and first-person cameras |
| src/input.js, src/audio.js, src/ui.js | Keyboard, mouse, touch, sound and Turkish interface |
| src/network.js, server.js | 60 Hz server simulation, 20 Hz WebSocket snapshots, interpolation and rooms |

Medium and High enable dynamic shadows and HDR bloom on devices with floating-point render targets. The shadow map uses 1024 pixels per side on Medium and 2048 on High. Low skips both passes. Headphones help locate enemies through the Web Audio spatial mix.

## Verification

```sh
node --test tests/*.test.js
node tests/browser.mjs
node tests/gallery.mjs
node tests/gallery.mjs matrix
node tests/upgrade.mjs
node tests/part1.mjs
node tests/preview.mjs
node tests/part2.mjs
node tests/coop2.mjs
```

The first command runs the simulation, model and socket tests using Node alone. Full progression tests accelerate encounters by resolving enemies or rounds directly. Separate combat tests exercise live movement, damage, guard timing and the opening wave. The upgrade check measures the animated character bounds, verifies pointer capture and camera yaw, and checks the shop, kick and corpse lifecycle in Chrome. The browser checks need Playwright on the Node module search path and Chrome. Set CHROME_PATH if Chrome is installed elsewhere. The tests launch their own local servers. Screenshots go to .work.

The arena uses the supplied arena_assets/dikhololo_night_1k.hdr for both the sky and filtered metal reflections. The preview test checks the HDR response, the PMREM texture, drag and keyboard turning in a sandboxed iframe, and capture denial, timeout and missing API behavior.

The matrix renders five views of each weapon and fists on each survivor. The Part 1 Chrome test exercises mouse travel beyond a full turn, pointer recapture, crouch, sprint, jump, reload, inspection and flying kicks. It uses two Chrome sessions to observe replicated poses. A test-only loadout grant allows a rifle check during the first Versus round.

The Part 2 Chrome suite compares exported joint positions with server samples, fires at an arm, inspects the animated reactions and effect lifetimes, checks the spatial audio signal and measures a moving 24-enemy encounter. It also simulates two complete 50-wave purchase routes and nine Versus rounds, resolving enemies directly to speed up those progression checks. The co-op fixture starts two clients on wave nine and observes the same arm separation, pounce, blast and round transition. These test fixtures change state only in their own temporary hosts.

Three.js r180 and ws 8.18.3 ship in vendor with their licenses. Barlow and Barlow Condensed ship under the SIL Open Font License in assets/fonts. No package download, Mixamo account or external audio program is required to play.
