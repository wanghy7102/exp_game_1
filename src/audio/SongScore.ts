/**
 * Original 8-bar D-minor battle score for Climb mode (150 BPM, 128 sixteenth steps = 12.8 s).
 * Progression: Dm | Bb | Gm | A7 | Dm | C | Bb -> C | A7
 */

/** Note event expressed as [MIDI note (0 = rest), duration in 16th-note steps]. */
export type MelodyNote = readonly [midi: number, steps: number];

export const stepsPerBar = 16;
export const totalSteps = 128;

/** Punchy low-mid baritone/alto battle hook (G3–A4, MIDI 55–69; totals 128 steps = 8 bars). */
export const leadMelody: readonly MelodyNote[] = [
  // Bar 1 (Dm)
  [62, 2],
  [65, 2],
  [69, 2],
  [67, 2],
  [65, 2],
  [64, 2],
  [62, 2],
  [60, 2],
  // Bar 2 (Bb)
  [62, 2],
  [58, 2],
  [62, 2],
  [65, 2],
  [67, 3],
  [65, 1],
  [62, 2],
  [0, 2],
  // Bar 3 (Gm)
  [55, 2],
  [58, 2],
  [62, 2],
  [67, 2],
  [65, 2],
  [64, 2],
  [62, 2],
  [58, 2],
  // Bar 4 (A7)
  [57, 2],
  [61, 2],
  [64, 2],
  [67, 2],
  [65, 2],
  [64, 2],
  [61, 2],
  [57, 2],
  // Bar 5 (Dm)
  [62, 1],
  [0, 1],
  [62, 1],
  [64, 1],
  [65, 2],
  [62, 2],
  [69, 2],
  [67, 2],
  [65, 2],
  [64, 2],
  // Bar 6 (C)
  [60, 1],
  [0, 1],
  [60, 1],
  [62, 1],
  [64, 2],
  [60, 2],
  [67, 2],
  [65, 2],
  [64, 2],
  [62, 2],
  // Bar 7 (Bb -> C)
  [58, 2],
  [62, 2],
  [65, 2],
  [62, 2],
  [60, 2],
  [64, 2],
  [67, 2],
  [64, 2],
  // Bar 8 (A7 turnaround back to Dm)
  [69, 2],
  [67, 2],
  [65, 2],
  [64, 2],
  [65, 2],
  [64, 2],
  [62, 2],
  [61, 2],
];

/** Low-mid power chord voicings (MIDI 38–50) for syncopated battle stabs. */
const barChords: readonly (readonly [number, number, number])[] = [
  [38, 45, 50], // Dm
  [38, 46, 50], // Bb
  [43, 46, 50], // Gm
  [40, 45, 49], // A7
  [38, 45, 50], // Dm
  [40, 43, 48], // C
  [38, 46, 50], // Bb (second half shifts to C)
  [40, 45, 49], // A7
];

const bar7SecondHalfChord: readonly [number, number, number] = [40, 43, 48];
const bassRoots: readonly number[] = [38, 34, 43, 45, 38, 36, 34, 45];
const bar7SecondHalfRoot = 36;

/** Return active low-mid power chord triad for a given 16th-note step index. */
export function chordAtStep(step: number): readonly [number, number, number] {
  const bar = Math.floor(step / stepsPerBar);
  if (bar === 6 && step % stepsPerBar >= 8) return bar7SecondHalfChord;
  return barChords[bar] ?? [38, 45, 50];
}

/** Return active driving bass root MIDI note for a given 16th-note step index. */
export function bassRootAtStep(step: number): number {
  const bar = Math.floor(step / stepsPerBar);
  if (bar === 6 && step % stepsPerBar >= 8) return bar7SecondHalfRoot;
  return bassRoots[bar] ?? 38;
}
