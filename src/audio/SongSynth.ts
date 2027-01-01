/**
 * Original 8-bar D-minor Climb battle synthesizer (150 BPM, 12.8 s seamless loop).
 * Also exports shared pure oscillator and LFSR noise helpers reused by BossRushSong.
 */

import {
  bassRootAtStep,
  chordAtStep,
  leadMelody,
  stepsPerBar,
  totalSteps,
} from "./SongScore";

const stepDurationSec = 0.1; // 150 BPM sixteenth note
const endpointFadeSamples = 64;
const maxOutputAmplitude = 0.9;
const warmLowPassHz = 1900;
const lfsrSeed = 0x6b2d;
const lfsrMask = 0x7fff;

const leadGain = 0.18;
const stabGain = 0.05;
const bassGain = 0.21;
const kickGain = 0.28;
const snareGain = 0.14;
const hatGain = 0.024;

const stabSteps = new Set([0, 3, 6, 8, 11, 14]);
const gallopSteps = new Set([0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15]);
const kickSteps = new Set([0, 3, 6, 8, 10, 14]);

/** Convert MIDI note number to frequency in Hz (A4 = 69 = 440 Hz). */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Sample a triangle oscillator in [-1, 1]. */
export function triangleWave(phase: number): number {
  const p = phase - Math.floor(phase);
  return 1 - 4 * Math.abs(p - 0.5);
}

/** Sample a softened sawtooth oscillator in [-1, 1] for warm brass bite. */
export function softSaw(phase: number): number {
  const p = phase - Math.floor(phase);
  return Math.tanh((p * 2 - 1) * 1.6);
}

/** Warm bass/stab oscillator blending triangle and sine fundamentals. */
export function warmBodyWave(phase: number): number {
  return 0.6 * triangleWave(phase) + 0.4 * Math.sin(phase * Math.PI * 2);
}

/** Advance a deterministic 15-bit LFSR noise generator returning -1 or 1. */
export function stepNoise(state: number): { next: number; sample: number } {
  const bit = ((state >> 0) ^ (state >> 1)) & 1;
  const next = ((state >> 1) | (bit << 14)) & lfsrMask;
  return { next, sample: bit === 1 ? 1 : -1 };
}

/** Punchy brass lead blending triangle, soft sawtooth, and sub-octave sine body (requires unwrapped phase). */
function brassLeadWave(phase: number): number {
  return (
    0.55 * triangleWave(phase) +
    0.3 * softSaw(phase) +
    0.15 * Math.sin(phase * Math.PI)
  );
}

/** Mix the punchy low-mid brass lead with sub-octave weight and subtle vibrato. */
function renderLead(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let cursorStep = 0;
  let phase = 0;
  for (const [midi, durSteps] of leadMelody) {
    const startSample = cursorStep * stepSamples;
    const len = durSteps * stepSamples;
    cursorStep += durSteps;
    if (midi <= 0) continue;
    const baseHz = midiToHz(midi);
    const hasVibrato = durSteps >= 3;
    for (let i = 0; i < len && startSample + i < out.length; i++) {
      const t = i / len;
      const env =
        Math.min(1, i / 90) * (1 - 0.3 * t) * Math.min(1, (len - i) / 180);
      const vibrato = hasVibrato
        ? 1 + 0.006 * Math.sin((2 * Math.PI * 5.5 * i) / sampleRateHz)
        : 1;
      phase += (baseHz * vibrato) / sampleRateHz;
      out[startSample + i] =
        (out[startSample + i] ?? 0) + brassLeadWave(phase) * leadGain * env;
    }
  }
}

/** Mix driving syncopated low-mid power-chord stabs. */
function renderPowerStabs(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  const len = Math.round(stepSamples * 1.4);
  for (let step = 0; step < totalSteps; step++) {
    if (!stabSteps.has(step % stepsPerBar)) continue;
    const freqs = chordAtStep(step).map(midiToHz);
    const phases = [0, 0, 0];
    const offset = step * stepSamples;
    for (let i = 0; i < len && offset + i < out.length; i++) {
      const t = i / len;
      const env = Math.min(1, i / 45) * Math.pow(1 - t, 1.9);
      let sum = 0;
      for (let c = 0; c < freqs.length; c++) {
        phases[c] = (phases[c] ?? 0) + (freqs[c] ?? 110) / sampleRateHz;
        sum += warmBodyWave(phases[c] ?? 0);
      }
      out[offset + i] = (out[offset + i] ?? 0) + sum * stabGain * env;
    }
  }
}

/** Mix galloping 16th-note bassline alternating deep roots and fifth accents. */
function renderGallopBass(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let phase = 0;
  for (let step = 0; step < totalSteps; step++) {
    const inBar = step % stepsPerBar;
    if (!gallopSteps.has(inBar)) continue;
    const root = bassRootAtStep(step);
    const fifthAccent = inBar % 4 === 3 || inBar === 14;
    const freq = midiToHz(root + (fifthAccent ? 7 : 0));
    const offset = step * stepSamples;
    for (let i = 0; i < stepSamples; i++) {
      const env = Math.min(1, i / 45) * Math.max(0.2, 1 - i / stepSamples);
      phase += freq / sampleRateHz;
      out[offset + i] =
        (out[offset + i] ?? 0) + warmBodyWave(phase) * bassGain * env;
    }
  }
}

/** Mix one deep punchy double-kick hit starting at sampleOffset. */
function mixKick(
  out: Float32Array,
  sampleOffset: number,
  sampleRateHz: number,
) {
  const len = Math.round(0.115 * sampleRateHz);
  let phase = 0;
  for (let i = 0; i < len && sampleOffset + i < out.length; i++) {
    const t = i / len;
    const freq = 125 * Math.pow(0.32, t);
    const env = Math.pow(1 - t, 1.7);
    phase += freq / sampleRateHz;
    out[sampleOffset + i] =
      (out[sampleOffset + i] ?? 0) +
      Math.sin(phase * Math.PI * 2) * kickGain * env;
  }
}

/** Mix one deterministic LFSR noise hit (punchy snare or closed hat). */
function mixNoiseHit(
  out: Float32Array,
  sampleOffset: number,
  durationSec: number,
  gain: number,
  sampleRateHz: number,
  seed: number,
): number {
  const len = Math.round(durationSec * sampleRateHz);
  let state = seed;
  for (let i = 0; i < len && sampleOffset + i < out.length; i++) {
    const t = i / len;
    const env = Math.pow(1 - t, 2.0);
    const step = stepNoise(state);
    state = step.next;
    out[sampleOffset + i] =
      (out[sampleOffset + i] ?? 0) + step.sample * gain * env;
  }
  return state;
}

/** Mix double-time kick, snare with Bar-8 roll fill, and driving 16th-note hats. */
function renderDrums(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let lfsr = lfsrSeed;
  for (let step = 0; step < totalSteps; step++) {
    const bar = Math.floor(step / stepsPerBar);
    const inBar = step % stepsPerBar;
    const offset = step * stepSamples;
    const isSnare = inBar === 4 || inBar === 12 || (bar === 7 && inBar >= 12);
    if (kickSteps.has(inBar)) mixKick(out, offset, sampleRateHz);
    if (isSnare) {
      lfsr = mixNoiseHit(out, offset, 0.085, snareGain, sampleRateHz, lfsr);
    }
    lfsr = mixNoiseHit(out, offset, 0.024, hatGain, sampleRateHz, lfsr);
  }
}

/** Apply a 1.9 kHz 1-pole low-pass warmth filter, soft-clip, and fade loop endpoints. */
function finalizeLoop(out: Float32Array, sampleRateHz: number) {
  const alpha = 1 - Math.exp((-2 * Math.PI * warmLowPassHz) / sampleRateHz);
  let filtered = 0;
  for (let i = 0; i < out.length; i++) {
    filtered += alpha * ((out[i] ?? 0) - filtered);
    out[i] = Math.tanh(filtered * 1.3) * maxOutputAmplitude;
  }
  const fadeLen = Math.min(endpointFadeSamples, Math.floor(out.length / 2));
  for (let i = 0; i < fadeLen; i++) {
    const gain = i / fadeLen;
    out[i] = (out[i] ?? 0) * gain;
    const tail = out.length - 1 - i;
    out[tail] = (out[tail] ?? 0) * gain;
  }
}

/**
 * Synthesize the complete 12.8 s (8-bar, 150 BPM) D-minor Climb battle
 * soundtrack as normalized mono PCM samples in [-1, 1].
 */
export function synthesizeSongSamples(sampleRateHz: number): Float32Array {
  const stepSamples = Math.round(stepDurationSec * sampleRateHz);
  const out = new Float32Array(totalSteps * stepSamples);
  renderLead(out, stepSamples, sampleRateHz);
  renderPowerStabs(out, stepSamples, sampleRateHz);
  renderGallopBass(out, stepSamples, sampleRateHz);
  renderDrums(out, stepSamples, sampleRateHz);
  finalizeLoop(out, sampleRateHz);
  return out;
}
