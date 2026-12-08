// Headless race simulation: run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { HEART_LAKE, Track } from "../src/game/sim/track.ts";
import { Race, STEP } from "../src/game/sim/race.ts";
import { defaultLook } from "../src/shared/look.ts";

const track = new Track(HEART_LAKE);

test("track is a sensible closed loop", () => {
  assert.ok(track.length > 500 && track.length < 1200, `length ${track.length}`);
  // projecting a sample returns (about) itself
  for (const i of [0, 100, 300]) {
    const p = track.samples[i];
    const proj = track.project(p.x, p.z);
    assert.equal(proj.index, i);
    assert.ok(Math.abs(proj.lateral) < 1e-6);
  }
  // no two far-apart parts of the track overlap (road + grass margin)
  const minGap = track.def.width + 4;
  const n = track.samples.length;
  for (let i = 0; i < n; i += 3) {
    for (let j = i + 3; j < n; j += 3) {
      const along = Math.min(j - i, n - (j - i)) * track.step;
      if (along < 60) continue;
      const a = track.samples[i];
      const b = track.samples[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(d > minGap, `track sections ${i} and ${j} are only ${d.toFixed(1)} m apart`);
    }
  }
});

test("two bots finish three laps in a reasonable time", () => {
  const race = new Race(track, [
    { id: 0, name: "A", color: "#f00", bot: true, look: defaultLook(0) },
    { id: 1, name: "B", color: "#0f0", bot: true, look: defaultLook(1) },
  ]);
  race.start();
  const path: [number, number][] = [];
  let off = 0;
  let ticks = 0;
  while (!race.done && race.time < 300) {
    race.update(STEP, () => ({ steer: 0, gas: false, brake: false }));
    ticks++;
    const k = race.racers[0].kart;
    if (k.offRoad) off++;
    if (ticks % 12 === 0) path.push([k.x, k.z]);
  }
  const res = race.results();
  writeFileSync(
    "/tmp/love-racing-sim.json",
    JSON.stringify({ track: track.samples.map((p) => [p.x, p.z]), half: track.halfWidth, path, res }),
  );
  console.log(res, "offroad share", (off / ticks).toFixed(3), "length", track.length.toFixed(0));
  assert.ok(race.done, "race should end");
  for (const r of res) assert.ok(r.time !== null && r.time < 200, `${r.name} time ${r.time}`);
  assert.ok(off / ticks < 0.08, "bot should mostly stay on the road");
});

test("a human holding gas and steering straight hits the hedge but never escapes the world", () => {
  const race = new Race(track, [{ id: 0, name: "H", color: "#f00", bot: false, look: defaultLook(0) }]);
  race.start();
  for (let i = 0; i < 120 * 40; i++) race.update(STEP, () => ({ steer: 0, gas: true, brake: false }));
  const k = race.racers[0].kart;
  assert.ok(Math.abs(k.lateral) <= track.limit + 0.01, `lateral ${k.lateral}`);
});
