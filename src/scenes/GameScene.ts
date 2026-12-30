import Phaser from "phaser";
import { SoundEffects } from "../audio/SoundEffects";
import { createSynthAudioBank } from "../audio/SynthCues";
import { combineUnsubscribes, EventLoop } from "../events/EventLoop";
import type { ClimberAction, Events } from "../events/types";
import { connectClimberWorld } from "../game/ClimberWorld";
import { GameSession } from "../game/GameSession";
import { InputManager } from "../input/InputManager";
import { keyboard } from "../input/KeyboardAdapter";
import { touch } from "../input/TouchAdapter";
import { GameRenderer } from "../rendering/GameRenderer";
import { preferences } from "../storage/Preferences";
import { localRanking, readLocalRanking } from "../storage/StorageAdapter";
import {
  wireGamePreferences,
  wireGlobalShortcuts,
} from "../ui/GameSceneAdapters";
import {
  onClick,
  queryGameDom,
  renderRankingList,
  syncBestScore,
  type GameDom,
  type Screen,
} from "../ui/GameUi";
import { screenManager } from "../ui/ScreenManager";
import { gameProbe, readProbeFixture, readProbeSeed } from "./gameProbe";

const defaultSeed = 104_729;
const rankingLimit = 5;

const keyBindings: ReadonlyMap<string, ClimberAction> = new Map([
  ["KeyA", "moveLeft"],
  ["ArrowLeft", "moveLeft"],
  ["KeyD", "moveRight"],
  ["ArrowRight", "moveRight"],
  ["KeyW", "jump"],
  ["ArrowUp", "jump"],
  ["Space", "jump"],
  ["KeyS", "fastFall"],
  ["ArrowDown", "fastFall"],
  ["KeyP", "pause"],
]);

/** Read optional browser-test fixture mode strictly in dev fixture builds. */
function readActiveFixture() {
  return import.meta.env.DEV && import.meta.env.MODE === "browser-test"
    ? readProbeFixture()
    : undefined;
}

/**
 * Main Phaser scene connecting the pure EventLoop simulation, keyboard and
 * touch adapters, preferences, local ranking persistence, renderer, and probe.
 */
export class GameScene extends Phaser.Scene {
  private session?: GameSession;
  private screen: Screen = "title";
  private runCount = 0;
  private inFrame = false;

  /** Build a fresh simulation, wire adapters, and register full teardown. */
  create() {
    const dom = queryGameDom();
    const loop = new EventLoop<Events>();
    const input = new InputManager<ClimberAction>();
    this.session = new GameSession(loop);
    this.screen = "title";
    this.runCount = 0;
    this.inFrame = false;

    const show = screenManager(dom.panels, () => input.clear());
    let bestScore = readLocalRanking(rankingLimit)[0] ?? 0;
    const sfx = new SoundEffects({
      ...createSynthAudioBank(),
      initialMuted: preferences().read().muted,
      getBestScore: () => bestScore,
    });
    const setScreen = (next: Screen) => {
      this.screen = next;
      show(next);
      sfx.setPaused(next !== "playing");
      if (!this.inFrame) loop.emitPhases({ type: "render" });
    };
    const startRun = () => {
      sfx.playUi();
      input.clear();
      this.session?.reset();
      this.emitRestart(loop, true);
      setScreen("playing");
    };
    const togglePause = () => {
      if (this.screen === "playing" || this.screen === "paused") {
        sfx.playUi();
        setScreen(this.screen === "playing" ? "paused" : "playing");
      }
    };
    const disconnect = this.connectAll(
      loop,
      input,
      dom,
      sfx,
      setScreen,
      startRun,
      togglePause,
      () => bestScore,
      (next) => {
        bestScore = next;
      },
    );
    this.emitRestart(loop, false);
    setScreen("title");
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, disconnect);
  }

  /** Step the fixed-tick simulation only during active play. */
  update(_time: number, delta: number) {
    if (this.screen !== "playing") return;
    this.inFrame = true;
    try {
      this.session?.frame(delta);
    } finally {
      this.inFrame = false;
    }
  }

  /** Emit a restart event using a deterministic seed and optional dev fixture. */
  private emitRestart(loop: EventLoop<Events>, advance: boolean) {
    loop.emit({
      type: "restart",
      seed: this.nextSeed(advance),
      fixture: readActiveFixture(),
    });
  }

  /** Provide a deterministic seed (advancing runCount only when starting a played run). */
  private nextSeed(advance: boolean): number {
    const override =
      import.meta.env.DEV && import.meta.env.MODE === "browser-test"
        ? readProbeSeed()
        : undefined;
    const seed = (override ?? defaultSeed) + this.runCount;
    if (advance) this.runCount++;
    return seed;
  }

  /** Wire domain world, renderer, input adapters, preferences, ranking, and probe. */
  private connectAll(
    loop: EventLoop<Events>,
    input: InputManager<ClimberAction>,
    dom: GameDom,
    sfx: SoundEffects,
    setScreen: (screen: Screen) => void,
    startRun: () => void,
    togglePause: () => void,
    getBest: () => number,
    setBest: (next: number) => void,
  ) {
    const onBlurPause = () => {
      sfx.suspendForBlur();
      if (this.screen === "playing") setScreen("paused");
    };
    return combineUnsubscribes([
      connectClimberWorld(loop),
      new GameRenderer().connect(loop, this.add.graphics(), this),
      sfx.connect(loop),
      this.wireInput(loop, input, dom, startRun, togglePause, onBlurPause),
      wireGamePreferences(loop, dom),
      this.wireUiAndRanking(
        loop,
        dom,
        sfx,
        setScreen,
        startRun,
        togglePause,
        getBest,
        setBest,
      ),
      import.meta.env.DEV && import.meta.env.MODE === "browser-test"
        ? gameProbe(loop, this.game.canvas, () => this.screen)
        : () => undefined,
    ]);
  }

  /** Connect keyboard, multi-touch buttons, global shortcuts, and input phase. */
  private wireInput(
    loop: EventLoop<Events>,
    input: InputManager<ClimberAction>,
    dom: GameDom,
    startRun: () => void,
    togglePause: () => void,
    onBlurPause: () => void,
  ) {
    const sendAction = (action: ClimberAction, down: boolean) => {
      if (action === "pause") {
        if (down) togglePause();
        return;
      }
      input.update(action, down);
    };
    return combineUnsubscribes([
      keyboard(keyBindings).connect(sendAction, onBlurPause),
      touch(dom.touchBindings).connect(sendAction, onBlurPause),
      wireGlobalShortcuts(() => this.screen, startRun, togglePause),
      loop.on("input", () =>
        loop.emit({
          type: "inputState",
          left: input.active("moveLeft"),
          right: input.active("moveRight"),
          jumpHeld: input.active("jump"),
          jumpPressed: input.consume("jump"),
          fastFall: input.active("fastFall"),
        }),
      ),
    ]);
  }

  /** Connect HUD score, persisted top-5 local ranking, death screen, and buttons. */
  private wireUiAndRanking(
    loop: EventLoop<Events>,
    dom: GameDom,
    sfx: SoundEffects,
    setScreen: (screen: Screen) => void,
    startRun: () => void,
    togglePause: () => void,
    getBest: () => number,
    setBest: (next: number) => void,
  ) {
    const ranking = localRanking(rankingLimit);
    let latestScore = 0;
    let disposed = false;
    syncBestScore(dom, getBest());
    const submitRun = () => {
      const finalScore = latestScore;
      const priorBest = readLocalRanking(rankingLimit)[0] ?? getBest();
      const isNewBest = finalScore > priorBest;
      setBest(Math.max(priorBest, finalScore));
      syncBestScore(dom, getBest());
      renderRankingList(dom, [finalScore], finalScore, isNewBest);
      void ranking
        .submit(finalScore)
        .then((top) => {
          if (disposed) return;
          setBest(top[0] ?? getBest());
          syncBestScore(dom, getBest());
          renderRankingList(dom, top, finalScore, isNewBest);
        })
        .catch(() => undefined);
      setScreen("gameover");
    };
    const goTitle = () => {
      sfx.playUi();
      this.emitRestart(loop, false);
      setScreen("title");
    };
    const resume = () => {
      sfx.playUi();
      setScreen("playing");
    };
    return combineUnsubscribes([
      () => {
        disposed = true;
      },
      loop.on("restart", () => syncBestScore(dom, getBest())),
      loop.on("scoreUpdated", ({ score }) => {
        latestScore = score;
        dom.hudScore.textContent = String(score);
        dom.hudBest.textContent = String(Math.max(getBest(), score));
      }),
      loop.on("playerDied", submitRun),
      ...this.bindPanelButtons(dom, startRun, togglePause, resume, goTitle),
    ]);
  }

  /** Attach click listeners for title, HUD, pause, and game-over buttons. */
  private bindPanelButtons(
    dom: GameDom,
    startRun: () => void,
    togglePause: () => void,
    resume: () => void,
    goTitle: () => void,
  ) {
    return [
      onClick(dom.playButton, startRun),
      onClick(dom.pauseButton, togglePause),
      onClick(dom.resumeButton, resume),
      onClick(dom.pausedRestartButton, startRun),
      onClick(dom.gameoverRestartButton, startRun),
      onClick(dom.pausedTitleButton, goTitle),
      onClick(dom.gameoverTitleButton, goTitle),
    ];
  }
}
