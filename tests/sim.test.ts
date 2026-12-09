// Headless race simulation: run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { HEART_LAKE, Track } from "../src/game/sim/track.ts";
import { Race, STEP } from "../src/game/sim/race.ts";
import { defaultLook } from "../src/shared/look.ts";
import { TRACKS } from "../src/game/sim/tracks.ts";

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

test("Cupido-style bots pick up and use items, and the race still ends", () => {
  let seed = 42;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const race = new Race(
    track,
    [
      { id: 0, name: "A", color: "#f00", bot: true, look: defaultLook(0) },
      { id: 1, name: "B", color: "#0f0", bot: true, look: defaultLook(1) },
    ],
    3,
    rand,
  );
  race.start();
  const seen = { pickup: 0, use: 0, hit: 0, boostpad: 0, blocked: 0, got: 0 };
  while (!race.done && race.time < 400) {
    race.update(STEP, () => ({ steer: 0, gas: false, brake: false }));
    for (const e of race.items.events.splice(0)) seen[e.type]++;
  }
  console.log("item events", seen, "time", race.time.toFixed(1));
  assert.ok(race.done, "race should end");
  assert.ok(seen.pickup > 3 && seen.use > 3, "items get picked up and used");
  assert.ok(seen.boostpad > 0, "turbo pads work");
  for (const r of race.results()) assert.ok(r.time !== null, `${r.name} finished`);
});

test("a human can fire an item with the use button", () => {
  const race = new Race(track, [
    { id: 0, name: "H", color: "#f00", bot: false, look: defaultLook(0) },
    { id: 1, name: "C", color: "#0f0", bot: true, look: defaultLook(1) },
  ]);
  race.start();
  const h = race.racers[0];
  h.item = "heart";
  let press = true;
  race.update(STEP * 2, () => ({ steer: 0, gas: true, brake: false, use: press }));
  press = false;
  assert.equal(h.item, null);
  assert.equal(race.items.projectiles.length, 1);
});

test("the Scanno lake sits inside the loop, clear of the road and the cycle path", async () => {
  const { lakeOutline } = await import("../src/game/sim/scenery.ts");
  let minD = Infinity;
  for (const [x, z] of lakeOutline(track.def)) minD = Math.min(minD, Math.abs(track.project(x, z).lateral));
  assert.ok(minD > track.limit + 6, `lake edge only ${minD.toFixed(1)} m from the centre line`);
});

for (const def of TRACKS) {
  test(`${def.name}: a clean loop that bots can finish`, () => {
    const t = new Track(def);
    assert.ok(t.length > 600 && t.length < 1300, `length ${t.length}`);
    const n = t.samples.length;
    const minGap = def.width + 4;
    for (let i = 0; i < n; i += 3) {
      for (let j = i + 3; j < n; j += 3) {
        const along = Math.min(j - i, n - (j - i)) * t.step;
        if (along < 60) continue;
        const a = t.samples[i];
        const b = t.samples[j];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        assert.ok(d > minGap, `${def.id}: sections ${i} and ${j} only ${d.toFixed(1)} m apart`);
      }
    }
    let seed = 7;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const race = new Race(t, [
      { id: 0, name: "A", color: "#f00", bot: true, look: defaultLook(0) },
      { id: 1, name: "B", color: "#0f0", bot: true, look: defaultLook(1) },
    ], 2, rand);
    race.start();
    let off = 0, ticks = 0;
    while (!race.done && race.time < 300) {
      race.update(STEP, () => ({ steer: 0, gas: false, brake: false }));
      if (race.racers[0].kart.offRoad) off++;
      ticks++;
    }
    console.log(def.id, "length", t.length.toFixed(0), "2 laps", race.time.toFixed(1), "s, off-road", (off / ticks).toFixed(3));
    assert.ok(race.done, `${def.id}: race should end`);
    for (const r of race.results()) assert.ok(r.time !== null, `${def.id}: ${r.name} finished`);
    assert.ok(off / ticks < 0.1, `${def.id}: bot mostly on the road`);
  });
}

test("drifting through a corner charges a mini-turbo that fires on release", async () => {
  const { createKart, stepKart, driftLevel } = await import("../src/game/sim/kart.ts");
  const k = createKart(track, 10, 0);
  // get up to speed (kept in place on the straight: this test is about the drift)
  const home = track.pointAt(10, 0);
  for (let i = 0; i < 120 * 3; i++) {
    stepKart(k, { steer: 0, gas: true, brake: false }, track, STEP);
    k.x = home.x;
    k.z = home.z;
  }
  assert.ok(k.speed > 24, `speed ${k.speed}`);
  let fired = 0;
  let maxLevel = 0;
  for (let i = 0; i < 120 * 3; i++) {
    stepKart(k, { steer: 0.6, gas: true, brake: false, drift: true }, track, STEP);
    // keep it on the tarmac: this test is about charging, not about the corner
    k.x = home.x;
    k.z = home.z;
    k.offRoad = false;
    maxLevel = Math.max(maxLevel, driftLevel(k.driftCharge));
  }
  assert.equal(k.driftDir, 1, "drifting right");
  stepKart(k, { steer: 0, gas: true, brake: false, drift: false }, track, STEP);
  fired = k.miniTurbo;
  assert.ok(maxLevel >= 2, `charged to level ${maxLevel}`);
  assert.ok(fired >= 2 && k.boost > 0.5, `mini-turbo level ${fired}, boost ${k.boost}`);
});

test("ramps launch karts; a trick in the air pays a turbo on landing", async () => {
  const { createKart, stepKart } = await import("../src/game/sim/kart.ts");
  const { Items } = await import("../src/game/sim/items.ts");
  for (const def of TRACKS) {
    const t = new Track(def);
    const items = new Items(t, () => 0.5);
    for (const [ri, f] of def.ramps.entries()) {
      for (const trick of [false, true]) {
        const k = createKart(t, t.length * f - 30, 0);
        const holder = { id: 1, kart: k, item: null, rollUntil: 0, petalsUntil: 0, useHeld: false } as never;
        let maxY = 0;
        let airTime = 0;
        let landedAt = -1;
        let time = 0;
        for (let i = 0; i < 120 * 4 && landedAt < 0; i++) {
          const wasAir = k.air;
          const a = t.at(k.s + 8);
          const err = Math.atan2(Math.sin(Math.atan2(a.tz, a.tx) - k.h), Math.cos(Math.atan2(a.tz, a.tx) - k.h));
          const steer = Math.max(-1, Math.min(1, err * 3 - k.lateral * 0.1));
          stepKart(k, { steer, gas: true, brake: false, drift: trick && k.air && k.vy < 0 }, t, STEP);
          items.update(STEP, (time += STEP), [holder], [holder]);
          if (k.air) airTime += STEP;
          maxY = Math.max(maxY, k.y);
          if (wasAir && !k.air) landedAt = i;
        }
        const tag = `${def.id} ramp ${ri}`;
        assert.ok(landedAt > 0, `${tag}: jumped and landed`);
        assert.ok(maxY > 2 && airTime > 0.5, `${tag}: a real jump (h ${maxY.toFixed(1)}, ${airTime.toFixed(2)} s)`);
        assert.ok(!k.offRoad, `${tag}: lands on the road`);
        if (trick) assert.ok(k.tricks === 1 && k.boost > 0.5, `${tag}: trick turbo`);
        else assert.equal(k.tricks, 0);
      }
    }
  }
});

test("balloon battle: hits pop balloons, the last kart with balloons wins", async () => {
  const { ARENA } = await import("../src/game/sim/tracks.ts");
  const t = new Track(ARENA);
  assert.ok(t.length > 200, `arena length ${t.length}`);
  const race = new Race(
    t,
    [
      { id: 0, name: "Luca", color: "#f00", bot: true, look: defaultLook(0) },
      { id: 1, name: "Nicole", color: "#0f0", bot: true, look: defaultLook(1) },
    ],
    3,
    () => 0.5,
    { battle: true },
  );
  race.start();
  // three hits on Nicole
  for (let i = 0; i < 3; i++) {
    race.racers[1].kart.spin = 0;
    race.racers[1].kart.shield = 0;
    (race.items as unknown as { hit: (...a: unknown[]) => void }).hit(race.racers[1], 0, "arrow", 0.1);
    race.update(0.2, () => ({ steer: 0, gas: false, brake: false }));
  }
  assert.equal(race.racers[1].balloons, 0);
  assert.ok(race.done, "battle over");
  assert.deepEqual(race.results().map((r) => r.name), ["Luca", "Nicole"]);
});

test("engine classes change top speed", async () => {
  const top = (cc: 100 | 150 | 200) => {
    const r = new Race(track, [{ id: 0, name: "a", color: "#f00", bot: false, look: defaultLook(0) }], 3, () => 0.5, { cc, items: false });
    r.start();
    r.update(0.01, () => ({ steer: 0, gas: true, brake: false }));
    return r.racers[0].kart.cc;
  };
  assert.ok(top(100) < top(150) && top(150) < top(200));
  const r = new Race(track, [], 3, () => 0.5, { items: false });
  assert.equal(r.items.boxes.length, 0);
});

test("ghost: recorded laps replay smoothly", async () => {
  const { GhostRecorder, ghostPose } = await import("../src/game/ghost.ts");
  const rec = new GhostRecorder();
  for (let t = 0; t <= 2; t += 1 / 60) rec.sample(t, t * 10, 0, 0.5);
  const g = { track: "x", name: "a", look: defaultLook(0), time: 2, frames: rec.finishLap() };
  const p = ghostPose(g, 1.025)!;
  assert.ok(Math.abs(p.x - 10.25) < 0.2, `x ${p.x}`);
  assert.equal(ghostPose(g, 5), null);
});
