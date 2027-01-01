/**
 * Original 8-bar, 4-channel arcade chiptune soundtrack synthesizer (150 BPM, seamless loop).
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

const stepDurationSec = 0.1; // 150 BPM sixteenth note
const endpointFadeSamples = 64;
const maxOutputAmplitude = 0.9;
const lfsrSeed = 0x5a3c;
const lfsrMask = 0x7fff;

const leadGain = 0.12;
const arpGain = 0.04;
const bassGain = 0.14;
const kickGain = 0.24;
const snareGain = 0.14;
const hatGain = 0.05;

/** Convert MIDI note number to frequency in Hz (A4 = 69 = 440 Hz). */
function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Sample a variable-duty pulse oscillator in [-1, 1]. */
function pulseWave(phase: number, duty: number): number {
  return phase - Math.floor(phase) < duty ? 1 : -1;
}

/** Sample a triangle oscillator in [-1, 1]. */
function triangleWave(phase: number): number {
  const p = phase - Math.floor(phase);
  return 1 - 4 * Math.abs(p - 0.5);
}

/** Mix the 25% duty pulse lead melody with subtle vibrato on sustained notes. */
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
        Math.min(1, i / 120) * (1 - 0.35 * t) * Math.min(1, (len - i) / 260);
      const vibrato = hasVibrato
        ? 1 + 0.008 * Math.sin((2 * Math.PI * 5.5 * i) / sampleRateHz)
        : 1;
      phase += (baseHz * vibrato) / sampleRateHz;
      out[startSample + i] =
        (out[startSample + i] ?? 0) + pulseWave(phase, 0.25) * leadGain * env;
    }
  }
}

/** Mix shimmering 16th-note 12.5% pulse harmony arpeggios matching each bar's chord. */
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
      bar === 7 && slot === 3 ? bar8FourthTone : (chord[slot % 3] ?? 60);
    const freq = midiToHz(midi);
    const offset = step * stepSamples;
    for (let i = 0; i < stepSamples; i++) {
      const env = Math.min(1, i / 60) * Math.max(0, 1 - i / stepSamples);
      phase += freq / sampleRateHz;
      out[offset + i] =
        (out[offset + i] ?? 0) + pulseWave(phase, 0.125) * arpGain * env;
    }
  }
}

/** Mix bouncy 8th-note triangle octave bassline across the 8-bar progression. */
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
    const octaveUp = inBar % 4 === 2;
    const fifthWalk = inBar === 14;
    const midi = root + (fifthWalk ? 7 : octaveUp ? 12 : 0);
    const freq = midiToHz(midi);
    const offset = step * stepSamples;
    for (let i = 0; i < eighthSamples; i++) {
      const env = Math.min(1, i / 80) * Math.max(0.18, 1 - i / eighthSamples);
      phase += freq / sampleRateHz;
      out[offset + i] =
        (out[offset + i] ?? 0) + triangleWave(phase) * bassGain * env;
    }
  }
}

/** Advance a deterministic 15-bit LFSR noise generator returning a value in [-1, 1]. */
function stepNoise(state: number): { next: number; sample: number } {
  const bit = ((state >> 0) ^ (state >> 1)) & 1;
  const next = ((state >> 1) | (bit << 14)) & lfsrMask;
  return { next, sample: bit === 1 ? 1 : -1 };
}

/** Mix one pitch-drop sine kick hit starting at sampleOffset. */
function mixKick(
  out: Float32Array,
  sampleOffset: number,
  sampleRateHz: number,
) {
  const len = Math.round(0.11 * sampleRateHz);
  let phase = 0;
  for (let i = 0; i < len && sampleOffset + i < out.length; i++) {
    const t = i / len;
    const freq = 155 * Math.pow(0.28, t);
    const env = Math.pow(1 - t, 1.8);
    phase += freq / sampleRateHz;
    out[sampleOffset + i] =
      (out[sampleOffset + i] ?? 0) +
      Math.sin(phase * Math.PI * 2) * kickGain * env;
  }
}

/** Mix one deterministic LFSR noise hit (snare or closed hi-hat). */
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

/** Mix kick, snare, and off-beat closed hi-hats for driving arcade energy. */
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
      lfsr = mixNoiseHit(out, offset, 0.09, snareGain, sampleRateHz, lfsr);
    }
    if (isHat) {
      lfsr = mixNoiseHit(out, offset, 0.03, hatGain, sampleRateHz, lfsr);
    }
  }
}

/** Soft-clip and fade loop endpoints to guarantee click-free seamless looping. */
function finalizeLoop(out: Float32Array) {
  for (let i = 0; i < out.length; i++) {
    const sample = Math.tanh((out[i] ?? 0) * 1.15) * maxOutputAmplitude;
    out[i] = sample;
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
 * Synthesize the complete 12.8 s (8-bar, 150 BPM) original 4-channel arcade
 * chiptune soundtrack as normalized mono PCM samples in [-1, 1].
 */
export function synthesizeSongSamples(sampleRateHz: number): Float32Array {
  const stepSamples = Math.round(stepDurationSec * sampleRateHz);
  const out = new Float32Array(totalSteps * stepSamples);
  renderLead(out, stepSamples, sampleRateHz);
  renderArpeggio(out, stepSamples, sampleRateHz);
  renderBass(out, stepSamples, sampleRateHz);
  renderDrums(out, stepSamples, sampleRateHz);
  finalizeLoop(out);
  return out;
}
