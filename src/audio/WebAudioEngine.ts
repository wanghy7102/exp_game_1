export type AudioContextCtor = new () => AudioContext;

export interface AudioBufferSpec {
  readonly samples: Float32Array;
  readonly volume: number;
}

export interface ActiveVoice {
  readonly ctx: AudioContext;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

type WindowWithAudio = Window & {
  AudioContext?: AudioContextCtor;
  webkitAudioContext?: AudioContextCtor;
};

/** Resolve the standard or Safari-prefixed AudioContext constructor if available. */
export function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithAudio;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/** Build a NotAllowedError rejection when AudioContext cannot enter running state. */
export const notAllowed = (msg: string): Error =>
  Object.assign(new Error(msg), { name: "NotAllowedError" });

/** Read AudioContext running state via a helper so TS does not over-narrow across await. */
export const isContextRunning = (ctx: AudioContext): boolean =>
  ctx.state === "running";

/** Safely stop and disconnect a source/gain node pair. */
export function stopVoice(voice: ActiveVoice, shouldStop = true) {
  voice.source.onended = null;
  try {
    if (shouldStop) voice.source.stop();
  } catch {
    /* Node may already have stopped. */
  }
  voice.source.disconnect();
  voice.gain.disconnect();
}

/** Create and connect a source -> gain -> destination voice pair from PCM samples. */
export function createVoice(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  loop: boolean,
): ActiveVoice {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(gain);
  gain.connect(ctx.destination);
  return { ctx, source, gain };
}

/** Ensure a running AudioContext, calling resume() only when suspended/interrupted. */
export async function ensureRunningContext(
  engine: WebAudioEngine,
  isStale: () => boolean,
): Promise<AudioContext | null> {
  if (engine.isDisposed()) return null;
  const ctx = engine.ensureContext();
  if (!ctx) throw notAllowed("AudioContext unavailable");
  if (isContextRunning(ctx)) return ctx;
  await ctx.resume();
  if (engine.isDisposed() || isStale()) return null;
  if (!isContextRunning(ctx)) throw notAllowed("AudioContext could not resume");
  return ctx;
}

/** Own a lazy, self-healing AudioContext and buffer cache for one scene. */
export class WebAudioEngine {
  private ctx: AudioContext | null = null;
  private buffers = new WeakMap<Float32Array, AudioBuffer>();
  private disposed = false;

  /** Configure the PCM sample rate (Hz) and AudioContext factory. */
  constructor(
    private readonly sampleRateHz: number,
    private readonly ContextCtor: AudioContextCtor,
  ) {}

  /** Return true once this engine has been permanently disposed. */
  isDisposed(): boolean {
    return this.disposed;
  }

  /** Return the active AudioContext, creating or recreating it if unexpectedly closed. */
  ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx && this.ctx.state === "closed") {
      this.ctx = null;
      this.buffers = new WeakMap<Float32Array, AudioBuffer>();
    }
    if (!this.ctx) this.ctx = new this.ContextCtor();
    return this.ctx;
  }

  /** Report whether the underlying AudioContext is actively running. */
  isRunning(): boolean {
    return !this.disposed && this.ctx !== null && isContextRunning(this.ctx);
  }

  /** Return the cached AudioBuffer for a PCM array on the supplied context. */
  getBuffer(ctx: AudioContext, samples: Float32Array): AudioBuffer {
    const cached = this.buffers.get(samples);
    if (cached) return cached;
    const buffer = ctx.createBuffer(1, samples.length, this.sampleRateHz);
    buffer.getChannelData(0).set(samples);
    this.buffers.set(samples, buffer);
    return buffer;
  }

  /** Release cached buffers and close the owned AudioContext on scene teardown. */
  dispose() {
    this.disposed = true;
    this.buffers = new WeakMap<Float32Array, AudioBuffer>();
    const current = this.ctx;
    this.ctx = null;
    if (current && current.state !== "closed") {
      void current.close().catch(() => undefined);
    }
  }
}
