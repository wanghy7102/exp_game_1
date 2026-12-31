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

export type Waveform = "sine" | "square" | "triangle";

interface ToneSpec {
  readonly startHz: number;
  readonly endHz: number;
  readonly durationSec: number;
  readonly volume: number;
  readonly wave: Waveform;
}

const sampleRateHz = 11_025;
const wavHeaderBytes = 44;
const bytesPerSample = 2;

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
  let binary = "";
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i] ?? 0);
  return `data:audio/wav;base64,${btoa(binary)}`;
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

/** Synthesize a subtle 1.6 s looping arpeggio bed for background music. */
export function synthesizeAmbientLoop(): string {
  const notes = [220, 261.63, 329.63, 293.66];
  const noteSec = 0.4;
  const noteSamples = Math.round(noteSec * sampleRateHz);
  const out = new Float32Array(notes.length * noteSamples);
  for (let n = 0; n < notes.length; n++) {
    const freq = notes[n] ?? 220;
    const tone = synthesizeTone({
      startHz: freq,
      endHz: freq,
      durationSec: noteSec,
      volume: 0.06,
      wave: "triangle",
    });
    out.set(tone, n * noteSamples);
  }
  return encodeWavDataUrl(out);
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

/** Generate all original HTMLAudioElement cues plus the subtle ambient loop. */
export function createSynthAudioBank(): {
  music: HTMLMediaElement;
  cues: Record<CueName, HTMLMediaElement>;
} {
  const makeAudio = (src: string, volume: number) => {
    const el = new Audio(src);
    el.preload = "auto";
    el.volume = volume;
    return el;
  };
  return {
    music: makeAudio(synthesizeAmbientLoop(), 0.5),
    cues: {
      jump: makeAudio(encodeWavDataUrl(synthesizeTone(cueSpecs.jump)), 0.8),
      bounce: makeAudio(
        encodeWavDataUrl(synthesizeTone(cueSpecs.bounce)),
        0.85,
      ),
      land: makeAudio(encodeWavDataUrl(synthesizeTone(cueSpecs.land)), 0.6),
      stomp: makeAudio(encodeWavDataUrl(synthesizeTone(cueSpecs.stomp)), 0.75),
      best: makeAudio(encodeWavDataUrl(synthesizeTone(cueSpecs.best)), 0.8),
      extraLife: makeAudio(
        encodeWavDataUrl(synthesizeTone(cueSpecs.extraLife)),
        0.85,
      ),
      rescue: makeAudio(encodeWavDataUrl(synthesizeTone(cueSpecs.rescue)), 0.9),
      bossClear: makeAudio(
        encodeWavDataUrl(synthesizeTone(cueSpecs.bossClear)),
        0.9,
      ),
      die: makeAudio(encodeWavDataUrl(synthesizeTone(cueSpecs.die)), 0.8),
      ui: makeAudio(encodeWavDataUrl(synthesizeTone(cueSpecs.ui)), 0.5),
    },
  };
}
