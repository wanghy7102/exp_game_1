# Scoring

Status: **Approved** (block height unit and top-5 ranking persistence labeled **Proposed default**). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Scoring rule

- **Approved rule:** **One block higher = `+1` score.**
- Formula (using downward-positive canvas `y` coordinates):
  - `currentBlock = Math.floor((startBaselineY - playerFeetY) / blockHeightPx)`
  - `peakBlock = Math.max(peakBlock, currentBlock)`
  - `score = Math.max(0, peakBlock)`
- Score is **monotonically non-decreasing** within a run: descending onto lower platforms never reduces score, and climbing back over previously reached blocks awards `0` until reaching a strictly higher block.
- **Block height unit:** `blockHeightPx = 64` (**Proposed default**, matching `10` blocks per `640 px` viewport height in [Visual design](002-visual-design.md)).
- Stomping patrol enemies bounces the player upward without adding separate bonus points (only vertical block progress counts toward score in Climb mode).
- **Boss Rush mode:** Jumping height never awards score. Instead, each cleared 3-stage boss wave (`bossDefeated`) awards **`+1` score** (`Bosses: N`).

## Persistence, ranking, and validation

- **Proposed default persistence:** Local top-5 ranking via `localRanking(5)` and `StorageAdapter` in [src/storage/StorageAdapter.ts](../src/storage/StorageAdapter.ts) under versioned keys `exp-game-1:scores:v1` (Climb) and `exp-game-1:boss-rush-scores:v1` (Boss Rush). Rankings are strictly isolated between modes; the highest entry for the active mode serves as its displayed best score.
- **Validation:** Only non-negative safe integers (`Number.isSafeInteger(n) && n >= 0`) are accepted; invalid submissions throw `RangeError`, and invalid stored JSON falls back safely.
- **Ties:** Equal scores occupy separate slots in `localRanking` sorted descending (e.g., `[12, 12, 8]`).
- **Storage failure:** When `localStorage` throws or is blocked, `StorageAdapter` keeps updates in memory (`pending`) for the current session and returns `false` from `write()` without crashing gameplay.
- **Competing tabs:** `StorageAdapter.read()` reads fresh storage before writing so sequential updates from another tab remain visible. Concurrent simultaneous writes across two tabs are not atomic (documented limitation in [docs/architecture.md](../docs/architecture.md)).

## Boundary and failure cases

- Dying before climbing 1 full block records score `0`.
- Bouncy launch spanning `3` blocks in a single arc increments score by `+3` cleanly as `playerFeetY` crosses each block threshold.
- Corrupted/non-array/negative values in `exp-game-1:scores:v1` fall back to empty ranking `[]` without throwing.
- Restarting a run resets `score` and `peakBlock` to `0` without erasing persisted local best/ranking.

## Test layers and acceptance

- **Unit tests:** `ScoreTracker` monotonicity, multi-block Bouncy jump scoring, `0`-score immediate death, and `StorageAdapter`/`localRanking` validation, tie handling, corrupted JSON fallback, and sequential multi-tab read-before-write.
- **Integration tests:** Seeded replay via `tests/helpers/pilot.ts` asserting exact peak block score matches highest climbed block coordinate.
- **Browser tests (Playwright):** Verify HUD score increments by `+1` per climbed block, resets to `0` on restart, and persists best score across page reload.

## Cross-links

- [Product requirements](000-product-requirements.md)
- [Gameplay](001-gameplay.md)
- [UI navigation](005-ui-navigation.md)
- [Testing](008-testing.md)

## Acceptance checklist

- [x] Specify `+1` per block formula, monotonicity, ties, validation, storage fallback, and competing-tab behavior.
- [x] Implement `ScoreTracker` and wire `localRanking` persistence (M1/M3).

## Issue-sized tasks

1. **M1:** Implement `ScoreTracker` entity computing monotonic block height from `EventLoop` position updates.
2. **M3:** Wire `localRanking(5)` / best score display on `title` and `gameover` with reload and corrupted-storage tests.
