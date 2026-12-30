import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";
import { CameraState } from "../entities/CameraState";
import { PlatformField } from "../entities/PlatformField";
import { Player } from "../entities/Player";
import { ScoreTracker } from "../entities/ScoreTracker";
import { CollisionResolver } from "./CollisionResolver";
import { PlatformGenerator } from "./PlatformGenerator";
import { scheduleTicks } from "./TickScheduler";

/**
 * Wire all pure domain systems and isolated entities onto one EventLoop.
 * Entities are connected in presentation order so renderCamera and
 * renderPlatforms emit before renderPlayer draws the frame.
 */
export function connectClimberWorld(loop: EventLoop<Events>) {
  return combineUnsubscribes([
    scheduleTicks(loop),
    new PlatformGenerator().connect(loop),
    new PlatformField().connect(loop),
    new CameraState().connect(loop),
    new CollisionResolver().connect(loop),
    new ScoreTracker().connect(loop),
    new Player().connect(loop),
  ]);
}
