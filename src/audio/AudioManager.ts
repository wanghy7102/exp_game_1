/** Minimal playback contract shared by HTMLMediaElement and Web Audio tracks. */
export interface PlayableAudio {
  loop: boolean;
  readonly paused: boolean;
  currentTime: number;
  onended: ((ev: Event) => unknown) | null;
  play(): Promise<void>;
  pause(): void;
  dispose?(): void;
}

/** Detect browser AbortError rejections caused by pause/load interruption. */
function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

/** Own playback for one scene. Activation must come from a player gesture. */
export class AudioManager {
  private enabled = false;
  private suspended = false;
  private closed = false;
  private playToken = 0;
  private musicSyncToken = 0;
  private cues = new Map<PlayableAudio, number>();

  /** Bind a looping music track and initial mute flag to this scene. */
  constructor(
    private readonly music: PlayableAudio,
    private muted = false,
  ) {
    music.loop = true;
  }

  /** Start or retry music in a user gesture. */
  activate() {
    this.enabled = true;
    this.sync();
  }

  /** Persist the preference through the calling adapter. */
  setMuted(value: boolean) {
    this.muted = value;
    this.sync();
  }

  /** Stop transient cues on pause so stale effects never resume. */
  pause(value: boolean) {
    this.suspended = value;
    this.sync();
  }

  /** Test whether playback is currently permitted. */
  private allowed() {
    return this.enabled && !this.suspended && !this.muted && !this.closed;
  }

  /** Rewind and play a one-shot cue, allowing clean retriggers without stuck entries. */
  play(cue: PlayableAudio) {
    if (!this.allowed()) return;
    const token = ++this.playToken;
    this.cues.set(cue, token);
    try {
      cue.currentTime = 0;
    } catch {
      /* Ignore seek errors before media metadata is ready. */
    }
    cue.onended = () => this.remove(cue, token);
    void cue.play().catch(() => this.remove(cue, token));
  }

  /** Release the cue listener and reference if the token still owns it. */
  private remove(cue: PlayableAudio, token?: number) {
    if (token !== undefined && this.cues.get(cue) !== token) return;
    cue.onended = null;
    this.cues.delete(cue);
  }

  /** Keep music position across pauses and ignore stale or aborted play rejections. */
  private sync() {
    const token = ++this.musicSyncToken;
    if (this.allowed()) {
      if (this.music.paused) {
        void this.music.play().catch((error: unknown) => {
          if (token !== this.musicSyncToken || !this.allowed()) return;
          if (!isAbortError(error)) this.enabled = false;
        });
      }
      return;
    }
    this.music.pause();
    for (const cue of [...this.cues.keys()]) {
      cue.pause();
      cue.currentTime = 0;
      this.remove(cue);
    }
  }

  /** Stop, rewind, and dispose the track when its scene shuts down. */
  dispose() {
    this.closed = true;
    this.sync();
    this.music.currentTime = 0;
    this.music.dispose?.();
  }
}
