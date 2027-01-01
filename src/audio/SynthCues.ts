import type { PlayableAudio } from "./AudioManager";
import { synthesizeBossRushSongSamples } from "./BossRushSong";
import { synthesizeSongSamples } from "./SongSynth";
import { createWebAudioBank, getAudioContextCtor } from "./WebAudioBank";

export type CueName =
  | "jump"
  | "bounce"
  | "land"
  | "stomp"
  | "best"
  | "extraLife"
  | "rescue"
  | "bossClear"
  | "die"
  | "ui";

export interface SynthAudioBank {
  readonly music: PlayableAudio;
  readonly bossRushMusic?: PlayableAudio;
  readonly cues: Record<CueName, PlayableAudio>;
}

export type Waveform = "sine" | "square" | "triangle";

interface ToneSpec {
  readonly startHz: number;
  readonly endHz: number;
  readonly durationSec: number;
  readonly volume: number;
  readonly wave: Waveform;
}

const sampleRateHz = 22_050;
const wavHeaderBytes = 44;
const bytesPerSample = 2;
const binaryChunkSize = 8192;

/** Encode normalized [-1, 1] mono samples into a base64 PCM WAV data URL. */
export function encodeWavDataUrl(
  samples: Float32Array,
  sampleRate = sampleRateHz,
): string {
  const dataBytes = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(wavHeaderBytes + dataBytes);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(
      wavHeaderBytes + i * bytesPerSample,
      Math.round(clamped * 32_767),
      true,
    );
  }
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += binaryChunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + binaryChunkSize)));
  }
  return `data:audio/wav;base64,${btoa(chunks.join(""))}`;
}

/** Sample one waveform oscillator at phase [0, 1). */
function osc(phase: number, wave: Waveform): number {
  const p = phase - Math.floor(phase);
  if (wave === "square") return p < 0.5 ? 1 : -1;
  if (wave === "triangle") return 1 - 4 * Math.abs(p - 0.5);
  return Math.sin(p * Math.PI * 2);
}

/** Synthesize a swept tone with short attack/release envelope to avoid clicks. */
export function synthesizeTone(spec: ToneSpec): Float32Array {
  const count = Math.max(1, Math.round(spec.durationSec * sampleRateHz));
  const out = new Float32Array(count);
  let phase = 0;
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const freq = spec.startHz + (spec.endHz - spec.startHz) * t;
    const attack = Math.min(1, t / 0.05);
    const release = Math.min(1, (1 - t) / 0.25);
    out[i] = osc(phase, spec.wave) * spec.volume * Math.min(attack, release);
    phase += freq / sampleRateHz;
  }
  return out;
}

/** Synthesize normalized PCM samples for the 8-bar looping warm synth soundtrack. */
export function synthesizeAmbientLoopSamples(): Float32Array {
  return synthesizeSongSamples(sampleRateHz);
}

/** Synthesize the 8-bar looping warm synth soundtrack encoded as a WAV data URL. */
export function synthesizeAmbientLoop(): string {
  return encodeWavDataUrl(synthesizeAmbientLoopSamples());
}

/** Synthesize normalized PCM samples for the 8-bar looping Boss Rush battle soundtrack. */
export function synthesizeBossRushLoopSamples(): Float32Array {
  return synthesizeBossRushSongSamples(sampleRateHz);
}

const cueSpecs: Record<CueName, ToneSpec> = {
  jump: {
    startHz: 260,
    endHz: 540,
    durationSec: 0.11,
    volume: 0.22,
    wave: "triangle",
  },
  bounce: {
    startHz: 320,
    endHz: 880,
    durationSec: 0.18,
    volume: 0.26,
    wave: "sine",
  },
  land: {
    startHz: 150,
    endHz: 80,
    durationSec: 0.07,
    volume: 0.16,
    wave: "triangle",
  },
  stomp: {
    startHz: 420,
    endHz: 200,
    durationSec: 0.13,
    volume: 0.28,
    wave: "square",
  },
  best: {
    startHz: 523.25,
    endHz: 783.99,
    durationSec: 0.22,
    volume: 0.24,
    wave: "sine",
  },
  extraLife: {
    startHz: 440,
    endHz: 880,
    durationSec: 0.28,
    volume: 0.24,
    wave: "triangle",
  },
  rescue: {
    startHz: 330,
    endHz: 990,
    durationSec: 0.34,
    volume: 0.28,
    wave: "sine",
  },
  bossClear: {
    startHz: 392,
    endHz: 784,
    durationSec: 0.32,
    volume: 0.28,
    wave: "triangle",
  },
  die: {
    startHz: 300,
    endHz: 95,
    durationSec: 0.3,
    volume: 0.24,
    wave: "triangle",
  },
  ui: {
    startHz: 600,
    endHz: 520,
    durationSec: 0.05,
    volume: 0.12,
    wave: "sine",
  },
};

const musicVolume = 0.58;
const bossRushMusicVolume = 0.64;

const cueVolumes: Record<CueName, number> = {
  jump: 0.8,
  bounce: 0.85,
  land: 0.6,
  stomp: 0.75,
  best: 0.8,
  extraLife: 0.85,
  rescue: 0.9,
  bossClear: 0.9,
  die: 0.8,
  ui: 0.5,
};

/** Build PCM WAV HTMLAudioElements as fallback when Web Audio is unavailable. */
function createHtmlAudioBank(
  musicSamples: Float32Array,
  bossRushSamples: Float32Array,
  cueSamples: Record<CueName, Float32Array>,
): SynthAudioBank {
  const makeAudio = (src: string, volume: number) => {
    const el = new Audio(src);
    el.preload = "auto";
    el.volume = volume;
    return el;
  };
  const makeCue = (name: CueName) =>
    makeAudio(encodeWavDataUrl(cueSamples[name]), cueVolumes[name]);
  return {
    music: makeAudio(encodeWavDataUrl(musicSamples), musicVolume),
    bossRushMusic: makeAudio(
      encodeWavDataUrl(bossRushSamples),
      bossRushMusicVolume,
    ),
    cues: {
      jump: makeCue("jump"),
      bounce: makeCue("bounce"),
      land: makeCue("land"),
      stomp: makeCue("stomp"),
      best: makeCue("best"),
      extraLife: makeCue("extraLife"),
      rescue: makeCue("rescue"),
      bossClear: makeCue("bossClear"),
      die: makeCue("die"),
      ui: makeCue("ui"),
    },
  };
}

/** Synthesize all one-shot gameplay and UI sound effect buffers. */
function synthesizeCueSamples(): Record<CueName, Float32Array> {
  return {
    jump: synthesizeTone(cueSpecs.jump),
    bounce: synthesizeTone(cueSpecs.bounce),
    land: synthesizeTone(cueSpecs.land),
    stomp: synthesizeTone(cueSpecs.stomp),
    best: synthesizeTone(cueSpecs.best),
    extraLife: synthesizeTone(cueSpecs.extraLife),
    rescue: synthesizeTone(cueSpecs.rescue),
    bossClear: synthesizeTone(cueSpecs.bossClear),
    die: synthesizeTone(cueSpecs.die),
    ui: synthesizeTone(cueSpecs.ui),
  };
}

/** Generate original synth cues and soundtracks via Web Audio (with WAV fallback). */
export function createSynthAudioBank(): SynthAudioBank {
  const musicSamples = synthesizeAmbientLoopSamples();
  const bossRushSamples = synthesizeBossRushLoopSamples();
  const cueSamples = synthesizeCueSamples();
  const ContextCtor = getAudioContextCtor();
  if (!ContextCtor) {
    return createHtmlAudioBank(musicSamples, bossRushSamples, cueSamples);
  }
  const spec = (name: CueName) => ({
    samples: cueSamples[name],
    volume: cueVolumes[name],
  });
  return createWebAudioBank({
    sampleRate: sampleRateHz,
    music: { samples: musicSamples, volume: musicVolume },
    bossRushMusic: { samples: bossRushSamples, volume: bossRushMusicVolume },
    cues: {
      jump: spec("jump"),
      bounce: spec("bounce"),
      land: spec("land"),
      stomp: spec("stomp"),
      best: spec("best"),
      extraLife: spec("extraLife"),
      rescue: spec("rescue"),
      bossClear: spec("bossClear"),
      die: spec("die"),
      ui: spec("ui"),
    },
    createContext: ContextCtor,
  });
}
