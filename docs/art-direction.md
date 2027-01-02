# Art direction

## Logical dimensions and palette

- **Resolution:** `480×640` portrait logical canvas scaled with `Phaser.Scale.FIT` (`pixelArt: true`).
- **Palette (high figure-ground contrast on dark slate interior):**
  - Tower background (`0..25` blocks): `#0e192b` with subtle world-locked masonry `#132238`; castle roofline shares the `#0e192b` / `#132238` stone body with `#16263f` mortar corbels/quoins, `#243b5e` rim, `#375682` bevel, `#08111f` arrow slits, and `#7a293c` turret pennants
  - Hills zone (`25..31` blocks): far ridge `#1b4d5c`, mid ridge `#1d5c46`, near ridge `#154034`
  - Sky zone (`31..131` blocks): horizon `#265d8c` → mid `#1b4678` → upper `#0d2047`, clouds `#376fa0` / highlight `#4b85b5`
  - Space zone (`131+` blocks): void `#050712`, nebula `#171133` / `#10243d`, stars `#dbe9f7` / `#fff3b0`, ringed planet `#394b7a` / `#7a8ec2`, moon `#c9d7eb`
  - Platform suspension chains (lighter than background/masonry, dimmer than ledges): outer ring/anchor `#1c2f4d`, inner link `#2a4369` (Normal/Bouncy); dark red outer ring/anchor `#521b26`, inner link `#732735` (Dangerous)
  - Solid brick walls (`6 px` rails aligned to physics bounds): `#243b5e`, mortar `#16263f`, edge `#5c85b8`
  - **Normal** platform: `#8ea9c4`, cap `#dbe9f7`, shadow `#4f6885`
  - **Bouncy** pad: `#1f6b4b`, cap `#62f5a9`, chevron `#d8ffe8`
  - **Dangerous** spikes: base `#631f28`, stripes `#ff6b6b`, spikes `#d4dbe3` / tips `#ffe4e4`
  - **Patrol enemy:** body `#e67e36`, shadow `#a14d1c`, flat stompable crown `#ffd166`, eyes `#140d09`
  - **Rolling spiked enemy (`roller`):** face `#e67e36`, chin shade `#3a1c28`, shell rim `#7d2938`, armor studs `#ff6b6b`, eyes `#140d09` / pupils `#fff3b0`, radial spikes `#d4dbe3` / tips `#ffe4e4`
  - **Player:** body `#72ebd9`, shade `#3ba89a`, tuft/trail `#b7fff4`, dead `#7e8f9e`, eyes `#081321`
  - **Extra-Life Star deck & pickup:** Full-width Normal stone deck (`#8ea9c4` / `#dbe9f7` / `#4f6885`), floating golden 5-point star (`#ffd166` body, `#fff3b0` inner highlight & sparkle, `#c28a1d` drop shadow) with a large 360° dual-ring starburst (`#ffd166`, `#fff3b0`, `#72ebd9`) on pickup
  - **Splitting Bosses:** Horned armored `bossBig` (`#9b3b62` / `#5c1d38` / `#d96b94`, gold horns) and spiked `bossMid` (`#d96b38` / `#873818`, gold crest) with segmented HP bars (`#16263f` bg, `#ff6b6b` fill)
  - Rising bottom danger edge: `#4d1720` band / `#ff6b6b` line
  - Dust particles: `#b7cde4`

## Non-color signifiers & silhouettes

- **Normal:** Flat beveled stone ledge with vertical brick seams.
- **Bouncy:** Spring cap with upward chevron signifier and brief compression flash on bounce.
- **Dangerous:** Alternating vertical hazard bars topped with sharp upward triangles (`9 px` protruding visual tips give intentional upward hitbox forgiveness above `platform.y`).
- **Patrol enemy:** Flat bright crown indicating stompable top, animated alternating feet, directional eyes.
- **Rolling spiked enemy (`roller`):** Curled-up spiky armored creature with a slowly rotating 8-spike shell of broad, low-profile spikes (including across the top), 4 rim armor studs, angry furrowed directional eyes with glowing pupils, and a fanged scowl (shell freezes upright under reduced motion).
- **Player:** Vertical explorer silhouette with eyes tracking velocity and speed lines during fast-fall.

## Motion limits

- Defaults to OS `prefers-reduced-motion: reduce` via `Preferences` and `watchMotion()`.
- When reduced motion is active, `VisualEffects` clears and suppresses all dust/spark particles, bounce compression flashes, and micro-shake offsets immediately without altering simulation state.

## Asset provenance inventory

| Asset                                                                                                                                    | Source / Creator                             | License                                              | Permitted uses                         | Transformations                                                       | AI assistance                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| Procedural tower graphics (`src/rendering/GameRenderer.ts`, `src/rendering/DrawPrimitives.ts`, `src/rendering/Effects.ts`)               | Original in-repo TypeScript rendering code   | Private repository (unlicensed; all rights reserved) | Project preview & archive distribution | Runtime Phaser Canvas primitives                                      | Generated with AI coding assistant under owner direction |
| System monospace font (`index.html`, HUD/UI)                                                                                             | Operating system / browser default monospace | System font (not bundled)                            | Display only                           | None                                                                  | None                                                     |
| Procedural synth audio (`src/audio/AudioManager.ts`, `src/audio/WebAudioBank.ts`, `src/audio/SynthCues.ts`, `src/audio/SoundEffects.ts`) | Original in-repo PCM synthesis               | Private repository (unlicensed; all rights reserved) | Project preview & archive distribution | Runtime mono 11.025 kHz Web Audio PCM buffers (WAV data URL fallback) | Generated with AI coding assistant under owner direction |
| Store cover art (`docs/itch-io/cover.png`, `630×500`)                                                                                    | Original in-repo Canvas artwork              | Private repository (unlicensed; all rights reserved) | Store listing preview                  | Rendered from game palette at `630×500`                               | Generated with AI coding assistant under owner direction |

## Presentation review (M9)

- **Figure-ground contrast:** `#72ebd9` player, `#62f5a9` bouncy cap, `#ff6b6b`/`#ffe4e4` spikes, and `#e67e36`/`#ffd166` patrol enemy remain clearly separable against the `#0e192b` slate interior and `#132238` masonry without relying solely on hue.
- **Typography & spacing:** System monospace labels (`11 px`) align cleanly beside `6 px` brick walls at 5-block intervals (historical M9 review; world-space altitude lines and labels were later removed in #52); HUD buttons keep `>= 44 px` touch targets with zero canvas overlap on desktop (`960×800`) and mobile (`390×844`).
- **Motion & accessibility:** `prefers-reduced-motion: reduce` defaults the UI to `Motion: Reduced` (verified via Playwright) and clears/suppresses particles, bounce compression, and micro-shake immediately.
- **Audio mix:** Cooldown (`45 ms`), hard-landing gate (`>= 500 px/s`), standalone pause-safe `die`/`ui` cues, and blur/mute teardown verified in unit tests; physical speaker clipping check remains deferred to M10 hardware review.
- **Code hygiene:** Stateless draw routines extracted into `src/rendering/DrawPrimitives.ts`; ESLint passes with 0 errors and 0 warnings.

## Evidence

- Verified desktop (`960×800`), mobile (`390×844`, `hasTouch: true`), and OS `prefers-reduced-motion: reduce` default/override via Playwright (`npm run check`) and live preview (`http://127.0.0.1:5173/`).
