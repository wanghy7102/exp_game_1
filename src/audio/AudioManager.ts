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

/** Rewind a media track to 0, ignoring InvalidStateError before metadata loads. */
export function rewindSafely(track: PlayableAudio) {
  try {
    track.currentTime = 0;
  } catch {
    /* Ignore seek errors before media metadata is ready. */
  }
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
    private music: PlayableAudio,
    private muted = false,
  ) {
    music.loop = true;
  }

  /** Switch active looping music track, or rewind and restart the current track when `restart` is true. */
  setMusic(next: PlayableAudio, restart = false) {
    if (this.closed) return;
    if (this.music === next && !restart) return;
    // Pause before rewinding so WebAudioMusicTrack does not overwrite savedOffsetSec.
    this.music.pause();
    rewindSafely(this.music);
    if (next !== this.music) {
      next.pause();
      rewindSafely(next);
    }
    next.loop = true;
    this.music = next;
    this.sync();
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

  /** Stop transient cues and rewind music on pause so resuming or restarting starts from 0. */
  pause(value: boolean) {
    this.suspended = value;
    this.sync();
    // Must rewind after sync() calls music.pause(), or WebAudioMusicTrack re-saves the old offset.
    if (value) rewindSafely(this.music);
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
    rewindSafely(cue);
    cue.onended = () => this.remove(cue, token);
    void cue.play().catch(() => this.remove(cue, token));
  }

  /** Release the cue listener and reference if the token still owns it. */
  private remove(cue: PlayableAudio, token?: number) {
    if (token !== undefined && this.cues.get(cue) !== token) return;
    cue.onended = null;
    this.cues.delete(cue);
  }

  /** Start or stop playback while ignoring stale or aborted play rejections. */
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
      rewindSafely(cue);
      this.remove(cue);
    }
  }

  /** Stop, rewind, and dispose the track when its scene shuts down. */
  dispose() {
    this.closed = true;
    this.sync();
    rewindSafely(this.music);
    this.music.dispose?.();
  }
}
