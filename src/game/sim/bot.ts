// "Cupido", the computer driver. It aims at a point ahead on the racing line,
// lifts off before sharp corners, and gets a little rubber-banding so races
// against it stay close without feeling scripted.

import type { KartInput, KartState } from "./kart";
import type { Track } from "./track";

export interface BotBrain {
  /** preferred lateral offset (racing line wobble) */
  line: number;
  linePhase: number;
  /** 0.9..1.0: overall pace */
  skill: number;
}

export function createBot(skill = 0.95): BotBrain {
  return { line: 0, linePhase: Math.random() * Math.PI * 2, skill };
}

export function botInput(
  bot: BotBrain,
  k: KartState,
  track: Track,
  /** race distance (laps * length + s) of this bot and of the best human */
  myDistance: number,
  leaderHumanDistance: number | null,
  t: number,
): KartInput {
  const speed = Math.max(0, k.speed);

  // Racing line: gently weave, and cut towards the inside of upcoming corners.
  const turn = track.turnAhead(k.s, 25);
  const inside = Math.max(-1, Math.min(1, turn / 0.8)) * track.halfWidth * 0.45;
  bot.line = Math.sin(t * 0.35 + bot.linePhase) * 1.5 + inside;

  const lookahead = 7 + speed * 0.55;
  const target = track.pointAt(k.s + lookahead, bot.line);
  const desired = Math.atan2(target.z - k.z, target.x - k.x);
  let err = desired - k.h;
  while (err > Math.PI) err -= 2 * Math.PI;
  while (err < -Math.PI) err += 2 * Math.PI;

  const steer = Math.max(-1, Math.min(1, err * 2.2));

  // Corner speed: the sharper the next 30 m, the slower we want to be.
  const sharp = Math.abs(track.turnAhead(k.s + speed * 0.4, 30));
  const cornerSpeed = 34 - Math.min(1, sharp / 1.4) * 17;
  const tooFast = speed > cornerSpeed + 2;

  // Rubber band: up to ±8% depending on the gap to the human leader.
  let power = bot.skill;
  if (leaderHumanDistance !== null) {
    const gap = myDistance - leaderHumanDistance; // >0: bot ahead
    power *= 1 - Math.max(-0.08, Math.min(0.08, gap / 600));
  }
  k.power = power;

  // Stuck against the hedge or facing the wrong way: back up and turn.
  if (Math.abs(err) > 2.2 && speed < 3) {
    return { steer: -Math.sign(err), gas: false, brake: true };
  }

  return { steer, gas: !tooFast, brake: speed > cornerSpeed + 6 };
}
