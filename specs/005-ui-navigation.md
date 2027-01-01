# UI Navigation

Status: **Approved** (panel copy and layout details labeled **Proposed default**). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Screens and transitions

`ScreenManager` (`src/ui/ScreenManager.ts`) manages one active panel at a time, clears buffered inputs once on each real transition, and moves focus to the newly shown panel (`tabIndex = -1`):

| Screen     | Controls & content                                                                                                                                                                                                               | Transitions                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `title`    | Game title, concise control hint (`WASD` / Arrows / Touch), `Play` button (Climb), `Boss Rush` button, `Mute` & `Reduced Motion` toggles, local Climb best (`Best: N`) & Boss Rush best (`Boss Rush Best: N`) displayed if `> 0` | `Play` / `Enter` → `playing` (Climb); `Boss Rush` → `playing` (Boss Rush)                      |
| `playing`  | Minimal HUD (`Score: N` or `Bosses: N`, active mode best score, player-icon extra-life counter, `Pause` button, `Mute` toggle) + on-screen touch controls on touch viewports                                                     | `Pause`/`P`/`Esc`/window blur → `paused`; fatal loss at `0` lives → `gameover`                 |
| `paused`   | `Resume` button, `Restart` button, `Mute` & `Reduced Motion` toggles, `Title` button                                                                                                                                             | `Resume`/`P`/`Esc` → `playing`; `Restart` → active mode (fresh run); `Title` → `title` (Climb) |
| `gameover` | Final `Score: N` or `Bosses: N` (`aria-live="polite"`), best score / new-best indicator, mode-isolated local top-5 list, `Restart` button, `Title` button                                                                        | `Restart` / `Enter` → active mode (fresh run); `Title` → `title` (Climb)                       |

## HUD layout and sightline

- Current block score and best score sit in the top-left corner; `Pause` and `Mute` icon buttons sit in the top-right corner.
- Keep the top HUD compact so upward sightline toward incoming platforms and enemies remains clear.
- On mobile touch viewports, bottom corners hold `Left`/`Right` and `Jump`/`Fast-fall` touch controls outside the primary central climb lane where practical.

## Accessibility and focus order

- Use semantic HTML landmarks (`main`, labeled controls, `aria-label` on icon/touch buttons).
- Visible high-contrast focus outlines for keyboard navigation on all panel and HUD buttons.
- Logical tab order: primary action first (`Play` / `Resume` / `Restart`), then secondary (`Title`), then toggles (`Mute`, `Reduced Motion`). Pressing `Enter` on Game Over triggers fresh `Restart`.
- Final score updates use `aria-live="polite"` on `gameover` without spamming screen readers on every block tick during `playing`.
- Never auto-resume from `paused` when regaining browser focus.

## Boundary and failure cases

- Transitioning to the already-active screen is a no-op (does not steal focus or re-clear input mid-action).
- Window `blur` while on `title` or `gameover` stays on `title` or `gameover` (does not show `paused`).
- Pressing `Restart` from `paused` or `gameover` resets simulation completely before transitioning to `playing` and clears any stale buffered actions.
- Screen reader / keyboard-only navigation: players can reach `Play`, `Resume`, `Restart`, `Mute`, and `Reduced Motion` using `Tab` + `Enter`/`Space`.

## Test layers and acceptance

- **Unit tests:** `screenManager` panel visibility, focus transfer on real transitions only, and single input-clear guarantee.
- **Browser tests (Playwright):** Exercise `title` → `playing` → `paused` (via `P`/`Esc` and blur) → `playing` → `gameover` → `Restart`, checking focus placement, `aria-live` announcement, keyboard button activation, and mobile touch control non-overlap.

## Cross-links

- [Product requirements](000-product-requirements.md)
- [Input controls](004-input-controls.md)
- [Visual design](002-visual-design.md)
- [Scoring](006-scoring.md)

## Acceptance checklist

- [x] Define screens, transitions, focus order, HUD placement, pause/restart, and accessible labels.
- [x] Implement accessible panels and verify transition/focus Playwright tests (M1/M3).

## Issue-sized tasks

1. **M1:** Build minimal `title`, `playing` HUD (score), and `gameover` panels wired to `ScreenManager`.
2. **M3:** Add `paused` panel, `Mute`/`Reduced Motion` toggles, focus-loss wiring, `aria-live` summary, and keyboard navigation tests.
