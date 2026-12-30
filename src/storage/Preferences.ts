import { StorageAdapter } from "./StorageAdapter";
export type Preferences = { muted: boolean; reducedMotion: boolean | null };
/** Null follows the operating system until the player selects an override. */
export function preferences() {
  return new StorageAdapter(
    "exp-game-1:preferences:v1",
    (v): v is Preferences =>
      typeof v === "object" &&
      v !== null &&
      "muted" in v &&
      typeof v.muted === "boolean" &&
      "reducedMotion" in v &&
      (v.reducedMotion === null || typeof v.reducedMotion === "boolean"),
    () => ({ muted: false, reducedMotion: null }),
  );
}
