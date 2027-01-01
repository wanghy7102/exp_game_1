import type { PlayableAudio } from "./AudioManager";
import {
  createVoice,
  ensureRunningContext,
  getAudioContextCtor,
  isContextRunning,
  notAllowed,
  stopVoice,
  WebAudioEngine,
  type ActiveVoice,
  type AudioBufferSpec,
  type AudioContextCtor,
} from "./WebAudioEngine";

export { getAudioContextCtor, type AudioBufferSpec, type AudioContextCtor };

export interface WebAudioBankConfig<K extends string> {
  /** Sample rate in Hz for all PCM buffers in this bank. */
  readonly sampleRate: number;
  readonly music: AudioBufferSpec;
  readonly bossRushMusic?: AudioBufferSpec;
  readonly cues: Record<K, AudioBufferSpec>;
  readonly createContext?: AudioContextCtor;
}

/** Looping background music track backed by WebAudioEngine. */
class WebAudioMusicTrack implements PlayableAudio {
  loop = true;
  onended: ((ev: Event) => unknown) | null = null;
  private playing = false;
  private savedOffsetSec = 0;
  private startedAtSec = 0;
  private active: ActiveVoice | null = null;
  private playGen = 0;
  private readonly durationSec: number;

  /** Create a looping music track using normalized PCM samples and sample rate (Hz). */
  constructor(
    private readonly engine: WebAudioEngine,
    private readonly spec: AudioBufferSpec,
    sampleRateHz: number,
  ) {
    this.durationSec =
      sampleRateHz > 0 ? spec.samples.length / sampleRateHz : 0;
  }

  /** True when paused, stopped, or the AudioContext is suspended/interrupted/closed. */
  get paused(): boolean {
    return !this.playing || !this.engine.isRunning() || this.active === null;
  }

  /** Current playback position in seconds, wrapped to loop duration. */
  get currentTime(): number {
    if (!this.active || !this.playing || !this.engine.isRunning()) {
      return this.savedOffsetSec;
    }
    return this.wrapOffset(
      this.savedOffsetSec + (this.active.ctx.currentTime - this.startedAtSec),
    );
  }

  /** Seek or rewind the saved offset in seconds (takes effect on next play when paused). */
  set currentTime(value: number) {
    this.savedOffsetSec = this.wrapOffset(value);
  }

  /** Resume AudioContext if needed and begin looping playback from savedOffsetSec. */
  async play(): Promise<void> {
    if (this.engine.isDisposed()) return;
    const gen = ++this.playGen;
    this.playing = true;
    const isStale = () => gen !== this.playGen || !this.playing;
    let ctx: AudioContext | null;
    try {
      ctx = await ensureRunningContext(this.engine, isStale);
    } catch (error) {
      if (gen === this.playGen) this.playing = false;
      throw error;
    }
    if (
      !ctx ||
      this.engine.isDisposed() ||
      isStale() ||
      this.active?.ctx === ctx
    )
      return;
    this.clearVoice();
    this.startVoice(ctx);
  }

  /** Save offset and stop the active looping voice. */
  pause() {
    this.playGen++;
    if (this.playing) this.savedOffsetSec = this.currentTime;
    this.playing = false;
    this.clearVoice();
  }

  /** Stop playback, rewind offset, and dispose the shared AudioContext. */
  dispose() {
    this.pause();
    this.savedOffsetSec = 0;
    this.engine.dispose();
  }

  /** Wrap finite offsets into [0, durationSec); non-finite or non-positive map to 0. */
  private wrapOffset(value: number): number {
    if (!Number.isFinite(value) || value <= 0 || this.durationSec <= 0) {
      return 0;
    }
    return value % this.durationSec;
  }

  /** Start a new looping voice on the running AudioContext with cleanup on failure. */
  private startVoice(ctx: AudioContext) {
    const buffer = this.engine.getBuffer(ctx, this.spec.samples);
    const voice = createVoice(ctx, buffer, this.spec.volume, this.loop);
    this.active = voice;
    this.startedAtSec = ctx.currentTime;
    voice.source.onended = () => {
      if (this.active !== voice) return;
      this.active = null;
      stopVoice(voice, false);
      this.onended?.(new Event("ended"));
    };
    try {
      voice.source.start(0, this.wrapOffset(this.savedOffsetSec));
    } catch (error) {
      this.active = null;
      this.playing = false;
      stopVoice(voice, false);
      throw error;
    }
  }

  /** Stop and clear the active looping voice if present. */
  private clearVoice() {
    if (!this.active) return;
    const voice = this.active;
    this.active = null;
    stopVoice(voice);
  }
}

/** Polyphonic one-shot cue track backed by WebAudioEngine. */
class WebAudioCueTrack implements PlayableAudio {
  loop = false;
  currentTime = 0;
  onended: ((ev: Event) => unknown) | null = null;
  private readonly activeVoices = new Set<ActiveVoice>();
  private playGen = 0;

  /** Create a one-shot cue track using normalized PCM samples and gain. */
  constructor(
    private readonly engine: WebAudioEngine,
    private readonly spec: AudioBufferSpec,
  ) {}

  /** True when no live voices remain on an open AudioContext. */
  get paused(): boolean {
    this.pruneClosedVoices();
    return this.activeVoices.size === 0;
  }

  /** Play a fresh voice immediately if running, or after resuming AudioContext. */
  play(): Promise<void> {
    if (this.engine.isDisposed()) return Promise.resolve();
    const gen = ++this.playGen;
    const ctx = this.engine.ensureContext();
    if (!ctx) return Promise.reject(notAllowed("AudioContext unavailable"));
    if (isContextRunning(ctx)) {
      this.spawnVoice(ctx);
      return Promise.resolve();
    }
    return ensureRunningContext(this.engine, () => gen !== this.playGen).then(
      (runningCtx) => {
        if (runningCtx) this.spawnVoice(runningCtx);
      },
    );
  }

  /** Stop and disconnect all active voice instances for this cue. */
  pause() {
    this.playGen++;
    for (const voice of [...this.activeVoices]) {
      this.activeVoices.delete(voice);
      stopVoice(voice);
    }
  }

  /** Drop voices owned by an AudioContext that closed without firing onended. */
  private pruneClosedVoices() {
    for (const voice of [...this.activeVoices]) {
      if (voice.ctx.state !== "closed") continue;
      this.activeVoices.delete(voice);
      stopVoice(voice, false);
    }
  }

  /** Create and start an overlapping one-shot voice with cleanup on failure. */
  private spawnVoice(ctx: AudioContext) {
    this.pruneClosedVoices();
    const buffer = this.engine.getBuffer(ctx, this.spec.samples);
    const voice = createVoice(ctx, buffer, this.spec.volume, false);
    this.activeVoices.add(voice);
    voice.source.onended = () => {
      if (!this.activeVoices.delete(voice)) return;
      stopVoice(voice, false);
      if (this.activeVoices.size === 0) this.onended?.(new Event("ended"));
    };
    try {
      voice.source.start(0);
    } catch (error) {
      this.activeVoices.delete(voice);
      stopVoice(voice, false);
      throw error;
    }
  }
}

/** Build a scene-scoped Web Audio music and polyphonic cue bank. */
export function createWebAudioBank<K extends string>(
  config: WebAudioBankConfig<K>,
): {
  music: PlayableAudio;
  bossRushMusic?: PlayableAudio;
  cues: Record<K, PlayableAudio>;
} {
  const ContextCtor = config.createContext ?? getAudioContextCtor();
  if (!ContextCtor) {
    throw new Error("AudioContext is not available in this environment");
  }
  const engine = new WebAudioEngine(config.sampleRate, ContextCtor);
  const music = new WebAudioMusicTrack(engine, config.music, config.sampleRate);
  const bossRushMusic = config.bossRushMusic
    ? new WebAudioMusicTrack(engine, config.bossRushMusic, config.sampleRate)
    : undefined;
  const cues = {} as Record<K, PlayableAudio>;
  for (const name of Object.keys(config.cues) as K[]) {
    cues[name] = new WebAudioCueTrack(engine, config.cues[name]);
  }
  return { music, bossRushMusic, cues };
}
