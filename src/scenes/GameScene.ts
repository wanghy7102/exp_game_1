import Phaser from "phaser";
import { combineUnsubscribes, EventLoop } from "../events/EventLoop";
import type { ClimberAction, Events } from "../events/types";
import { connectClimberWorld } from "../game/ClimberWorld";
import { GameSession } from "../game/GameSession";
import { InputManager } from "../input/InputManager";
import { keyboard } from "../input/KeyboardAdapter";
import { GameRenderer } from "../rendering/GameRenderer";
import { screenManager } from "../ui/ScreenManager";
import { gameProbe, readProbeFixture, readProbeSeed } from "./gameProbe";

type Screen = "title" | "playing" | "paused" | "gameover";

const defaultSeed = 104_729;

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
  ["Escape", "pause"],
]);

interface SceneDom {
  readonly panels: ReadonlyMap<Screen, HTMLElement>;
  readonly hudScore: HTMLElement;
  readonly finalScore: HTMLElement;
  readonly playButton: HTMLButtonElement;
  readonly pauseButton: HTMLButtonElement;
  readonly resumeButton: HTMLButtonElement;
  readonly pausedRestartButton: HTMLButtonElement;
  readonly gameoverRestartButton: HTMLButtonElement;
}

/** Look up and validate required DOM elements for panels and controls. */
function querySceneDom(): SceneDom {
  const byId = (id: string): HTMLElement => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Missing required element #${id}`);
    return element;
  };
  const buttonById = (id: string): HTMLButtonElement => {
    const element = byId(id);
    if (!(element instanceof HTMLButtonElement))
      throw new Error(`Expected #${id} to be a button`);
    return element;
  };
  return {
    panels: new Map<Screen, HTMLElement>([
      ["title", byId("screen-title")],
      ["playing", byId("screen-playing")],
      ["paused", byId("screen-paused")],
      ["gameover", byId("screen-gameover")],
    ]),
    hudScore: byId("hud-score"),
    finalScore: byId("final-score"),
    playButton: buttonById("btn-play"),
    pauseButton: buttonById("btn-pause"),
    resumeButton: buttonById("btn-resume"),
    pausedRestartButton: buttonById("btn-restart-paused"),
    gameoverRestartButton: buttonById("btn-restart-gameover"),
  };
}

/** Bind a DOM click handler and return its teardown callback. */
function onClick(target: HTMLElement, handler: () => void) {
  target.addEventListener("click", handler);
  return () => target.removeEventListener("click", handler);
}

/** Read optional browser-test fixture mode strictly in dev fixture builds. */
function readActiveFixture() {
  return import.meta.env.DEV && import.meta.env.MODE === "browser-test"
    ? readProbeFixture()
    : undefined;
}

/**
 * Main Phaser scene connecting the pure EventLoop simulation,
 * keyboard adapter, accessible screen panels, renderer, and optional dev probe.
 */
export class GameScene extends Phaser.Scene {
  private session?: GameSession;
  private screen: Screen = "title";
  private runCount = 0;
  private inFrame = false;

  /** Build a fresh simulation, wire adapters, and register full teardown. */
  create() {
    const dom = querySceneDom();
    const loop = new EventLoop<Events>();
    const input = new InputManager<ClimberAction>();
    this.session = new GameSession(loop);
    this.screen = "title";
    this.runCount = 0;
    this.inFrame = false;

    const show = screenManager(dom.panels, () => input.clear());
    const setScreen = (next: Screen) => {
      this.screen = next;
      show(next);
      // GameSession.frame() already emits render once after its catch-up ticks.
      if (!this.inFrame) loop.emitPhases({ type: "render" });
    };
    const emitRestart = (advance: boolean) => this.emitRestart(loop, advance);
    const startRun = () => {
      input.clear();
      this.session?.reset();
      emitRestart(true);
      setScreen("playing");
    };
    const togglePause = () => {
      if (this.screen === "playing" || this.screen === "paused")
        setScreen(this.screen === "playing" ? "paused" : "playing");
    };
    const disconnect = this.connectAll(
      loop,
      input,
      dom,
      setScreen,
      startRun,
      togglePause,
    );
    emitRestart(false);
    setScreen("title");
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, disconnect);
  }

  /** Emit a restart event using a deterministic seed and optional dev fixture. */
  private emitRestart(loop: EventLoop<Events>, advance: boolean) {
    loop.emit({
      type: "restart",
      seed: this.nextSeed(advance),
      fixture: readActiveFixture(),
    });
  }

  /** Register simulation, renderer, input, UI, and gated probe subscriptions. */
  private connectAll(
    loop: EventLoop<Events>,
    input: InputManager<ClimberAction>,
    dom: SceneDom,
    setScreen: (screen: Screen) => void,
    startRun: () => void,
    togglePause: () => void,
  ) {
    return combineUnsubscribes([
      connectClimberWorld(loop),
      new GameRenderer().connect(loop, this.add.graphics()),
      this.wireInput(loop, input, togglePause, () => {
        if (this.screen === "playing") setScreen("paused");
      }),
      this.wireUi(loop, dom, setScreen, startRun, togglePause),
      import.meta.env.DEV && import.meta.env.MODE === "browser-test"
        ? gameProbe(loop, this.game.canvas, () => this.screen)
        : () => undefined,
    ]);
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

  /** Provide a deterministic seed (advancing runCount only when starting a played run). */
  private nextSeed(advance: boolean): number {
    const override =
      import.meta.env.DEV && import.meta.env.MODE === "browser-test"
        ? readProbeSeed()
        : undefined;
    const base = override ?? defaultSeed;
    const seed = base + this.runCount;
    if (advance) this.runCount++;
    return seed;
  }

  /** Connect keyboard input, pause shortcut, focus-loss pause, and input phase snapshot. */
  private wireInput(
    loop: EventLoop<Events>,
    input: InputManager<ClimberAction>,
    togglePause: () => void,
    onBlurPause: () => void,
  ) {
    const stopKeyboard = keyboard(keyBindings).connect((action, down) => {
      if (action === "pause") {
        if (down) togglePause();
        return;
      }
      input.update(action, down);
    }, onBlurPause);

    const stopPhase = loop.on("input", () => {
      loop.emit({
        type: "inputState",
        left: input.active("moveLeft"),
        right: input.active("moveRight"),
        jumpHeld: input.active("jump"),
        jumpPressed: input.consume("jump"),
        fastFall: input.active("fastFall"),
      });
    });

    return combineUnsubscribes([stopKeyboard, stopPhase]);
  }

  /** Connect score readouts, death transitions, and panel buttons. */
  private wireUi(
    loop: EventLoop<Events>,
    dom: SceneDom,
    setScreen: (screen: Screen) => void,
    startRun: () => void,
    togglePause: () => void,
  ) {
    let latestScore = 0;
    const updateScore = (score: number) => {
      latestScore = score;
      dom.hudScore.textContent = String(score);
    };
    return combineUnsubscribes([
      loop.on("scoreUpdated", ({ score }) => updateScore(score)),
      loop.on("playerDied", () => {
        dom.finalScore.textContent = `Score: ${latestScore}`;
        setScreen("gameover");
      }),
      onClick(dom.playButton, startRun),
      onClick(dom.pauseButton, togglePause),
      onClick(dom.resumeButton, () => setScreen("playing")),
      onClick(dom.pausedRestartButton, startRun),
      onClick(dom.gameoverRestartButton, startRun),
    ]);
  }
}
