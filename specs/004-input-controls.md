# Input Controls

Status: **Approved** (auxiliary aliases and buffer timings labeled **Proposed default**). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Desktop keyboard bindings (`KeyboardAdapter`)

Uses physical `KeyboardEvent.code` so layouts remain consistent across regions:

| Domain action | Bound codes                                             | Notes                                                                     |
| ------------- | ------------------------------------------------------- | ------------------------------------------------------------------------- |
| `moveLeft`    | `KeyA`, `ArrowLeft`                                     | Held movement; alias release preserves action if other alias remains held |
| `moveRight`   | `KeyD`, `ArrowRight`                                    | Held movement; opposing left+right cancels to `0`                         |
| `jump`        | `KeyW`, `ArrowUp`, `Space` (**Proposed default** alias) | Fresh press triggers/buffers jump; release cuts upward velocity           |
| `fastFall`    | `KeyS`, `ArrowDown`                                     | Held while airborne increases downward gravity                            |
| `pause`       | `KeyP`, `Escape` (**Proposed default**)                 | Toggles `playing` ↔ `paused`                                              |

- Browser shortcuts (`Meta`, `Ctrl`, `Alt`), IME composition (`isComposing`), and editable/button focus targets remain reserved and unblocked.
- Key repeat (`e.repeat`) never generates fresh jump presses.

## Mobile on-screen touch controls (`TouchAdapter`)

Implements `InputProvider` alongside `KeyboardAdapter` and feeds the same `EventLoop` actions:

- **Controls:** On-screen `Left`, `Right`, `Jump`, `Fast-fall` buttons during `playing`, plus HUD `Pause` button.
- **Ergonomics:** Minimum `44×44` CSS px tap targets with `touch-action: none` and `user-select: none` to prevent accidental zooming/scrolling/text selection.
- **Multi-touch:** Tracks active `pointerId` per button so players can hold `Left`/`Right` with one thumb while tapping `Jump` or holding `Fast-fall` with the other.
- **Visibility:** Displayed on coarse-pointer / touch viewports (**Proposed default:** auto-shown when `pointer: coarse` or touch active, with optional toggle in settings so desktop mouse users keep an uncluttered viewport).
- **Clean release:** Releases all held touch actions on `pointerup`, `pointercancel`, `lostpointercapture`, window `blur`, and screen transitions.

## Buffering, clearing, and focus loss

- `InputManager` buffers fresh `jump` presses (**Proposed default:** `100 ms` / 6 ticks) so pressing jump slightly before landing executes seamlessly on touchdown.
- Buffers and held-action state clear once on pause, focus loss, resume, screen transition, and restart.
- Losing window focus (`blur` or `document.hidden`) releases all active aliases, clears buffers, and pauses simulation; regaining focus **never** auto-resumes.

## Boundary and failure cases

- **Alias overlap:** Holding both `KeyA` and `ArrowLeft` then releasing `KeyA` keeps `moveLeft` active until `ArrowLeft` releases.
- **Opposing directions:** Holding `moveLeft` + `moveRight` simultaneously produces zero net horizontal velocity until one releases.
- **Held key across death:** Holding `W`/`Up`/`Space` when dying must not trigger Restart on Game Over or auto-jump when the player clicks Restart.
- **Mid-hold `pointercancel`:** Receiving `pointercancel` on a touch button releases that pointer cleanly without sticking movement left/right.
- **Focus inside UI button:** Pressing `Space`/`Enter` while a HUD/panel button is focused activates the button natively rather than hijacking it for gameplay jump.

## Test layers and acceptance

- **Unit tests:** `KeyboardAdapter` alias tracking/repeat/reserved shortcuts, `TouchAdapter` multi-touch `pointerId` tracking/`pointercancel`, and `InputManager` buffer expiration/clearing.
- **Browser tests (Playwright):**
  - Desktop keyboard movement, jump buffering, alias overlap, blur pause + no auto-resume, and teardown.
  - Mobile touch viewport (`pointer: coarse` / touch emulation) simultaneous Left+Jump multi-touch and `pointercancel` release.

## Cross-links

- [Product requirements](000-product-requirements.md)
- [Gameplay](001-gameplay.md)
- [UI navigation](005-ui-navigation.md)
- [Testing](008-testing.md)

## Acceptance checklist

- [x] Map `WASD`, Arrow keys, proposed aliases, and mobile on-screen touch controls.
- [x] Define buffering, clearing, focus loss, multi-touch, and alias boundary cases.
- [x] Implement `TouchAdapter` and verify desktop + mobile browser tests (M1/M3).

## Issue-sized tasks

1. **M1:** Wire `KeyboardAdapter` (`WASD`, Arrows, `Space` jump, `P`/`Esc` pause) with `InputManager` buffering and clearing.
2. **M3:** Implement `TouchAdapter` multi-touch buttons (`>= 44×44` CSS px, `touch-action: none`) and Playwright mobile touch tests.
