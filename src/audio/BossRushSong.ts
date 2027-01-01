/**
 * Fast, epic 4-channel E-minor Boss Rush synthesizer (187.5 BPM, 10.24 s seamless loop).
 * Zero external assets and zero randomness (deterministic 15-bit LFSR percussion).
 */

import {
  bossRushBassRootAtStep,
  bossRushChordAtStep,
  bossRushLeadMelody,
  bossRushStepsPerBar,
  bossRushTotalSteps,
} from "./BossRushScore";
import {
  midiToHz,
  softSaw,
  stepNoise,
  triangleWave,
  warmBodyWave,
} from "./SongSynth";

const stepDurationSec = 0.08; // 187.5 BPM sixteenth note
const endpointFadeSamples = 64;
const maxOutputAmplitude = 0.92;
const warmLowPassHz = 2100;
const lfsrSeed = 0x4f91;

const leadGain = 0.19;
const chordGain = 0.055;
const bassGain = 0.2;
const kickGain = 0.28;
const tomGain = 0.22;
const snareGain = 0.15;
const hatGain = 0.025;

const kickSteps = new Set([0, 2, 3, 6, 8, 10, 11, 14]);
const tomFillHz: ReadonlyMap<number, number> = new Map([
  [8, 110],
  [10, 92],
  [12, 76],
]);

/** Epic brass/guitar lead with sub-octave sine body (requires unwrapped phase). */
function epicLeadWave(phase: number): number {
  return (
    0.45 * triangleWave(phase) +
    0.35 * softSaw(phase) +
    0.2 * Math.sin(phase * Math.PI)
  );
}

/** Mix the fast low-mid epic lead melody with vibrato on held notes. */
function renderEpicLead(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let cursorStep = 0;
  let phase = 0;
  for (const [midi, durSteps] of bossRushLeadMelody) {
    const startSample = cursorStep * stepSamples;
    const len = durSteps * stepSamples;
    cursorStep += durSteps;
    if (midi <= 0) continue;
    const baseHz = midiToHz(midi);
    const hasVibrato = durSteps >= 2;
    for (let i = 0; i < len && startSample + i < out.length; i++) {
      const t = i / len;
      const env =
        Math.min(1, i / 70) * (1 - 0.25 * t) * Math.min(1, (len - i) / 140);
      const vibrato = hasVibrato
        ? 1 + 0.006 * Math.sin((2 * Math.PI * 6 * i) / sampleRateHz)
        : 1;
      phase += (baseHz * vibrato) / sampleRateHz;
      out[startSample + i] =
        (out[startSample + i] ?? 0) + epicLeadWave(phase) * leadGain * env;
    }
  }
}

/** Mix heavy half-bar low-brass orchestral power-chord swells. */
function renderEpicChords(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  const halfBarSteps = 8;
  const len = stepSamples * halfBarSteps;
  for (let step = 0; step < bossRushTotalSteps; step += halfBarSteps) {
    const freqs = bossRushChordAtStep(step).map(midiToHz);
    const phases = [0, 0, 0];
    const offset = step * stepSamples;
    for (let i = 0; i < len && offset + i < out.length; i++) {
      const t = i / len;
      const env = Math.min(1, i / 200) * Math.max(0.25, 1 - 0.65 * t);
      let sum = 0;
      for (let c = 0; c < freqs.length; c++) {
        phases[c] = (phases[c] ?? 0) + (freqs[c] ?? 110) / sampleRateHz;
        sum += warmBodyWave(phases[c] ?? 0);
      }
      out[offset + i] = (out[offset + i] ?? 0) + sum * chordGain * env;
    }
  }
}

/** Mix nonstop 16th-note double-time root/fifth power bass. */
function renderEpicBass(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let phase = 0;
  for (let step = 0; step < bossRushTotalSteps; step++) {
    const inBar = step % bossRushStepsPerBar;
    const root = bossRushBassRootAtStep(step);
    const fifthAccent = inBar % 4 === 2 || inBar % 4 === 3;
    const freq = midiToHz(root + (fifthAccent ? 7 : 0));
    const offset = step * stepSamples;
    for (let i = 0; i < stepSamples; i++) {
      const env = Math.min(1, i / 35) * Math.max(0.25, 1 - i / stepSamples);
      phase += freq / sampleRateHz;
      out[offset + i] =
        (out[offset + i] ?? 0) + warmBodyWave(phase) * bassGain * env;
    }
  }
}

/** Mix one pitch-swept drum hit (double-kick or descending timpani/tom). */
function mixPitchedDrum(
  out: Float32Array,
  sampleOffset: number,
  startHz: number,
  ratio: number,
  durationSec: number,
  gain: number,
  sampleRateHz: number,
) {
  const len = Math.round(durationSec * sampleRateHz);
  let phase = 0;
  for (let i = 0; i < len && sampleOffset + i < out.length; i++) {
    const t = i / len;
    const freq = startHz * Math.pow(ratio, t);
    const env = Math.pow(1 - t, 1.7);
    phase += freq / sampleRateHz;
    out[sampleOffset + i] =
      (out[sampleOffset + i] ?? 0) + Math.sin(phase * Math.PI * 2) * gain * env;
  }
}

/** Mix one deterministic LFSR noise hit (snare or tight closed hi-hat). */
function mixEpicNoise(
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

/** Mix double-pedal boss drums with Bar-4 snare fill and Bar-8 timpani/snare finale. */
function renderEpicDrums(
  out: Float32Array,
  stepSamples: number,
  sampleRateHz: number,
) {
  let lfsr = lfsrSeed;
  for (let step = 0; step < bossRushTotalSteps; step++) {
    const bar = Math.floor(step / bossRushStepsPerBar);
    const inBar = step % bossRushStepsPerBar;
    const offset = step * stepSamples;
    const isSnare =
      inBar === 4 ||
      inBar === 12 ||
      (bar === 3 && inBar >= 14) ||
      (bar === 7 && inBar >= 12);
    if (kickSteps.has(inBar)) {
      mixPitchedDrum(out, offset, 130, 0.31, 0.1, kickGain, sampleRateHz);
    }
    const tomHz = bar === 7 ? tomFillHz.get(inBar) : undefined;
    if (tomHz !== undefined) {
      mixPitchedDrum(out, offset, tomHz, 0.72, 0.16, tomGain, sampleRateHz);
    }
    if (isSnare) {
      lfsr = mixEpicNoise(out, offset, 0.075, snareGain, sampleRateHz, lfsr);
    }
    lfsr = mixEpicNoise(out, offset, 0.02, hatGain, sampleRateHz, lfsr);
  }
}

/** Apply a 2.1 kHz 1-pole low-pass warmth filter, soft-clip, and fade loop endpoints. */
function finalizeEpicLoop(out: Float32Array, sampleRateHz: number) {
  const alpha = 1 - Math.exp((-2 * Math.PI * warmLowPassHz) / sampleRateHz);
  let filtered = 0;
  for (let i = 0; i < out.length; i++) {
    filtered += alpha * ((out[i] ?? 0) - filtered);
    out[i] = Math.tanh(filtered * 1.35) * maxOutputAmplitude;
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
 * Synthesize the complete 10.24 s (8-bar, 187.5 BPM) epic E-minor Boss Rush
 * soundtrack as normalized mono PCM samples in [-1, 1].
 */
export function synthesizeBossRushSongSamples(
  sampleRateHz: number,
): Float32Array {
  const stepSamples = Math.round(stepDurationSec * sampleRateHz);
  const out = new Float32Array(bossRushTotalSteps * stepSamples);
  renderEpicLead(out, stepSamples, sampleRateHz);
  renderEpicChords(out, stepSamples, sampleRateHz);
  renderEpicBass(out, stepSamples, sampleRateHz);
  renderEpicDrums(out, stepSamples, sampleRateHz);
  finalizeEpicLoop(out, sampleRateHz);
  return out;
}
