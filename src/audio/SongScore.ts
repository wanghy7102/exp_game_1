/**
 * Original 8-bar lower-register arcade synth score data (125 BPM, 128 sixteenth steps = 15.36 s).
 * Chord progression: Am | F | C | G | Am | Dm | F -> G | E7
 */

/** Note event expressed as [MIDI note (0 = rest), duration in 16th-note steps]. */
export type MelodyNote = readonly [midi: number, steps: number];

export const stepsPerBar = 16;
export const totalSteps = 128;

/** Warm mid-register heroic climbing hook (MIDI 56–72, G#3–C5; totals 128 steps = 8 bars). */
export const leadMelody: readonly MelodyNote[] = [
  // Bar 1 (Am)
  [57, 2],
  [60, 2],
  [64, 3],
  [62, 1],
  [60, 2],
  [59, 2],
  [57, 2],
  [0, 2],
  // Bar 2 (F)
  [65, 2],
  [64, 2],
  [60, 3],
  [62, 1],
  [64, 2],
  [60, 2],
  [57, 2],
  [0, 2],
  // Bar 3 (C)
  [67, 2],
  [64, 2],
  [60, 2],
  [62, 2],
  [64, 3],
  [67, 1],
  [72, 2],
  [69, 2],
  // Bar 4 (G)
  [67, 3],
  [64, 1],
  [62, 2],
  [59, 2],
  [62, 4],
  [59, 2],
  [0, 2],
  // Bar 5 (Am)
  [69, 2],
  [67, 2],
  [64, 2],
  [60, 2],
  [64, 3],
  [67, 1],
  [69, 4],
  // Bar 6 (Dm)
  [72, 2],
  [69, 2],
  [65, 2],
  [62, 2],
  [65, 2],
  [69, 2],
  [67, 2],
  [65, 2],
  // Bar 7 (F -> G)
  [65, 2],
  [69, 2],
  [67, 2],
  [65, 2],
  [67, 2],
  [71, 2],
  [69, 2],
  [67, 2],
  // Bar 8 (E7 turnaround back to Am)
  [68, 2],
  [64, 2],
  [71, 2],
  [68, 2],
  [64, 2],
  [62, 2],
  [59, 2],
  [56, 2],
];

/** Warm mid-low bar chord voicings (MIDI 38–55) for harmony arpeggio. */
const barChords: readonly (readonly [number, number, number])[] = [
  [45, 48, 52], // Am
  [41, 45, 48], // F
  [48, 52, 55], // C
  [43, 47, 50], // G
  [45, 48, 52], // Am
  [38, 41, 45], // Dm
  [41, 45, 48], // F (half-bar overridden below with G)
  [40, 44, 47], // E7
];

const bar7SecondHalfChord: readonly [number, number, number] = [43, 47, 50];
export const bar8FourthTone = 50; // D3 color tone on E7
const bassRoots: readonly number[] = [45, 41, 48, 43, 45, 38, 41, 40];
const bar7SecondHalfRoot = 43;

/** Return active chord triad for a given 16th-note step index. */
export function chordAtStep(step: number): readonly [number, number, number] {
  const bar = Math.floor(step / stepsPerBar);
  if (bar === 6 && step % stepsPerBar >= 8) return bar7SecondHalfChord;
  return barChords[bar] ?? [45, 48, 52];
}

/** Return active bass root MIDI note for a given 16th-note step index. */
export function bassRootAtStep(step: number): number {
  const bar = Math.floor(step / stepsPerBar);
  if (bar === 6 && step % stepsPerBar >= 8) return bar7SecondHalfRoot;
  return bassRoots[bar] ?? 45;
}
