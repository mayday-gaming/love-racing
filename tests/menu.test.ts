import { test } from "node:test";
import assert from "node:assert/strict";
import { initialMenu, nav, effectiveKind, type NavKey, type MenuState } from "../src/screen/menu.ts";

const press = (m: MenuState, keys: NavKey[], humans = 1) => keys.reduce((s, k) => nav(s, k, humans, true).state, m);

test("menu: title → mode → track → options → grid, and back", () => {
  let m = press(initialMenu(), ["ok"]);
  assert.equal(m.page, "mode");
  m = press(m, ["ok"]); // Gara singola
  assert.equal(m.page, "track");
  m = press(m, ["right", "ok"]);
  assert.equal(m.settings.track, "lochness");
  assert.equal(m.page, "options");
  m = press(m, ["right", "down", "left", "down", "left"]); // 200cc, 2 laps, no items
  assert.deepEqual([m.settings.cc, m.settings.laps, m.settings.items], [200, 2, false]);
  m = press(m, ["down", "ok"]);
  assert.equal(m.page, "grid");
  assert.equal(nav(m, "ok", 1, true).action, "ready");
  assert.equal(nav(m, "ok", 1, false).action, "start");
  assert.equal(press(m, ["back", "back"]).page, "track");
});

test("menu: Double Dash needs two phones; battle skips the track page", () => {
  let m = press(initialMenu(), ["ok", "right", "right", "ok"], 1);
  assert.equal(m.page, "mode", "team refused with one phone");
  m = press(m, ["ok"], 2);
  assert.equal(m.settings.kind, "team");
  assert.equal(effectiveKind("team", 1), "race");
  m = press(initialMenu(), ["ok", "right", "ok"]);
  assert.equal(m.page, "track", "the Gran Premio picks a cup");
  m = press(m, ["right", "ok"]);
  assert.equal(m.settings.cup, 1);
  assert.equal(m.page, "options");
  m = press(initialMenu(), ["ok", "left", "ok"]);
  assert.equal(m.settings.kind, "battle");
  assert.equal(m.settings.track, "arena");
  assert.equal(m.page, "options");
});
