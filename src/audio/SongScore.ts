/**
 * Original 8-bar arcade chiptune score data (150 BPM, 128 sixteenth steps = 12.8 s).
 * Chord progression: Am | F | C | G | Am | Dm | F -> G | E7
 */

/** Note event expressed as [MIDI note (0 = rest), duration in 16th-note steps]. */
export type MelodyNote = readonly [midi: number, steps: number];

export const stepsPerBar = 16;
export const totalSteps = 128;

/** Original upbeat heroic climbing hook (totals 128 steps = 8 bars). */
export const leadMelody: readonly MelodyNote[] = [
  // Bar 1 (Am)
  [69, 2],
  [72, 2],
  [76, 3],
  [74, 1],
  [72, 2],
  [71, 2],
  [69, 2],
  [0, 2],
  // Bar 2 (F)
  [77, 2],
  [76, 2],
  [72, 3],
  [74, 1],
  [76, 2],
  [72, 2],
  [69, 2],
  [0, 2],
  // Bar 3 (C)
  [79, 2],
  [76, 2],
  [72, 2],
  [74, 2],
  [76, 3],
  [79, 1],
  [84, 2],
  [81, 2],
  // Bar 4 (G)
  [79, 3],
  [76, 1],
  [74, 2],
  [71, 2],
  [74, 4],
  [71, 2],
  [0, 2],
  // Bar 5 (Am)
  [81, 2],
  [79, 2],
  [76, 2],
  [72, 2],
  [76, 3],
  [79, 1],
  [81, 4],
  // Bar 6 (Dm)
  [86, 2],
  [84, 2],
  [81, 2],
  [77, 2],
  [74, 2],
  [77, 2],
  [81, 2],
  [79, 2],
  // Bar 7 (F -> G)
  [77, 2],
  [81, 2],
  [84, 2],
  [81, 2],
  [79, 2],
  [83, 2],
  [86, 2],
  [83, 2],
  // Bar 8 (E7 turnaround back to Am)
  [80, 2],
  [76, 2],
  [83, 2],
  [80, 2],
  [76, 2],
  [74, 2],
  [71, 2],
  [68, 2],
];

/** Bar chord voicings (low, mid, high MIDI) for harmony arpeggio & octave bass. */
const barChords: readonly (readonly [number, number, number])[] = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [60, 64, 67], // C
  [55, 59, 62], // G
  [57, 60, 64], // Am
  [50, 53, 57], // Dm
  [53, 57, 60], // F (half-bar overridden below with G)
  [52, 56, 59], // E7
];

const bar7SecondHalfChord: readonly [number, number, number] = [55, 59, 62];
export const bar8FourthTone = 62; // D4 color tone on E7
const bassRoots: readonly number[] = [45, 41, 48, 43, 45, 38, 41, 40];
const bar7SecondHalfRoot = 43;

/** Return active chord triad for a given 16th-note step index. */
export function chordAtStep(step: number): readonly [number, number, number] {
  const bar = Math.floor(step / stepsPerBar);
  if (bar === 6 && step % stepsPerBar >= 8) return bar7SecondHalfChord;
  return barChords[bar] ?? [57, 60, 64];
}

/** Return active bass root MIDI note for a given 16th-note step index. */
export function bassRootAtStep(step: number): number {
  const bar = Math.floor(step / stepsPerBar);
  if (bar === 6 && step % stepsPerBar >= 8) return bar7SecondHalfRoot;
  return bassRoots[bar] ?? 45;
}
