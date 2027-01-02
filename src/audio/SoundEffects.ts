import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";
import { AudioManager, rewindSafely, type PlayableAudio } from "./AudioManager";
import type { CueName } from "./SynthCues";

export const cueCooldownMs = 45;
export const hardLandingVyPxPerSec = 500;

export interface SoundEffectsOptions {
  readonly music: PlayableAudio;
  readonly bossRushMusic?: PlayableAudio;
  readonly cues: Record<CueName, PlayableAudio>;
  readonly initialMuted: boolean;
  readonly getBestScore: () => number;
  readonly now?: () => number;
}

/**
 * Connect AudioManager to EventLoop fact events with per-cue rate limiting,
 * first-gesture activation, mute synchronization, blur/pause suspend, and full
 * teardown. Terminal/UI cues (`die`, `ui`) remain audible across screen pauses
 * while still honoring mute, blur, and shutdown disposal.
 */
export class SoundEffects {
  private readonly manager: AudioManager;
  private readonly lastPlayedAt = new Map<CueName, number>();
  private readonly now: () => number;
  private activated = false;
  private muted: boolean;
  private paused = false;
  private closed = false;
  private priorBest = 0;
  private bestChimePlayed = false;

  /** Create a scene-scoped audio controller around the supplied media elements. */
  constructor(private readonly options: SoundEffectsOptions) {
    this.muted = options.initialMuted;
    this.manager = new AudioManager(options.music, options.initialMuted);
    this.now = options.now ?? (() => Date.now());
  }

  /** Subscribe to gameplay events and register first-gesture unlock listeners. */
  connect(loop: EventLoop<Events>) {
    const unlock = () => this.activate();
    const hasWindow = typeof window !== "undefined";
    if (hasWindow) {
      window.addEventListener("pointerdown", unlock, { passive: true });
      window.addEventListener("keydown", unlock);
      window.addEventListener("click", unlock);
    }
    const offEvents = this.subscribeEvents(loop);
    return () => {
      this.closed = true;
      offEvents();
      if (hasWindow) {
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
        window.removeEventListener("click", unlock);
      }
      this.stopStandaloneCues();
      this.options.music.pause();
      rewindSafely(this.options.music);
      if (this.options.bossRushMusic) {
        this.options.bossRushMusic.pause();
        rewindSafely(this.options.bossRushMusic);
      }
      this.manager.dispose();
    };
  }

  /** Select and activate the soundtrack owning the restarted game mode. */
  private selectMusicForRestart(mode?: string, fixture?: string) {
    const useBossRush =
      mode === "bossRush" &&
      fixture === undefined &&
      this.options.bossRushMusic !== undefined;
    this.manager.setMusic(
      useBossRush && this.options.bossRushMusic
        ? this.options.bossRushMusic
        : this.options.music,
      true,
    );
  }

  /** Map EventLoop gameplay facts and audio preferences onto sound cues. */
  private subscribeEvents(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("audioMuteChanged", ({ muted }) => {
        this.muted = muted;
        this.manager.setMuted(muted);
        if (muted) this.stopStandaloneCues();
      }),
      loop.on("restart", ({ mode, fixture }) => {
        this.selectMusicForRestart(mode, fixture);
        this.priorBest = this.options.getBestScore();
        this.bestChimePlayed = false;
        this.stopCue("die");
      }),
      loop.on("playerJumped", () => this.playGameplayCue("jump")),
      loop.on("playerBounced", () => this.playGameplayCue("bounce")),
      loop.on("playerLanded", ({ impactVy }) => {
        if (impactVy >= hardLandingVyPxPerSec) this.playGameplayCue("land");
      }),
      loop.on("enemyStomped", () => this.playGameplayCue("stomp")),
      loop.on("extraLifeCollected", () => this.playGameplayCue("extraLife")),
      loop.on("playerRescued", () => this.playGameplayCue("rescue")),
      loop.on("bossDefeated", () => this.playGameplayCue("bossClear")),
      loop.on("playerDied", () => this.playStandaloneCue("die")),
      loop.on("scoreUpdated", ({ score }) => {
        if (
          this.priorBest > 0 &&
          !this.bestChimePlayed &&
          score > this.priorBest
        ) {
          this.bestChimePlayed = true;
          this.playGameplayCue("best");
        }
      }),
    ]);
  }

  /** Activate audio playback from a user gesture. */
  activate() {
    this.activated = true;
    this.manager.activate();
  }

  /** Pause or resume background music and gameplay cues. */
  setPaused(paused: boolean) {
    this.paused = paused;
    this.manager.pause(paused);
  }

  /** Immediately stop all active music and transient cues (e.g. window blur). */
  suspendForBlur() {
    this.setPaused(true);
    this.stopStandaloneCues();
  }

  /** Play a short UI tick cue even on paused/title/gameover screens. */
  playUi() {
    this.playStandaloneCue("ui");
  }

  /** Check cooldown and update timestamp only when a cue actually plays. */
  private claimCooldown(name: CueName): boolean {
    const timestamp = this.now();
    const previous = this.lastPlayedAt.get(name);
    if (previous !== undefined && timestamp - previous < cueCooldownMs) {
      return false;
    }
    this.lastPlayedAt.set(name, timestamp);
    return true;
  }

  /** Play a gameplay cue through AudioManager only when active and unpaused. */
  private playGameplayCue(name: CueName) {
    if (!this.activated || this.muted || this.paused || this.closed) return;
    if (!this.claimCooldown(name)) return;
    this.manager.play(this.options.cues[name]);
  }

  /** Play terminal/UI cues (`die`, `ui`) independently of screen pause state. */
  private playStandaloneCue(name: "die" | "ui") {
    if (!this.activated || this.muted || this.closed) return;
    if (!this.claimCooldown(name)) return;
    const cue = this.options.cues[name];
    rewindSafely(cue);
    void cue.play().catch(() => undefined);
  }

  /** Stop and rewind a single cue immediately. */
  private stopCue(name: CueName) {
    const cue = this.options.cues[name];
    cue.pause();
    rewindSafely(cue);
  }

  /** Stop and rewind standalone cues (`die`, `ui`) on mute, blur, or shutdown. */
  private stopStandaloneCues() {
    this.stopCue("die");
    this.stopCue("ui");
  }
}
