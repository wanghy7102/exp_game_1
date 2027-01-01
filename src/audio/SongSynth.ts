/**
 * Original 8-bar, 4-channel warm lower-register arcade synth soundtrack (125 BPM, seamless loop).
 * Uses zero external assets and zero randomness (deterministic 15-bit LFSR percussion).
 */

import {
  bar8FourthTone,
  bassRootAtStep,
  chordAtStep,
  leadMelody,
  stepsPerBar,
  totalSteps,
} from "./SongScore";

const stepDurationSec = 0.12; // 125 BPM sixteenth note
const endpointFadeSamples = 64;
const maxOutputAmplitude = 0.9;
const warmLowPassHz = 2200;
const lfsrSeed = 0x5a3c;
const lfsrMask = 0x7fff;

const leadGain = 0.16;
const arpGain = 0.065;
const bassGain = 0.19;
const kickGain = 0.24;
const snareGain = 0.08;
const hatGain = 0.022;

/** Convert MIDI note number to frequency in Hz (A4 = 69 = 440 Hz). */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Sample a triangle oscillator in [-1, 1]. */
export function triangleWave(phase: number): number {
  const p = phase - Math.floor(phase);
  return 1 - 4 * Math.abs(p - 0.5);
}

/** Warm melodic blend of triangle and sine with zero harsh high harmonics. */
function warmLeadWave(phase: number): number {
  return 0.65 * triangleWave(phase) + 0.35 * Math.sin(phase * Math.PI * 2);
}

/** Smooth low-harmonic blend of sine and triangle for harmony and bass. */
function warmPadWave(phase: number): number {
  return 0.6 * Math.sin(phase * Math.PI * 2) + 0.4 * triangleWave(phase);
}

/** Mix the warm mid-register lead melody with gentle vibrato on sustained notes. */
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
        Math.min(1, i / 160) * (1 - 0.35 * t) * Math.min(1, (len - i) / 260);
      const vibrato = hasVibrato
        ? 1 + 0.005 * Math.sin((2 * Math.PI * 5 * i) / sampleRateHz)
        : 1;
      phase += (baseHz * vibrato) / sampleRateHz;
      out[startSample + i] =
        (out[startSample + i] ?? 0) + warmLeadWave(phase) * leadGain * env;
    }
  }
}

/** Mix soft 16th-note harmony arpeggios matching each bar's mid-low chord. */
function renderArpeggio(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let phase = 0;
  for (let step = 0; step < totalSteps; step++) {
    const chord = chordAtStep(step);
    const bar = Math.floor(step / stepsPerBar);
    const slot = step % 4;
    const midi =
      bar === 7 && slot === 3 ? bar8FourthTone : (chord[slot % 3] ?? 48);
    const freq = midiToHz(midi);
    const offset = step * stepSamples;
    for (let i = 0; i < stepSamples; i++) {
      const env = Math.min(1, i / 60) * Math.max(0, 1 - i / stepSamples);
      phase += freq / sampleRateHz;
      out[offset + i] =
        (out[offset + i] ?? 0) + warmPadWave(phase) * arpGain * env;
    }
  }
}

/** Mix deep 8th-note root-and-fifth bassline across the 8-bar progression. */
function renderBass(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let phase = 0;
  const eighthSamples = stepSamples * 2;
  for (let step = 0; step < totalSteps; step += 2) {
    const inBar = step % stepsPerBar;
    const root = bassRootAtStep(step);
    const fifthStep = inBar === 14 || inBar % 4 === 2;
    const midi = root + (fifthStep ? 7 : 0);
    const freq = midiToHz(midi);
    const offset = step * stepSamples;
    for (let i = 0; i < eighthSamples; i++) {
      const env = Math.min(1, i / 80) * Math.max(0.22, 1 - i / eighthSamples);
      phase += freq / sampleRateHz;
      out[offset + i] =
        (out[offset + i] ?? 0) + warmPadWave(phase) * bassGain * env;
    }
  }
}

/** Advance a deterministic 15-bit LFSR noise generator returning -1 or 1. */
export function stepNoise(state: number): { next: number; sample: number } {
  const bit = ((state >> 0) ^ (state >> 1)) & 1;
  const next = ((state >> 1) | (bit << 14)) & lfsrMask;
  return { next, sample: bit === 1 ? 1 : -1 };
}

/** Mix one deep, round pitch-drop sine kick hit starting at sampleOffset. */
function mixKick(
  out: Float32Array,
  sampleOffset: number,
  sampleRateHz: number,
) {
  const len = Math.round(0.12 * sampleRateHz);
  let phase = 0;
  for (let i = 0; i < len && sampleOffset + i < out.length; i++) {
    const t = i / len;
    const freq = 115 * Math.pow(0.36, t);
    const env = Math.pow(1 - t, 1.8);
    phase += freq / sampleRateHz;
    out[sampleOffset + i] =
      (out[sampleOffset + i] ?? 0) +
      Math.sin(phase * Math.PI * 2) * kickGain * env;
  }
}

/** Mix one deterministic LFSR noise hit (soft snare or light closed hi-hat). */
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
    const env = Math.pow(1 - t, 2.2);
    const step = stepNoise(state);
    state = step.next;
    out[sampleOffset + i] =
      (out[sampleOffset + i] ?? 0) + step.sample * gain * env;
  }
  return state;
}

/** Mix deep kick, soft snare, and light off-beat hi-hats. */
function renderDrums(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let lfsr = lfsrSeed;
  for (let step = 0; step < totalSteps; step++) {
    const inBar = step % stepsPerBar;
    const offset = step * stepSamples;
    const isKick = inBar === 0 || inBar === 8 || inBar === 10;
    const isSnare = inBar === 4 || inBar === 12;
    const isHat = inBar % 2 === 1;
    if (isKick) mixKick(out, offset, sampleRateHz);
    if (isSnare) {
      lfsr = mixNoiseHit(out, offset, 0.075, snareGain, sampleRateHz, lfsr);
    }
    if (isHat) {
      lfsr = mixNoiseHit(out, offset, 0.022, hatGain, sampleRateHz, lfsr);
    }
  }
}

/** Apply a gentle 1-pole low-pass warmth filter, soft-clip, and fade loop endpoints. */
function finalizeLoop(out: Float32Array, sampleRateHz: number) {
  const alpha = 1 - Math.exp((-2 * Math.PI * warmLowPassHz) / sampleRateHz);
  let filtered = 0;
  for (let i = 0; i < out.length; i++) {
    filtered += alpha * ((out[i] ?? 0) - filtered);
    out[i] = Math.tanh(filtered * 1.15) * maxOutputAmplitude;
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
 * Synthesize the complete 15.36 s (8-bar, 125 BPM) warm lower-register 4-channel
 * arcade synth soundtrack as normalized mono PCM samples in [-1, 1].
 */
export function synthesizeSongSamples(sampleRateHz: number): Float32Array {
  const stepSamples = Math.round(stepDurationSec * sampleRateHz);
  const out = new Float32Array(totalSteps * stepSamples);
  renderLead(out, stepSamples, sampleRateHz);
  renderArpeggio(out, stepSamples, sampleRateHz);
  renderBass(out, stepSamples, sampleRateHz);
  renderDrums(out, stepSamples, sampleRateHz);
  finalizeLoop(out, sampleRateHz);
  return out;
}
