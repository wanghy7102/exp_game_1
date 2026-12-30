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
import { readLocalRanking } from "../storage/StorageAdapter";
import {
  wireGamePreferences,
  wireGlobalShortcuts,
} from "../ui/GameSceneAdapters";
import { queryGameDom, type GameDom, type Screen } from "../ui/GameUi";
import { wireUiAndRanking, type UiHandlers } from "../ui/RankingAdapter";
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

interface SceneUiContext {
  readonly loop: EventLoop<Events>;
  readonly input: InputManager<ClimberAction>;
  readonly dom: GameDom;
  readonly sfx: SoundEffects;
  readonly getBest: () => number;
  readonly setBest: (next: number) => void;
}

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
  private activeSeed = defaultSeed;
  private checkpointBlock = 0;
  private inFrame = false;

  /** Build a fresh simulation, wire adapters, and register full teardown. */
  create() {
    const dom = queryGameDom();
    const loop = new EventLoop<Events>();
    const input = new InputManager<ClimberAction>();
    this.session = new GameSession(loop);
    this.screen = "title";
    this.runCount = 0;
    this.activeSeed = defaultSeed;
    this.checkpointBlock = 0;
    this.inFrame = false;

    let bestScore = readLocalRanking(rankingLimit)[0] ?? 0;
    const sfx = new SoundEffects({
      ...createSynthAudioBank(),
      initialMuted: preferences().read().muted,
      getBestScore: () => bestScore,
    });
    const handlers = this.createUiHandlers({
      loop,
      input,
      dom,
      sfx,
      getBest: () => bestScore,
      setBest: (next) => {
        bestScore = next;
      },
    });
    const disconnect = this.connectAll(loop, input, dom, sfx, handlers);
    this.emitRestart(loop, false);
    handlers.setScreen("title");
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

  /** Build screen transition, run lifecycle, and best-score accessor closures. */
  private createUiHandlers(ctx: SceneUiContext): UiHandlers {
    const show = screenManager(ctx.dom.panels, () => ctx.input.clear());
    const setScreen = (next: Screen) => {
      this.screen = next;
      show(next);
      ctx.sfx.setPaused(next !== "playing");
      if (!this.inFrame) ctx.loop.emitPhases({ type: "render" });
    };
    const goTo = (next: Screen, mode: "keep" | "fresh" | "checkpoint") => {
      ctx.sfx.playUi();
      if (mode === "fresh" || mode === "checkpoint") {
        ctx.input.clear();
        this.session?.reset();
        const startBlock = mode === "checkpoint" ? this.checkpointBlock : 0;
        if (mode === "fresh") this.checkpointBlock = 0;
        this.emitRestart(ctx.loop, mode === "fresh", startBlock);
      } else if (next === "title") {
        this.checkpointBlock = 0;
        this.emitRestart(ctx.loop, false);
      }
      setScreen(next);
    };
    return {
      setScreen,
      startRun: () => goTo("playing", "fresh"),
      continueCheckpoint: () => goTo("playing", "checkpoint"),
      resume: () => goTo("playing", "keep"),
      goTitle: () => goTo("title", "keep"),
      togglePause: () => {
        if (this.screen === "playing" || this.screen === "paused") {
          goTo(this.screen === "playing" ? "paused" : "playing", "keep");
        }
      },
      getBest: ctx.getBest,
      setBest: ctx.setBest,
    };
  }

  /** Emit a restart event using the active/next seed, optional checkpoint block, and fixture. */
  private emitRestart(
    loop: EventLoop<Events>,
    advance: boolean,
    startBlock = 0,
  ) {
    const seed = startBlock > 0 ? this.activeSeed : this.nextSeed(advance);
    this.activeSeed = seed;
    loop.emit({
      type: "restart",
      seed,
      startBlock,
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
    handlers: UiHandlers,
  ) {
    const onBlurPause = () => {
      sfx.suspendForBlur();
      if (this.screen === "playing") handlers.setScreen("paused");
    };
    return combineUnsubscribes([
      connectClimberWorld(loop),
      new GameRenderer().connect(loop, this.add.graphics(), this),
      sfx.connect(loop),
      this.wireInput(loop, input, dom, handlers, onBlurPause),
      wireGamePreferences(loop, dom),
      wireUiAndRanking(loop, dom, rankingLimit, handlers),
      loop.on("checkpointReached", ({ block }) => {
        this.checkpointBlock = block;
      }),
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
    handlers: UiHandlers,
    onBlurPause: () => void,
  ) {
    const sendAction = (action: ClimberAction, down: boolean) => {
      if (action === "pause") {
        if (down) handlers.togglePause();
        return;
      }
      input.update(action, down);
    };
    return combineUnsubscribes([
      keyboard(keyBindings).connect(sendAction, onBlurPause),
      touch(dom.touchBindings).connect(sendAction, onBlurPause),
      wireGlobalShortcuts(
        () => this.screen,
        handlers.startRun,
        () => {
          if (this.checkpointBlock > 0) handlers.continueCheckpoint();
          else handlers.startRun();
        },
        handlers.togglePause,
      ),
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
}
