# Visual Design

Status: **Approved** (palette, dimensions, and art style details labeled **Proposed default**). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Logical dimensions and responsive scaling

- **Logical viewport:** `480×640` portrait (**Proposed default**, kept from M0 [src/config.ts](../src/config.ts)).
- **Vertical block grid:** `64 px` per block row (**Proposed default**, `10` blocks visible vertically); horizontal altitude grid lines and world-space block numbers were removed per owner request for a cleaner masonry backdrop.
- **Responsive scaling:** `Viewport.ts` preserves aspect ratio across desktop and mobile viewports with crisp pixel/geometric rendering, reserving safe-area space for HUD and mobile touch buttons without obscuring the player's climb.

## Render layer order (back to front)

1. Ascending altitude backdrop (`DrawBackdrop.ts` + `DrawCastle.ts`): original dark tower with world-locked stone masonry (`0..25` blocks) capped by a pixel-art castle roofline built from the same dark tower stone (`#0e192b` / `#132238`) with stepped stone corbels, recessed arrow slits, tapered watchtower quoins, stone-framed embrasure sills, and flanking watchtowers with fluttering pennants connecting seamlessly to the tower shaft below, 3-layer rolling pixel-art hills (`25..31` blocks), medium-deep cerulean/royal sky gradient with drifting parallax clouds (`31..131` blocks), and deep cosmic space with nebula ribbons, twinkling stars, and distant crescent moon/ringed planet landmarks (`131+` blocks); solid left/right tower walls frame all zones for unmistakable clamping boundaries
2. Subtle suspension chains on both sides of all platforms (lighter-than-background slate chains on Normal/Bouncy ledges, dark red chains on Dangerous spike platforms; solid at each platform, fading smoothly upward over `72 px` into the dark tower shaft, moving with platform drop-in and bouncy compression, and fading below the viewport)
3. Platforms (**Normal**, **Bouncy**, **Dangerous**)
4. Floating **Extra-Life Star** pickups
5. Patrol enemies
6. Player character (with clear landing/jump/fast-fall silhouette and post-rescue golden aura)
7. Transient effects and particles (skipped/toned down under reduced motion)
8. Unboxed in-game HUD (block score, best score, 2× player-icon extra-life counter, pause, mute) and on-screen touch controls (touch/mobile)
9. Accessible modal/screen overlays (`title`, `paused`, `gameover`)

## Contrast and non-color signifiers

Every interactive object must be recognizable by **shape/silhouette and iconography**, never by color alone:

- **Normal platform:** Flat solid ledge with subtle cap bevel. When carrying a localized surface spike patch (`24×9 px`), renders a crimson striped trim along the spiked segment topped with crisp silver spike triangles while keeping the stone cap on the safe portion.
- **Bouncy platform:** Distinct spring coil / upward chevron pad with brief compression/rebound animation on launch.
- **Dangerous platform:** Sharp upward spikes and vertical hazard bars along the body.
- **Patrol enemy:** Distinct body silhouette, directional eyes indicating patrol facing, and a flat readable top surface signifying stompable area.
- **Rolling spiked enemy (`roller`):** Curled-up spiky armored enemy creature (`28×28 px` body) with a slowly rotating crimson shell ringed by 8 broad, low-profile radial silver/red-tipped spikes on **all** sides including the top and 4 armor studs, framing an upright orange face with dark chin shade, angry furrowed directional eyes, glowing pupils, and a fanged scowl—clearly signaling both a living enemy and that it cannot be stomped. Shell rotation freezes to a static upright angle under reduced motion.
- **Extra-Life Star:** Floating golden 5-point star (`28×28 px`) with drop shadow, bright inner highlight, and sparkle accent (gentle vertical bob stopped under reduced motion; triggers a large 360° dual-ring starburst on pickup).
- **Splitting Bosses (`bossBig` / `bossMid`):** Distinct horned armored Big Boss (`68×56 px`) and spiked Medium Boss (`44×38 px`) with segmented HP bars overhead showing exact remaining hits (falling back to a bounded continuous proportional fill at very high Boss Rush HP counts so bars never overflow or collapse). Defeating the wave drops newly unlocked platforms smoothly layer by layer (bottom to top), gliding `30%` of a block (`19.2 px`) past rest before smoothly returning upward into place (instant placement under reduced motion).
- **Post-rescue aura:** Golden rectangular outline around the player (blinking every `4` ticks; steady solid border under reduced motion).
- **Rising bottom edge:** Subtle bottom hazard/vignette edge line reinforcing the rising fall-off boundary.
- **Solid tower walls:** Textured/bordered side columns matching exact physics clamping edges (`0` and `viewport.width`).

**Proposed default visual direction:** Original crisp pixel/geometric arcade style with strong figure-ground contrast (dark slate tower interior, bright neutral ledges, vivid teal/mint player, amber/spring-green bouncy pad, high-contrast red/orange spiked hazard). Final art and color palette provenance will be recorded in [art direction](../docs/art-direction.md) during M4.

## Reduced motion

- Defaults to OS `prefers-reduced-motion` via `Preferences` and `Viewport.ts`.
- User-toggleable in HUD/pause/title settings.
- When active: disables screen shake, full-screen flashes, and non-essential burst particles, while keeping crisp platform states, spike silhouettes, and instant position/score updates fully legible.

## Boundary and failure cases

- Narrow mobile portrait screen (`360×640` CSS px) or short landscape window: canvas scales cleanly inside the viewport without horizontal overflow or overlapping controls covering the playable center column.
- Reduced-motion toggled mid-run: active particles/shake stop cleanly without affecting physics state.
- Very high block counts (`1000+` blocks): HUD score counter stays aligned without overflowing or colliding with pause/mute controls.

## Test layers and acceptance

- **Unit tests:** `Viewport.ts` scaling and `Preferences` OS reduced-motion detection.
- **Browser / visual tests (Playwright):** Scope canvas captures to deterministic regions (full color/shape verification), verify mobile viewport layout without overflow, verify reduced-motion mode suppresses shake/flashes, and review diffs manually before updating snapshots in `tests/visual/`.
- **Manual polish check:** Inspect assets at actual play size and speed during M4/M9.

## Cross-links

- [Product requirements](000-product-requirements.md)
- [UI navigation](005-ui-navigation.md)
- [Art direction](../docs/art-direction.md)
- [Testing](008-testing.md)

## Acceptance checklist

- [x] Record logical dimensions, block grid, layer order, non-color signifiers, and reduced motion.
- [x] Create original sprites/tiles and record asset provenance in `docs/art-direction.md` (M4).
- [ ] Verify desktop, mobile, and reduced-motion visual baselines (M4/M9).

## Issue-sized tasks

1. **M4a:** Design original pixel/geometric sprites and silhouettes for player, Normal/Bouncy/Dangerous platforms, patrol enemy, and tower walls.
2. **M4b:** Add block altitude markers, bottom danger edge cue, and reduced-motion visual fallbacks.
3. **M4c:** Record asset provenance in `docs/art-direction.md` and capture scoped visual baselines.
