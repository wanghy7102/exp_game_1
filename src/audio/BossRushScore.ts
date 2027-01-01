/**
 * Original 8-bar E-minor epic Boss Rush score (187.5 BPM, 128 sixteenth steps = 10.24 s).
 * Progression: Em | C | D | Bm -> B7 | Em | C | Am -> B7 | Em -> B7
 */

import type { MelodyNote } from "./SongScore";

export const bossRushStepsPerBar = 16;
export const bossRushTotalSteps = 128;

/** Fast, epic low-mid battle melody (B3–B4, MIDI 59–71; totals 128 steps = 8 bars). */
export const bossRushLeadMelody: readonly MelodyNote[] = [
  // Bar 1 (Em)
  [64, 1],
  [0, 1],
  [64, 1],
  [66, 1],
  [67, 2],
  [71, 2],
  [69, 2],
  [67, 2],
  [66, 1],
  [67, 1],
  [69, 1],
  [66, 1],
  // Bar 2 (C)
  [67, 1],
  [0, 1],
  [67, 1],
  [69, 1],
  [71, 2],
  [69, 2],
  [67, 2],
  [64, 2],
  [67, 1],
  [64, 1],
  [60, 1],
  [64, 1],
  // Bar 3 (D)
  [66, 1],
  [0, 1],
  [66, 1],
  [67, 1],
  [69, 2],
  [71, 2],
  [69, 2],
  [66, 2],
  [62, 1],
  [66, 1],
  [69, 1],
  [66, 1],
  // Bar 4 (Bm -> B7)
  [71, 2],
  [69, 2],
  [67, 2],
  [66, 2],
  [67, 1],
  [66, 1],
  [64, 1],
  [63, 1],
  [66, 2],
  [63, 2],
  // Bar 5 (Em)
  [71, 1],
  [0, 1],
  [71, 1],
  [69, 1],
  [67, 2],
  [71, 2],
  [69, 1],
  [67, 1],
  [66, 1],
  [67, 1],
  [69, 2],
  [67, 2],
  // Bar 6 (C)
  [67, 2],
  [71, 2],
  [69, 2],
  [67, 2],
  [64, 1],
  [67, 1],
  [69, 1],
  [71, 1],
  [69, 2],
  [67, 2],
  // Bar 7 (Am -> B7)
  [69, 1],
  [0, 1],
  [69, 1],
  [67, 1],
  [66, 2],
  [64, 2],
  [66, 1],
  [0, 1],
  [66, 1],
  [67, 1],
  [69, 1],
  [67, 1],
  [66, 1],
  [63, 1],
  // Bar 8 (Em -> B7 turnaround back to Em)
  [64, 1],
  [67, 1],
  [71, 1],
  [67, 1],
  [66, 1],
  [69, 1],
  [71, 1],
  [69, 1],
  [67, 1],
  [66, 1],
  [64, 1],
  [63, 1],
  [66, 1],
  [63, 1],
  [59, 1],
  [63, 1],
];

type Triad = readonly [number, number, number];

const emChord: Triad = [40, 43, 47];
const cChord: Triad = [36, 40, 43];
const dChord: Triad = [38, 42, 45];
const bmChord: Triad = [35, 38, 42];
const b7Chord: Triad = [35, 39, 42];
const amChord: Triad = [33, 36, 40];

/** Half-bar low-mid orchestral chord voicings (MIDI 33–47). */
const halfBarChords: readonly Triad[] = [
  emChord,
  emChord,
  cChord,
  cChord,
  dChord,
  dChord,
  bmChord,
  b7Chord,
  emChord,
  emChord,
  cChord,
  cChord,
  amChord,
  b7Chord,
  emChord,
  b7Chord,
];

/** Half-bar driving bass roots matching the E-minor progression. */
const halfBarRoots: readonly number[] = [
  40, 40, 36, 36, 38, 38, 35, 35, 40, 40, 36, 36, 33, 35, 40, 35,
];

/** Return active low-mid orchestral triad for a given 16th-note step index. */
export function bossRushChordAtStep(step: number): Triad {
  const halfBar = Math.floor(step / 8);
  return halfBarChords[halfBar] ?? emChord;
}

/** Return active driving bass root MIDI note for a given 16th-note step index. */
export function bossRushBassRootAtStep(step: number): number {
  const halfBar = Math.floor(step / 8);
  return halfBarRoots[halfBar] ?? 40;
}
